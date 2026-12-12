import 'server-only'
import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import { createAdminClient } from '@/lib/supabaseAdmin'
import { scopeToOrganization } from '@/lib/tenant'
import { isScope, type Access, type Tier } from '@/lib/access'
import { CONTRACT_LAYOUTS } from '@/lib/imports/contract-layout'
import { writeContracts, type ImportResult } from '@/lib/imports/contract-import.server'
import { runMessage } from '@/lib/valor-auto-text'

// Busca automática no portal da Valor (owner, 05/12/2026). Every 3 hours the job (src/app/api/cron/valor/route.ts)
// visits each company with the switch on and runs the same import as "Buscar na Valor", as the company's system account
// "Sistema — busca automática" (migration 20261206013457): new contracts whose portal product already has a Corban
// table enter the Esteira (without a seller, unless an association matches); contracts already in Corban follow the
// portal's stage (including Paga; the seller's credit still waits for the bank's commission to be received and
// reconciled by a person). Lines that need a person are only counted and shown on the Esteira. It never pays, credits
// or approves anything else.
// Session: the account has no password. The server asks Auth for a one-time link and exchanges it here for a session,
// binds that session to the run and signs it out at the end; the database refuses that account outside its run.

const LEASE_SECONDS = 360
const SYSTEM_DOMAIN = 'corban-sistema.invalid'

type Counts = { created: number; moved: number; existed: number; waiting: number; failed: number }
type Lease = { run: string; token: string }

async function acquire(org: string, origin: 'auto' | 'manual'): Promise<Lease | null> {
  const { data, error } = await createAdminClient().rpc('valor_auto_acquire', { p_org: org, p_origin: origin, p_seconds: LEASE_SECONDS })
  if (error) throw new Error('valor_auto_lease_unavailable')
  const row = (Array.isArray(data) ? data[0] : data) as { run_id?: string; token?: string } | null
  return row?.run_id && row.token ? { run: row.run_id, token: row.token } : null
}

// Renews the lease at most once a minute; false once the run is no longer the holder.
function keeper(lease: Lease) {
  let last = Date.now()
  let ok = true
  return async () => {
    if (!ok) return false
    if (Date.now() - last < 60_000) return true
    const { data } = await createAdminClient().rpc('valor_auto_heartbeat', { p_run: lease.run, p_token: lease.token, p_seconds: LEASE_SECONDS })
    ok = data === true
    last = Date.now()
    return ok
  }
}

async function finish(lease: Lease, status: 'done' | 'failed', counts: Partial<Counts>, message: string) {
  await createAdminClient().rpc('valor_auto_finish', { p_run: lease.run, p_token: lease.token, p_status: status, p_counts: counts, p_message: message.slice(0, 300) })
}

const countsOf = (r: ImportResult & { waiting?: number }): Counts => ({
  created: r.done?.created ?? 0, moved: r.done?.updated ?? 0, existed: Math.max((r.done?.existed ?? 0) - (r.done?.updated ?? 0), 0),
  waiting: r.waiting ?? 0, failed: r.done?.failed ?? 0,
})

// Runs `fn` holding the company's lease (shared by the job and the manual import), or 'busy' when the other holds it.
// The record keeps the outcome plus what the portal said besides the lines (runMessage).
export async function withValorLease<T extends ImportResult & { waiting?: number; stopped?: boolean }>(
  org: string, origin: 'auto' | 'manual', fn: (alive: () => Promise<boolean>, lease: Lease) => Promise<T>,
): Promise<T | 'busy'> {
  const lease = await acquire(org, origin)
  if (!lease) return 'busy'
  try {
    const out = await fn(keeper(lease), lease)
    // A quiet week (the portal answered, no contract in the period) is not a failure.
    const failed = !!out.error && !out.done && !out.quiet
    await finish(lease, failed ? 'failed' : 'done', countsOf(out), runMessage(out, failed))
    return out
  } catch (e) {
    await finish(lease, 'failed', {}, 'Erro inesperado na busca.').catch(() => {})
    throw e
  }
}

function anonClient(token?: string): SupabaseClient {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim().replace(/\/+$/, '')
  const anon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim()
  if (!url || !anon) throw new Error('Supabase environment is not configured')
  return createClient(url, anon, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    ...(token ? { global: { headers: { Authorization: `Bearer ${token}` } } } : {}),
  })
}

async function systemAccount(org: string): Promise<{ userId: string; email: string } | null> {
  const admin = createAdminClient()
  const { data: userId } = await admin.rpc('valor_auto_account', { p_org: org })
  if (typeof userId !== 'string') return null
  const { data: u } = await admin.auth.admin.getUserById(userId)
  const email = u.user?.email
  return email && email.endsWith(`@${SYSTEM_DOMAIN}`) ? { userId, email } : null
}

// A session of the system account, opened with a one-time link (no password exists). The token never leaves this call.
async function openSession(email: string): Promise<{ token: string; sessionId: string } | null> {
  const { data: link, error } = await createAdminClient().auth.admin.generateLink({ type: 'magiclink', email })
  const hash = link?.properties?.hashed_token
  if (error || !hash) return null
  const { data, error: otpError } = await anonClient().auth.verifyOtp({ type: 'magiclink', token_hash: hash })
  const token = data.session?.access_token
  if (otpError || !token) return null
  try {
    const sessionId = JSON.parse(Buffer.from(token.split('.')[1], 'base64url').toString('utf8')).session_id
    return typeof sessionId === 'string' ? { token, sessionId } : null
  } catch { return null }
}

export type AutoOutcome = { org: string; status: 'done' | 'skipped' | 'busy' | 'failed'; reason?: string; counts?: Counts }

// One company: everything checked again here (switch, pause, account, company active, fee not blocked, access).
export async function runValorAuto(org: string): Promise<AutoOutcome> {
  const admin = createAdminClient()
  const { data: cred } = await admin.from('valor_portal_credentials').select('auto_enabled, auto_paused_at').eq('organization_id', org).maybeSingle()
  if (!cred?.auto_enabled) return { org, status: 'skipped', reason: 'off' }
  if (cred.auto_paused_at) return { org, status: 'skipped', reason: 'paused' }
  const { data: company } = await admin.from('organizations').select('id, is_active').eq('id', org).maybeSingle()
  if (!company?.is_active) return { org, status: 'skipped', reason: 'inactive' }
  const account = await systemAccount(org)
  if (!account) return { org, status: 'skipped', reason: 'no_account' }
  const layout = CONTRACT_LAYOUTS.find(l => l.api === 'valor')
  if (!layout) return { org, status: 'skipped', reason: 'no_layout' }

  let token: string | null = null
  const out = await withValorLease(org, 'auto', async (alive, lease) => {
    const empty = { fileIssues: [], ignored: [], tooMany: false, lines: [] }
    const session = await openSession(account.email)
    if (!session) return { ...empty, error: 'Não foi possível abrir a sessão do sistema.' }
    token = session.token
    const { data: bound } = await admin.rpc('valor_auto_bind_session', { p_run: lease.run, p_token: lease.token, p_session: session.sessionId })
    if (bound !== true) return { ...empty, error: 'A busca perdeu a vez antes de começar.' }
    const raw = anonClient(session.token)
    const [{ data: accessRows }, { data: billing }] = await Promise.all([
      raw.rpc('my_access', { p_org: org }),
      raw.rpc('billing_status', { p_org: org }),
    ])
    if (billing && typeof billing === 'object' && (billing as { blocked?: unknown }).blocked === true) return { ...empty, error: 'Empresa bloqueada pela mensalidade.' }
    const a = Array.isArray(accessRows) ? accessRows[0] : null
    const access: Access | null = a && isScope(a.scope)
      ? { roleId: a.role_id, roleKey: a.role_key, roleName: a.role_name, tier: a.tier as Tier, scope: a.scope, permissions: new Set<string>(a.permissions ?? []) }
      : null
    if (!access || access.tier !== 'agent') return { ...empty, error: 'A conta do sistema está sem acesso.' }
    const form = new FormData()
    form.set('layout', layout.key)
    form.set('days', '7')
    return writeContracts({ supabase: scopeToOrganization(raw, org), organization: { id: org }, access, user: { id: account.userId } }, form, { auto: true, alive })
  }).finally(async () => {
    if (token) await admin.auth.admin.signOut(token).catch(() => {})
  })
  if (out === 'busy') return { org, status: 'busy' }
  return out.error && !out.done ? { org, status: 'failed', reason: out.error } : { org, status: 'done', counts: countsOf(out) }
}

// Creates the company's system account the first time the switch is turned on. No password is ever set.
export async function ensureSystemAccount(org: string): Promise<boolean> {
  if (await systemAccount(org)) return true
  const admin = createAdminClient()
  const email = `sistema.${org.replace(/-/g, '').slice(0, 12)}.${Date.now().toString(36)}@${SYSTEM_DOMAIN}`
  const { data, error } = await admin.auth.admin.createUser({ email, email_confirm: true, app_metadata: { system_account: true }, user_metadata: { name: 'Sistema — busca automática' } })
  if (error || !data.user) return false
  const { error: provisionError } = await admin.rpc('valor_auto_provision', { p_org: org, p_user: data.user.id })
  if (provisionError) { await admin.auth.admin.deleteUser(data.user.id).catch(() => {}); return false }
  return true
}

export type ValorAutoStatus = {
  enabled: boolean; paused: boolean
  last: { status: string; origin: string; started_at: string; finished_at: string | null; created_count: number; moved_count: number; existed_count: number; waiting_count: number; failed_count: number; message: string | null } | null
}

// What the screens show (the caller has already checked the user's permission in the company).
export async function getValorAutoStatus(org: string): Promise<ValorAutoStatus | null> {
  const admin = createAdminClient()
  const { data: cred } = await admin.from('valor_portal_credentials').select('auto_enabled, auto_paused_at').eq('organization_id', org).maybeSingle()
  if (!cred) return null
  const { data: last } = await admin.from('valor_auto_runs')
    .select('status, origin, started_at, finished_at, created_count, moved_count, existed_count, waiting_count, failed_count, message')
    .eq('organization_id', org).neq('status', 'running').order('started_at', { ascending: false }).limit(1).maybeSingle()
  return { enabled: !!cred.auto_enabled, paused: !!cred.auto_paused_at, last: last ?? null }
}

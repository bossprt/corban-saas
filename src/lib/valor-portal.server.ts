import 'server-only'
import { createAdminClient } from '@/lib/supabaseAdmin'
import type { ValorOperation } from '@/lib/imports/valor-portal'

// Banco Valor Titan portal (owner, 04/12/2026). The portal signs in through Keycloak (realm "valorfinanciamentos",
// client "frontend-service", which accepts the password grant: probe of 04/12) and its screens read a JSON API with the
// access token. The company's login lives in Supabase Vault (typed by its administrator on screen) and never reaches the
// browser after being typed, a URL, a log or the repository; the token lives only inside one call and is discarded.
// Read only: the server never writes anything to the portal.

const BASE = (process.env.NODE_ENV !== 'production' && process.env.VALOR_PORTAL_URL_DEV) || 'https://valorfinanciamentos.titan.ceoslab.app'
const TOKEN_URL = `${BASE}/auth/realms/valorfinanciamentos/protocol/openid-connect/token`

export type ValorPortalCredential = { login_hint: string; import_from: string | null; last_test_at: string | null; last_test_ok: boolean | null; last_test_message: string | null; auto_enabled: boolean; auto_paused_at: string | null }

// The company's login, without the secret. The caller has already checked the user's permission in the company.
export async function getValorPortalCredential(org: string): Promise<ValorPortalCredential | null> {
  const { data, error } = await createAdminClient().from('valor_portal_credentials')
    .select('login_hint, import_from, last_test_at, last_test_ok, last_test_message, auto_enabled, auto_paused_at').eq('organization_id', org).maybeSingle()
  if (error) throw new Error('valor_portal_credentials_unavailable')
  return data
}

type SignIn = { ok: true; token: string } | { ok: false; reason: 'not_configured' | 'paused' | 'rejected' | 'http' | 'network' | 'timeout' }

export const SIGN_IN_TEXT: Record<Exclude<SignIn, { ok: true }>['reason'], string> = {
  not_configured: 'Cadastre o acesso ao portal da Valor em Configuração > Banco Valor.',
  paused: 'As buscas na Valor estão pausadas: o portal recusou o e-mail ou a senha duas vezes. Salve o acesso de novo em Configuração > Banco Valor.',
  rejected: 'O portal da Valor recusou o e-mail ou a senha. Confira e salve de novo.',
  http: 'O portal da Valor respondeu com erro.',
  network: 'Não foi possível falar com o portal da Valor.',
  timeout: 'O portal da Valor não respondeu a tempo.',
}

const failure = (e: unknown): SignIn => ({ ok: false, reason: e instanceof Error && (e.name === 'TimeoutError' || e.name === 'AbortError') ? 'timeout' : 'network' })

// Signs in with the company's login from Vault. Only the access token comes back; nothing else of the answer is kept.
// Two refusals in a row (from the 3-hour job or a person) pause every search until the login is saved again, so the
// portal never locks the company's user; a timeout or an unreachable portal does not count.
async function signIn(org: string): Promise<SignIn> {
  const s = await signInOnce(org)
  if (s.ok || s.reason === 'rejected') {
    await createAdminClient().rpc('valor_portal_record_signin', { p_org: org, p_result: s.ok ? 'ok' : 'rejected' }).then(() => {}, () => {})
  }
  return s
}

async function signInOnce(org: string): Promise<SignIn> {
  const { data: cred } = await createAdminClient().from('valor_portal_credentials').select('auto_paused_at').eq('organization_id', org).maybeSingle()
  if (cred?.auto_paused_at) return { ok: false, reason: 'paused' }
  const { data } = await createAdminClient().rpc('valor_portal_credential_secret', { p_org: org })
  const secret = data as { login?: unknown; password?: unknown } | null
  if (typeof secret?.login !== 'string' || typeof secret?.password !== 'string') return { ok: false, reason: 'not_configured' }
  const body = new URLSearchParams({ grant_type: 'password', client_id: 'frontend-service', username: secret.login, password: secret.password, scope: 'openid' })
  try {
    const res = await fetch(TOKEN_URL, { method: 'POST', body, cache: 'no-store', signal: AbortSignal.timeout(15000), headers: { Accept: 'application/json' } })
    if (res.status === 400 || res.status === 401) return { ok: false, reason: 'rejected' }
    if (!res.ok) return { ok: false, reason: 'http' }
    const json = await res.json().catch(() => null) as { access_token?: unknown } | null
    return typeof json?.access_token === 'string' && json.access_token ? { ok: true, token: json.access_token } : { ok: false, reason: 'http' }
  } catch (e) { return failure(e) }
}

async function get<T>(token: string, path: string): Promise<T | null> {
  const res = await fetch(`${BASE}${path}`, {
    cache: 'no-store', signal: AbortSignal.timeout(25000), headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' },
  })
  if (!res.ok) return null
  return await res.json().catch(() => null) as T | null
}

// Signs in and reads the operations list once, and records the result (shown on screen).
export async function testValorPortal(org: string): Promise<{ ok: boolean; message: string }> {
  const started = Date.now()
  const s = await signIn(org)
  let ok = s.ok, message = s.ok ? '' : SIGN_IN_TEXT[s.reason]
  if (s.ok) {
    const page = await get<{ totalElements?: unknown }>(s.token, '/api/operations/summary?pageNumber=0&pageSize=1&searchString=&sort=updatedAt%2CDESC%2CnullsLast').catch(() => null)
    ok = !!page
    message = page ? `Conectou (${Date.now() - started} ms). O portal mostra ${Number(page.totalElements) || 0} operações para este acesso.`
      : 'Entrou no portal, mas não conseguiu ler as operações. Confira se este usuário vê as operações da empresa.'
  }
  if (s.ok || s.reason !== 'not_configured') await createAdminClient().rpc('valor_portal_record_test', { p_org: org, p_ok: ok, p_message: message })
  return { ok, message }
}

async function inBatches<T, R>(items: T[], size: number, fn: (t: T) => Promise<R>): Promise<R[]> {
  const out: R[] = []
  for (let i = 0; i < items.length; i += size) out.push(...await Promise.all(items.slice(i, i + size).map(fn)))
  return out
}

const PAGE = 50
const MAX_PAGES = 20

// The company's operations changed since `sinceIso` (newest first), each with its full detail. Read only. Operations
// created before the company's start day (Configuração > Banco Valor) are left out before any detail is read.
export async function fetchValorProduction(org: string, sinceIso: string): Promise<{ ops: ValorOperation[]; errors: string[]; configured: boolean; beforeStart: number; startDay: string | null }> {
  const s = await signIn(org)
  if (!s.ok) return { ops: [], errors: s.reason === 'not_configured' ? [] : [SIGN_IN_TEXT[s.reason]], configured: s.reason !== 'not_configured', beforeStart: 0, startDay: null }
  const startDay = (await getValorPortalCredential(org).catch(() => null))?.import_from ?? null
  // Midnight in São Paulo (UTC-3) of the start day.
  const startIso = startDay ? `${startDay}T03:00:00Z` : ''
  let beforeStart = 0
  const ids: number[] = []
  const errors: string[] = []
  type Summary = { content?: { id?: unknown; updatedAt?: unknown; createdAt?: unknown }[]; last?: unknown }
  for (let page = 0; page < MAX_PAGES; page++) {
    const got = await get<Summary>(s.token, `/api/operations/summary?pageNumber=${page}&pageSize=${PAGE}&searchString=&sort=updatedAt%2CDESC%2CnullsLast`).catch(() => null)
    if (!got || !Array.isArray(got.content)) { errors.push('O portal da Valor não entregou a lista de operações.'); break }
    let older = false
    for (const o of got.content) {
      if (typeof o.updatedAt === 'string' && o.updatedAt < sinceIso) { older = true; break }
      if (startIso && (typeof o.createdAt !== 'string' || o.createdAt < startIso)) { beforeStart++; continue }
      if (typeof o.id === 'number') ids.push(o.id)
    }
    if (older || got.last === true || got.content.length < PAGE) break
    if (page === MAX_PAGES - 1) errors.push(`Período grande: foram lidas só as ${PAGE * MAX_PAGES} operações mais recentes.`)
  }
  const details = await inBatches(ids, 6, id => get<ValorOperation>(s.token, `/api/operations/${id}`).catch(() => null))
  const missing = details.filter(d => !d).length
  if (missing) errors.push(`${missing} operação(ões) sem detalhe do portal: ficaram para a próxima busca.`)
  return { ops: details.filter((d): d is ValorOperation => !!d), errors, configured: true, beforeStart, startDay }
}

export type ValorLink = { external_key: string; external_label: string; target: string }

// What the contract import remembers for the company, with the Corban table name.
export async function listValorLinks(org: string): Promise<ValorLink[]> {
  const admin = createAdminClient()
  const { data } = await admin.from('valor_links').select('external_key,external_label,target_id').eq('organization_id', org).order('external_label')
  const rows = (data ?? []) as { external_key: string; external_label: string; target_id: string }[]
  const { data: tables } = rows.length ? await admin.from('product_tables').select('id,name').eq('organization_id', org).in('id', rows.map(r => r.target_id)) : { data: [] }
  const name = new Map(((tables ?? []) as { id: string; name: string }[]).map(t => [t.id, t.name]))
  return rows.map(r => ({ external_key: r.external_key, external_label: r.external_label, target: name.get(r.target_id) ?? '(removida)' }))
}

// Pix receipts, public API v1. Authentication, company, scope, modules and rate limit are decided by the database from
// the API key alone; this only moves bytes and sends the owner's notice. Nothing from the request is logged.
// The database client and the sender come from the caller, so the whole behaviour is testable without a server.
import { proofNoticeText, type NoticeItem, type ProofMode } from './proof-notice'
import { questionMessage, type Outgoing, type Question } from './proof-ask'

export type ProofDeps = {
  rpc: (fn: string, args: Record<string, unknown>) => PromiseLike<{ data: unknown; error: unknown }>
  notify: (chatId: string, text: string) => Promise<boolean>
  // A question with buttons: gives back the number of the message sent, or null.
  ask?: (chatId: string, out: Outgoing) => Promise<number | null>
  siteUrl: string
}

const MAX_BYTES = 32_000
const STATUS: Record<string, number> = {
  invalid_api_key: 401,
  insufficient_scope: 403,
  module_disabled: 403,
  rate_limited: 429,
  not_configured: 409,
  invalid_payload: 422,
}
const NO_STORE = { 'Cache-Control': 'no-store' }
const fail = (error: string, status: number) => Response.json({ error }, { status, headers: NO_STORE })

const bearer = (request: Request) => /^Bearer\s+(ck_live_[A-Za-z0-9_-]{20,80})$/.exec(request.headers.get('authorization') ?? '')?.[1]

// Company blocked for an unpaid monthly fee: refused here. A failure to check never blocks.
async function blocked(key: string, deps: ProofDeps) {
  const { data } = await deps.rpc('api_billing_blocked', { p_key: key })
  return data === true
}

type Reply = { error?: string; mode?: ProofMode; results?: unknown; fingerprints?: string[]; ask_from?: string | null; questions?: Question[]; notice?: { chat_id: string | null; items: NoticeItem[] } }

async function call(fn: string, args: Record<string, unknown>, deps: ProofDeps): Promise<Reply | Response> {
  const { data, error } = await deps.rpc(fn, args)
  if (error || !data || typeof data !== 'object') return fail('unavailable', 503)
  const reply = data as Reply
  return reply.error ? fail(reply.error, STATUS[reply.error] ?? 400) : reply
}

export async function ingestProofs(request: Request, deps: ProofDeps): Promise<Response> {
  const key = bearer(request)
  if (!key) return fail('invalid_api_key', 401)
  if (!(request.headers.get('content-type') ?? '').includes('application/json')) return fail('json_required', 415)
  const raw = await request.text()
  if (raw.length > MAX_BYTES) return fail('payload_too_large', 413)
  let payload: unknown
  try {
    payload = JSON.parse(raw)
  } catch {
    return fail('invalid_json', 400)
  }
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) return fail('invalid_json', 400)
  if (await blocked(key, deps)) return fail('billing_blocked', 402)

  const reply = await call('api_ingest_payment_proofs', { p_key: key, p_payload: payload }, deps)
  if (reply instanceof Response) return reply
  const mode: ProofMode = reply.mode === 'live' ? 'live' : 'rehearsal'
  const chatId = reply.notice?.chat_id
  // In rehearsal "A conferir" stays empty (nothing is written), so the message points at the bills.
  const link = `${deps.siteUrl}/app/financeiro/empresa${mode === 'live' ? '/conferir' : ''}`
  const text = proofNoticeText({ items: reply.notice?.items ?? [] }, mode, link)
  const questions = reply.questions ?? []
  if (text || questions.length) {
    // The receipts are already recorded: a failed message must not make the sender repeat or lose them. It is recorded
    // instead (no content, nothing logged), so the screens say that notices are not arriving.
    let arrived = !!chatId
    if (chatId && text) {
      try { arrived = await deps.notify(chatId, text) } catch { arrived = false }
    }
    for (const question of chatId ? questions : []) {
      try {
        const sentId = await deps.ask?.(chatId!, questionMessage(question))
        if (sentId) await deps.rpc('api_note_proof_question', { p_chat: chatId, p_proof: question.proof_id, p_message_id: sentId })
        else arrived = false  // asked again on the next run
      } catch {
        arrived = false
      }
    }
    try { await deps.rpc('api_note_proof_notice', { p_key: key, p_ok: arrived }) } catch { /* the answer still stands */ }
  }
  // Only these two: the notice and the questions say what happened to the money and go to the owner alone.
  return Response.json({ mode, results: reply.results }, { status: 200, headers: NO_STORE })
}

export async function listReceivers(request: Request, deps: ProofDeps): Promise<Response> {
  const key = bearer(request)
  if (!key) return fail('invalid_api_key', 401)
  if (await blocked(key, deps)) return fail('billing_blocked', 402)
  const reply = await call('api_payee_fingerprints', { p_key: key }, deps)
  if (reply instanceof Response) return reply
  return Response.json({ mode: reply.mode, fingerprints: reply.fingerprints ?? [], ask_from: reply.ask_from ?? null }, { headers: NO_STORE })
}

// Read-only public API v1: the PROSESP contracts of one CPF still being discounted (ADR-0079, format in
// docs/integracoes/mel-contratos-prosesp.md). Authentication, company, scope, modules, rate limit, the rule and the
// consultation log are all in the database (public.api_lookup_contracts); this only moves bytes. The CPF travels in the
// body, never in the address, and nothing from the request or the answer is logged.
// The database client comes from the caller, so the whole behaviour is testable without a server.

export type LookupDeps = {
  rpc: (fn: string, args: Record<string, unknown>) => PromiseLike<{ data: unknown; error: unknown }>
}

const MAX_BYTES = 1_000
const REVIEWS = new Set(['banco_nao_configurado', 'proposta_em_andamento', 'fim_incerto', 'contrato_legado', 'dados_incompletos', 'estorno'])
const STATUS: Record<string, number> = {
  invalid_api_key: 401,
  insufficient_scope: 403,
  module_disabled: 403,
  api_key_owner_inactive: 403,
  rate_limited: 429,
  invalid_cpf: 422,
}
const NO_STORE = { 'Cache-Control': 'no-store' }
const fail = (error: string, status: number) => Response.json({ error }, { status, headers: NO_STORE })
const isObject = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v)

function validContract(c: unknown): c is Record<string, unknown> {
  if (!isObject(c) || c.consignataria !== 'PROSESP' || c.mensalidade !== null ||
    typeof c.valorLiberado !== 'number' || !Number.isFinite(c.valorLiberado) || c.valorLiberado <= 0 ||
    typeof c.prazo !== 'number' || !Number.isSafeInteger(c.prazo) || c.prazo <= 0 ||
    typeof c.dataContrato !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(c.dataContrato)) return false
  const date = new Date(c.dataContrato)
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === c.dataContrato
}

export async function lookupContracts(request: Request, deps: LookupDeps): Promise<Response> {
  try {
    return await handle(request, deps)
  } catch {
    return fail('unavailable', 503)
  }
}

async function handle(request: Request, deps: LookupDeps): Promise<Response> {
  const key = /^Bearer\s+(ck_live_[A-Za-z0-9_-]{20,80})$/.exec(request.headers.get('authorization') ?? '')?.[1]
  if (!key) return fail('invalid_api_key', 401)
  if (request.headers.get('content-type')?.split(';')[0].trim().toLowerCase() !== 'application/json') return fail('json_required', 415)
  const reader = request.body?.getReader()
  if (!reader) return fail('invalid_json', 400)
  const bytes = new Uint8Array(MAX_BYTES)
  let size = 0
  let payload: unknown
  try {
    for (;;) {
      const chunk = await reader.read()
      if (chunk.done) break
      if (size + chunk.value.byteLength > MAX_BYTES) {
        await reader.cancel()
        return fail('payload_too_large', 413)
      }
      bytes.set(chunk.value, size)
      size += chunk.value.byteLength
    }
    payload = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes.subarray(0, size)))
  } catch {
    return fail('invalid_json', 400)
  }
  if (!isObject(payload)) return fail('invalid_json', 400)
  // The database says whether the CPF is valid, after it has checked the key.
  const cpf = typeof payload.cpf === 'string' && payload.cpf.length <= 20 ? payload.cpf : ''

  // Company blocked for an unpaid monthly fee: refused here. A failure to check never blocks.
  const { data: blocked } = await deps.rpc('api_billing_blocked', { p_key: key })
  if (blocked === true) return fail('billing_blocked', 402)
  const { data, error } = await deps.rpc('api_lookup_contracts', { p_key: key, p_cpf: cpf })
  if (error || !isObject(data)) return fail('unavailable', 503)
  if ('error' in data) return typeof data.error === 'string' && Object.prototype.hasOwnProperty.call(STATUS, data.error)
    ? fail(data.error, STATUS[data.error]) : fail('unavailable', 503)
  if ('revisar' in data) return typeof data.revisar === 'string' && REVIEWS.has(data.revisar)
    ? Response.json({ revisar: data.revisar }, { headers: NO_STORE }) : fail('unavailable', 503)

  // Only the documented fields leave. An answer out of shape is a failure, never "no contracts".
  const { achou, contratos } = data
  if (!Array.isArray(contratos) || achou !== (contratos.length > 0) || !contratos.every(validContract)) return fail('unavailable', 503)
  return Response.json(
    { achou, contratos: contratos.map(c => ({ consignataria: c.consignataria, valorLiberado: c.valorLiberado, mensalidade: c.mensalidade, prazo: c.prazo, dataContrato: c.dataContrato })) },
    { headers: NO_STORE },
  )
}

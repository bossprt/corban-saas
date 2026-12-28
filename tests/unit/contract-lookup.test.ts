import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { lookupContracts, type LookupDeps } from '../../src/lib/contracts/lookup-api'

// Every name and value here is invented (public repository).
const KEY = 'ck_live_' + 'a'.repeat(32)
const format = JSON.parse(readFileSync('tests/unit/fixtures/mel-contratos-prosesp-formato.json', 'utf8')) as { casos: { nome: string; resposta: Record<string, unknown> }[] }

type Call = { fn: string; args: Record<string, unknown> }
function deps(answer: unknown = { achou: false, contratos: [] }, extra: { blocked?: boolean; error?: unknown } = {}) {
  const calls: Call[] = []
  const d: LookupDeps = {
    rpc: async (fn, args) => {
      calls.push({ fn, args })
      if (fn === 'api_billing_blocked') return { data: extra.blocked ?? false, error: null }
      return { data: extra.error ? null : answer, error: extra.error ?? null }
    },
  }
  return { d, calls }
}

const post = (body: string, headers: Record<string, string> = {}) =>
  new Request('https://corban.test/api/v1/contracts/lookup', { method: 'POST', body, headers: { authorization: `Bearer ${KEY}`, 'content-type': 'application/json', ...headers } })
const ask = (cpf: unknown = '90000000001') => post(JSON.stringify({ cpf }))

test('lookup: every answer of the agreed format leaves unchanged and is never cached', async () => {
  for (const caso of format.casos) {
    const { d, calls } = deps(caso.resposta)
    const res = await lookupContracts(ask(), d)
    assert.equal(res.status, 200, caso.nome)
    assert.equal(res.headers.get('cache-control'), 'no-store', caso.nome)
    assert.deepEqual(await res.json(), caso.resposta, caso.nome)
    assert.deepEqual(calls.at(-1), { fn: 'api_lookup_contracts', args: { p_key: KEY, p_cpf: '90000000001' } }, caso.nome)
  }
})

test('lookup: the review codes of the agreed format are the ones the database gives', () => {
  const sql = readFileSync('supabase/migrations/20261227210000_api_contract_lookup_v1.sql', 'utf8')
  const given = [...new Set([...sql.matchAll(/'(banco_nao_configurado|proposta_em_andamento|fim_incerto|contrato_legado|dados_incompletos|estorno)'/g)].map(m => m[1]))]
  const agreed = format.casos.map(c => c.resposta.revisar).filter(Boolean)
  assert.deepEqual([...agreed].sort(), [...given].sort())
})

test('lookup: only the documented fields leave, whatever the database returns', async () => {
  const { d } = deps({ achou: true, contratos: [{ consignataria: 'PROSESP', valorLiberado: 10, mensalidade: null, prazo: 3, dataContrato: '2026-10-15', nome: 'X' }], cpf: '90000000001' })
  assert.deepEqual(await (await lookupContracts(ask(), d)).json(), { achou: true, contratos: [{ consignataria: 'PROSESP', valorLiberado: 10, mensalidade: null, prazo: 3, dataContrato: '2026-10-15' }] })
  const review = deps({ revisar: 'estorno', achou: false, contratos: [] })
  assert.deepEqual(await (await lookupContracts(ask(), review.d)).json(), { revisar: 'estorno' })
})

test('lookup: refusals of the database become their status', async () => {
  const table: [string, number][] = [['invalid_api_key', 401], ['insufficient_scope', 403], ['module_disabled', 403], ['api_key_owner_inactive', 403], ['rate_limited', 429], ['invalid_cpf', 422]]
  for (const [error, status] of table) {
    const res = await lookupContracts(ask(), deps({ error }).d)
    assert.equal(res.status, status, error)
    assert.deepEqual(await res.json(), { error })
  }
})

test('lookup: a CPF that is not text is refused by the database, after the key is checked', async () => {
  for (const body of [{}, { cpf: 90000000001 }, { cpf: { a: 1 } }, { cpf: '9'.repeat(400) }]) {
    const { d, calls } = deps({ error: 'invalid_cpf' })
    assert.equal((await lookupContracts(post(JSON.stringify(body)), d)).status, 422)
    assert.deepEqual(calls.at(-1)?.args, { p_key: KEY, p_cpf: '' })
  }
})

test('lookup: without a key, JSON or a sane body nothing reaches the database', async () => {
  const cases: [Request, number, string][] = [
    [post('{}', { authorization: 'Bearer abc' }), 401, 'invalid_api_key'],
    [post('{}', { 'content-type': 'text/plain' }), 415, 'json_required'],
    [post('{}', { 'content-type': 'application/jsonp' }), 415, 'json_required'],
    [post(JSON.stringify({ cpf: 'á'.repeat(500) })), 413, 'payload_too_large'],
    [post(JSON.stringify({ cpf: 'x'.repeat(2000) })), 413, 'payload_too_large'],
    [post('{cpf'), 400, 'invalid_json'],
    [post('[]'), 400, 'invalid_json'],
    [post('null'), 400, 'invalid_json'],
  ]
  for (const [request, status, error] of cases) {
    const { d, calls } = deps()
    const res = await lookupContracts(request, d)
    assert.equal(res.status, status, error)
    assert.deepEqual(await res.json(), { error })
    assert.equal(res.headers.get('cache-control'), 'no-store')
    assert.deepEqual(calls, [])
  }
})

test('lookup: an unpaid company is refused before any contract is read', async () => {
  const { d, calls } = deps({ achou: false, contratos: [] }, { blocked: true })
  assert.equal((await lookupContracts(ask(), d)).status, 402)
  assert.deepEqual(calls.map(c => c.fn), ['api_billing_blocked'])
})

test('lookup: reject inconsistent, incomplete or unexpected replies without echoing them', async () => {
  const valid = { consignataria: 'PROSESP', valorLiberado: 500, mensalidade: null, prazo: 6, dataContrato: '2026-12-02' }
  const invalid = [{ prazo: 0 }, { prazo: 1.5 }, { mensalidade: 12 }, { valorLiberado: 0 }, { valorLiberado: Infinity }, { consignataria: 'other' }, { dataContrato: '2026-02-29' }]
  for (const answer of [{ achou: false, contratos: [valid] }, { achou: true, contratos: [] }, { revisar: 'unexpected' }, { error: 'unexpected' },
    ...invalid.map(bad => ({ achou: true, contratos: [valid, { ...valid, ...bad }] }))]) {
    const response = await lookupContracts(ask(), deps(answer).d)
    assert.equal(response.status, 503)
    assert.deepEqual(await response.json(), { error: 'unavailable' })
  }
})

test('lookup: transport failure stays private and never becomes an empty list', async () => {
  const response = await lookupContracts(ask(), { rpc: async () => { throw new Error('unexpected') } })
  assert.equal(response.status, 503)
  assert.equal(response.headers.get('cache-control'), 'no-store')
  assert.deepEqual(await response.json(), { error: 'unavailable' })
})

test('lookup: a database failure or an odd answer is "unavailable", never "no contracts"', async () => {
  for (const d of [deps(null, { error: { message: 'boom' } }).d, deps(null).d, deps('ok').d, deps({}).d, deps({ achou: 'sim', contratos: [] }).d, deps({ achou: false }).d, deps({ achou: true, contratos: [null] }).d]) {
    const res = await lookupContracts(ask(), d)
    assert.equal(res.status, 503)
    assert.deepEqual(await res.json(), { error: 'unavailable' })
  }
})

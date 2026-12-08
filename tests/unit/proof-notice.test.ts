import { test } from 'node:test'
import assert from 'node:assert/strict'
import { PROOF_REASON_SCREEN, PROOF_REASON_SHORT, proofNoticeText, type NoticeItem } from '../../src/lib/finance/proof-notice'
import { ingestProofs, listReceivers, type ProofDeps } from '../../src/lib/finance/proof-api'
import { sendTelegramWith } from '../../src/lib/finance/telegram'

// Every name and value here is invented (public repository).
const LINK = 'https://example.test/app/financeiro/empresa'
const item = (over: Partial<NoticeItem> = {}): NoticeItem => ({ outcome: 'settle', reason: null, payee: 'FORNECEDOR EXEMPLO', amount: '1234.5', paid_on: '2026-12-03', ...over })

test('proof notice: nothing to say when there are no items', () => {
  assert.equal(proofNoticeText({ items: [] }, 'live', LINK), null)
})

test('proof notice: rehearsal says nothing was written and what it would do', () => {
  const text = proofNoticeText({ items: [item()] }, 'rehearsal', LINK)!
  assert.ok(text.startsWith('ENSAIO — nada foi gravado'), text)
  assert.ok(text.includes('✅ Daria baixa: R$ 1.234,50 · FORNECEDOR EXEMPLO · 03/12'), text)
  assert.ok(!text.includes('Baixado'), text)
  assert.ok(text.endsWith(`Ver no sistema: ${LINK}`), text)
})

test('proof notice: live says what was done', () => {
  const text = proofNoticeText({ items: [item()] }, 'live', LINK)!
  assert.ok(text.startsWith('Baixa automática'), text)
  assert.ok(text.includes('✅ Baixado: R$ 1.234,50'), text)
  assert.ok(!text.includes('ENSAIO'), text)
})

test('proof notice: a doubt carries its reason in Portuguese', () => {
  const text = proofNoticeText({ items: [item({ outcome: 'doubt', reason: 'multiple' })] }, 'live', LINK)!
  assert.ok(text.includes('⚠️ Em dúvida: R$ 1.234,50'), text)
  assert.ok(text.includes('há mais de uma conta aberta com esse valor'), text)
  assert.ok(!text.includes('multiple'), text)
})

test('proof notice: a Pix with no bill is called out', () => {
  const text = proofNoticeText({ items: [item({ outcome: 'no_entry' })] }, 'live', LINK)!
  assert.ok(text.includes('❔ Sem conta lançada: R$ 1.234,50'), text)
})

test('proof notice: every reason the database can give has words for the message and the screen', () => {
  for (const reason of ['future_date', 'ambiguous_payee', 'duplicate_pix', 'returned', 'already_settled', 'multiple', 'due_later', 'amount_mismatch', 'settle_failed', 'returned_after_settle', 'unknown_payee', 'no_entry']) {
    assert.ok(PROOF_REASON_SHORT[reason], `short ${reason}`)
    assert.ok(PROOF_REASON_SCREEN[reason], `screen ${reason}`)
  }
})

test('proof notice: a long list stays inside one Telegram message and says how many were left out', () => {
  const items = Array.from({ length: 50 }, (_, i) => item({ outcome: 'doubt', reason: 'amount_mismatch', payee: `FORNECEDOR ${i} ${'X'.repeat(90)}` }))
  const text = proofNoticeText({ items }, 'live', LINK)!
  assert.ok(text.length <= 4096, String(text.length))
  const shown = text.split('⚠️').length - 1
  assert.ok(shown > 0 && shown < 50, String(shown))
  assert.ok(text.includes(`e mais ${50 - shown}`), text)
  assert.ok(text.endsWith(`Ver no sistema: ${LINK}`))
})

const KEY = 'ck_live_' + 'a'.repeat(40)
const post = (body: string, headers: Record<string, string> = {}) =>
  new Request('https://example.test/api/v1/payment-proofs', { method: 'POST', body, headers: { authorization: `Bearer ${KEY}`, 'content-type': 'application/json', ...headers } })
const answer = {
  mode: 'rehearsal',
  results: [{ message_id: 'm1', status: 'received' }],
  notice: { chat_id: '-1000000000000', items: [item()] },
}
function deps(reply: unknown, over: { blocked?: boolean; notify?: ProofDeps['notify']; rpcError?: boolean } = {}) {
  const calls: { fn: string; args: Record<string, unknown> }[] = []
  const sent: { chatId: string; text: string }[] = []
  const d: ProofDeps = {
    rpc: async (fn, args) => {
      calls.push({ fn, args })
      if (fn === 'api_billing_blocked') return { data: over.blocked ?? false, error: null }
      return over.rpcError ? { data: null, error: new Error('db') } : { data: reply, error: null }
    },
    notify: over.notify ?? (async (chatId, text) => { sent.push({ chatId, text }); return true }),
    siteUrl: 'https://example.test',
  }
  return { d, calls, sent }
}
const BODY = JSON.stringify({ proofs: [{ message_id: 'm1' }] })

test('proof entrance: answers only what happened per e-mail and sends the notice apart', async () => {
  const { d, calls, sent } = deps(answer)
  const res = await ingestProofs(post(BODY), d)
  assert.equal(res.status, 200)
  assert.equal(res.headers.get('cache-control'), 'no-store')
  assert.deepEqual(await res.json(), { mode: 'rehearsal', results: [{ message_id: 'm1', status: 'received' }] })
  assert.deepEqual(calls.map(c => c.fn), ['api_billing_blocked', 'api_ingest_payment_proofs', 'api_note_proof_notice'])
  assert.deepEqual(calls[1].args, { p_key: KEY, p_payload: JSON.parse(BODY) })
  assert.equal(sent.length, 1)
  assert.equal(sent[0].chatId, '-1000000000000')
  assert.ok(sent[0].text.includes('ENSAIO'))
  assert.ok(sent[0].text.includes('https://example.test/app/financeiro/empresa'))
})

test('proof entrance: in live mode the message points at "A conferir"', async () => {
  const { d, sent } = deps({ ...answer, mode: 'live' })
  await ingestProofs(post(BODY), d)
  assert.ok(sent[0].text.endsWith('https://example.test/app/financeiro/empresa/conferir'), sent[0].text)
})

test('proof entrance: no chat or nothing to tell sends no message', async () => {
  for (const notice of [{ chat_id: null, items: [item()] }, { chat_id: '-1000000000000', items: [] }]) {
    const { d, sent } = deps({ ...answer, notice })
    assert.equal((await ingestProofs(post(BODY), d)).status, 200)
    assert.equal(sent.length, 0)
  }
})

test('proof entrance: a Telegram failure never fails the request', async () => {
  const { d } = deps(answer, { notify: async () => { throw new Error('telegram down') } })
  assert.equal((await ingestProofs(post(BODY), d)).status, 200)
})

test('proof entrance: how the notice went is recorded, so a silent failure shows on screen', async () => {
  const noted = (calls: { fn: string; args: Record<string, unknown> }[]) => calls.filter(c => c.fn === 'api_note_proof_notice').map(c => c.args)
  const cases: [ProofDeps['notify'] | undefined, unknown, boolean][] = [
    [undefined, answer, true],
    [async () => false, answer, false],
    [async () => { throw new Error('telegram down') }, answer, false],
    // There was something to tell and no group to tell it to.
    [undefined, { ...answer, notice: { chat_id: null, items: [item()] } }, false],
  ]
  for (const [notify, reply, ok] of cases) {
    const { d, calls } = deps(reply, { notify })
    assert.equal((await ingestProofs(post(BODY), d)).status, 200)
    assert.deepEqual(noted(calls), [{ p_key: KEY, p_ok: ok }])
  }
  const quiet = deps({ ...answer, notice: { chat_id: '-1000000000000', items: [] } })
  await ingestProofs(post(BODY), quiet.d)
  assert.deepEqual(noted(quiet.calls), [])
})

test('proof entrance: database errors keep their HTTP meaning and carry no notice', async () => {
  const table: [string, number][] = [['invalid_api_key', 401], ['insufficient_scope', 403], ['module_disabled', 403], ['rate_limited', 429], ['not_configured', 409], ['invalid_payload', 422]]
  for (const [error, status] of table) {
    const { d, sent } = deps({ error })
    const res = await ingestProofs(post(BODY), d)
    assert.equal(res.status, status, error)
    assert.deepEqual(await res.json(), { error })
    assert.equal(sent.length, 0)
  }
})

test('proof entrance: refuses before reaching the database when the request is wrong', async () => {
  const cases: [Request, number][] = [
    [post(BODY, { authorization: 'Bearer nope' }), 401],
    [post(BODY, { 'content-type': 'text/plain' }), 415],
    [post('x'.repeat(32_001)), 413],
    [post('{'), 400],
    [post('[]'), 400],
  ]
  for (const [request, status] of cases) {
    const { d, calls } = deps(answer)
    assert.equal((await ingestProofs(request, d)).status, status)
    assert.equal(calls.length, 0)
  }
})

test('proof entrance: an unpaid company is stopped and a database failure is 503', async () => {
  const blocked = deps(answer, { blocked: true })
  assert.equal((await ingestProofs(post(BODY), blocked.d)).status, 402)
  assert.equal(blocked.calls.length, 1)
  const broken = deps(answer, { rpcError: true })
  assert.equal((await ingestProofs(post(BODY), broken.d)).status, 503)
})

test('receivers: gives back only the mode and the scrambled fingerprints', async () => {
  const { d, calls } = deps({ mode: 'rehearsal', fingerprints: ['ab'], extra: 'never' })
  const get = new Request('https://example.test/api/v1/payment-proofs/receivers', { headers: { authorization: `Bearer ${KEY}` } })
  const res = await listReceivers(get, d)
  assert.equal(res.status, 200)
  assert.equal(res.headers.get('cache-control'), 'no-store')
  assert.deepEqual(await res.json(), { mode: 'rehearsal', fingerprints: ['ab'], ask_from: null })
  assert.deepEqual(calls[1], { fn: 'api_payee_fingerprints', args: { p_key: KEY } })
  const none = await listReceivers(new Request('https://example.test/x'), d)
  assert.equal(none.status, 401)
})

test('telegram: sends plain text, says whether it arrived, and never throws', async () => {
  const calls: { url: string; body: unknown }[] = []
  const ok = (async (url: string, init: RequestInit) => { calls.push({ url, body: JSON.parse(String(init.body)) }); return new Response('{}') }) as typeof fetch
  assert.equal(await sendTelegramWith('TOKEN', '-1000000000000', 'oi & <b>', ok), true)
  assert.deepEqual(calls, [{ url: 'https://api.telegram.org/botTOKEN/sendMessage', body: { chat_id: '-1000000000000', text: 'oi & <b>', disable_web_page_preview: true } }])
  assert.equal(await sendTelegramWith(undefined, '-1000000000000', 'oi', ok), false)
  assert.equal(await sendTelegramWith('TOKEN', '', 'oi', ok), false)
  assert.equal(calls.length, 1)
  // Telegram answers "chat not found" or "bot was kicked" with an error status, not an exception.
  assert.equal(await sendTelegramWith('TOKEN', '1', 'oi', (async () => new Response('{"ok":false}', { status: 400 })) as typeof fetch), false)
  assert.equal(await sendTelegramWith('TOKEN', '1', 'oi', (async () => { throw new Error('offline') }) as typeof fetch), false)
})

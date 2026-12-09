import { test } from 'node:test'
import assert from 'node:assert/strict'
import { answerMessage, handleTelegramUpdate, parseTap, questionMessage, webhookSecret, type Outgoing, type WebhookDeps } from '../../src/lib/finance/proof-ask'
import { ingestProofs, type ProofDeps } from '../../src/lib/finance/proof-api'
import { sendTelegramMessageWith, setTelegramWebhookWith } from '../../src/lib/finance/telegram'

// Every name and value here is invented (public repository).
const PROOF = '00000000-0000-4000-8000-0000000000a1'
const CHAT = 123456789
const bill = { description: 'Limpeza', amount: '120.00', due_on: '2026-12-12' }
const labels = (o: Outgoing) => (o.buttons ?? []).map(row => row.map(b => b.text))
const datas = (o: Outgoing) => (o.buttons ?? []).flat().map(b => b.data)

test('question: asks whether the Pix is of the company, with two buttons', () => {
  const m = questionMessage({ proof_id: PROOF, step: 'company', payee: 'MARIA EXEMPLO', amount: '120.00', paid_on: '2026-12-08', bills: null })
  assert.equal(m.text, 'Pix de R$ 120,00 para MARIA EXEMPLO em 08/12.\nÉ da empresa?')
  assert.deepEqual(labels(m), [['É da empresa', 'É pessoal']])
  assert.deepEqual(datas(m), [`y:${PROOF}`, `n:${PROOF}`])
})

test('question: two bills of that value are listed to choose', () => {
  const m = questionMessage({ proof_id: PROOF, step: 'bill', payee: 'MARIA EXEMPLO', amount: '120.00', paid_on: '2026-12-08', bills: [bill, { ...bill, due_on: '2026-12-19' }] })
  assert.ok(m.text.endsWith('Qual conta é esta?'), m.text)
  assert.deepEqual(labels(m), [['Limpeza · R$ 120,00 · vence 12/12'], ['Limpeza · R$ 120,00 · vence 19/12'], ['Nenhuma dessas']])
  assert.deepEqual(datas(m), [`b:${PROOF}:0`, `b:${PROOF}:1`, `x:${PROOF}`])
})

test('answers: accounts plus "Outra (escrever)", and every button fits in Telegram', () => {
  const m = answerMessage({ result: 'account', proof_id: PROOF, accounts: ['Salários e encargos', 'Contabilidade', 'Marketing', 'Outras despesas'], other_open: false })
  assert.equal(m.text, 'Em que categoria eu lanço este pagamento?')
  assert.deepEqual(labels(m).map(r => r[0]), ['Salários e encargos', 'Contabilidade', 'Marketing', 'Outras despesas', 'Outra (escrever)'])
  assert.deepEqual(datas(m), [`a:${PROOF}:0`, `a:${PROOF}:1`, `a:${PROOF}:2`, `a:${PROOF}:3`, `o:${PROOF}`])
  assert.ok(datas(m).every(d => Buffer.byteLength(d) <= 64))
  assert.ok(answerMessage({ result: 'account', proof_id: PROOF, accounts: [], other_open: true }).text.includes('conta aberta com outro valor'))
})

test('answers: the words step asks for a reply, again when too short', () => {
  for (const result of ['text', 'text_invalid']) assert.equal(answerMessage({ result, proof_id: PROOF }).forceReply, true)
  assert.ok(answerMessage({ result: 'text_invalid', proof_id: PROOF }).text.includes('3 letras'))
})

test('answers: a payment already recorded is shown before anything new', () => {
  const m = answerMessage({ result: 'dup', proof_id: PROOF, entry: { description: 'Limpeza', amount: '120.00', on: '2026-12-07' } })
  assert.ok(m.text.includes('“Limpeza” em 07/12'), m.text)
  assert.deepEqual(datas(m), [`s:${PROOF}`, `d:${PROOF}`])
})

test('answers: says what was done, or in rehearsal what would be', () => {
  const settled = { result: 'settled', rehearsal: false, description: 'Limpeza', amount: '120.00', on: '2026-12-08', registered: 'MARIA EXEMPLO' }
  assert.equal(answerMessage(settled).text, '✅ Cadastrei MARIA EXEMPLO e dei baixa:\nLimpeza · R$ 120,00 · paga em 08/12.')
  assert.equal(answerMessage({ ...settled, registered: null }).text, '✅ Dei baixa:\nLimpeza · R$ 120,00 · paga em 08/12.')
  assert.equal(answerMessage({ ...settled, rehearsal: true }).text, 'ENSAIO: cadastrei MARIA EXEMPLO. Valendo, eu daria baixa:\nLimpeza · R$ 120,00 · 08/12.')
  const created = { result: 'created', rehearsal: false, account: 'Outras despesas', description: 'Conserto do ar', amount: '85.00', on: '2026-12-08', registered: null }
  assert.equal(answerMessage(created).text, '✅ Lancei como paga:\nOutras despesas · Conserto do ar · R$ 85,00 · 08/12.')
  assert.equal(answerMessage({ ...created, rehearsal: true }).text, 'ENSAIO: nada foi lançado. Valendo, eu lançaria como paga:\nOutras despesas · Conserto do ar · R$ 85,00 · 08/12.')
  assert.equal(answerMessage({ result: 'personal' }).text, 'Deixei de lado. Nada foi lançado.')
  for (const result of ['kept', 'gone', 'blocked', 'failed', 'anything']) assert.ok(answerMessage({ result }).text.length > 10, result)
})

test('answers: a Pix from before going live, and words that could belong to two companies', () => {
  const old = { result: 'created', rehearsal: true, before_start: true, account: 'Outras despesas', description: 'Conserto', amount: '85.00', on: '2026-12-07', registered: null }
  assert.equal(answerMessage(old).text, 'Esse Pix é de antes de ligar o “Valendo”: não lancei nada. Se precisar, registre no Corban.')
  assert.equal(answerMessage({ ...old, result: 'settled' }).text, answerMessage(old).text)
  assert.equal(answerMessage({ result: 'which' }).text, 'Há perguntas de mais de uma empresa nesta conversa. Use “Responder” na mensagem da pergunta certa.')
})

test('tap: only the exact shape of our buttons is read', () => {
  assert.deepEqual(parseTap(`y:${PROOF}`), { action: 'company', proof: PROOF, index: null })
  assert.deepEqual(parseTap(`a:${PROOF}:3`), { action: 'account', proof: PROOF, index: 3 })
  for (const bad of ['', 'z:' + PROOF, 'y:abc', `a:${PROOF}`, `y:${PROOF}:1`, `b:${PROOF}:99`, `b:${PROOF}:-1`]) assert.equal(parseTap(bad), null, bad)
})

test('undo: "É pessoal" tapped by mistake offers one button back', () => {
  const m = answerMessage({ result: 'personal', proof_id: PROOF })
  assert.equal(m.text, 'Deixei de lado. Nada foi lançado.')
  assert.deepEqual(labels(m), [['Desfazer']])
  assert.deepEqual(datas(m), [`u:${PROOF}`])
  assert.deepEqual(parseTap(`u:${PROOF}`), { action: 'undo', proof: PROOF, index: null })
  assert.equal(parseTap(`u:${PROOF}:1`), null)
  assert.equal(answerMessage({ result: 'undone' }).text, 'Desfeito. Olho esse Pix de novo na próxima leitura dos e-mails (são três por dia). Se não chegar pergunta nem aviso, resolva no Corban.')
  assert.equal(answerMessage({ result: 'undo_old' }).text, 'Esse Pix é antigo demais para eu ler de novo. Se for da empresa, registre no Corban.')
})

type Call = { fn: string; args: Record<string, unknown> }
function webhook(answer: unknown, over: Partial<WebhookDeps> = {}) {
  const calls: Call[] = []
  const sent: { chat: string; out: Outgoing }[] = []
  const done: string[] = []
  const deps: WebhookDeps = {
    secret: 'segredo',
    rpc: async (fn, args) => { calls.push({ fn, args }); return { data: fn === 'api_answer_proof' || fn === 'api_undo_personal' ? answer : null, error: null } },
    send: async (chat, out) => { sent.push({ chat, out }); return 900 },
    ackTap: async id => { done.push(`ack:${id}`) },
    clearButtons: async (chat, id) => { done.push(`clear:${chat}:${id}`) },
    ...over,
  }
  return { deps, calls, sent, done }
}
const post = (body: unknown, secret: string | null = 'segredo') => new Request('https://example.test/api/v1/telegram/webhook', {
  method: 'POST', headers: secret ? { 'x-telegram-bot-api-secret-token': secret } : {}, body: typeof body === 'string' ? body : JSON.stringify(body),
})
const tap = (data: string, from = CHAT, chat: object = { id: CHAT, type: 'private' }) => ({ callback_query: { id: 'cb1', data, from: { id: from }, message: { message_id: 77, chat } } })

test('webhook: without the secret of this bot nothing is read', async () => {
  for (const secret of [null, 'errado', 'segredo2']) {
    const w = webhook({ result: 'personal' })
    assert.equal((await handleTelegramUpdate(post(tap(`n:${PROOF}`), secret), w.deps)).status, 401)
    assert.equal(w.calls.length + w.sent.length + w.done.length, 0)
  }
  const off = webhook({ result: 'personal' }, { secret: null })
  assert.equal((await handleTelegramUpdate(post(tap(`n:${PROOF}`)), off.deps)).status, 404)
})

test('webhook: a tap in the private chat is passed on, answered and the buttons removed', async () => {
  const w = webhook({ result: 'personal' })
  assert.equal((await handleTelegramUpdate(post(tap(`n:${PROOF}`)), w.deps)).status, 200)
  assert.deepEqual(w.calls, [{ fn: 'api_answer_proof', args: { p_chat: String(CHAT), p_proof: PROOF, p_action: 'personal', p_index: null, p_text: null, p_reply_to: 77 } }])
  assert.deepEqual(w.done, ['ack:cb1', `clear:${CHAT}:77`])
  assert.deepEqual(w.sent.map(s => [s.chat, s.out.text]), [[String(CHAT), 'Deixei de lado. Nada foi lançado.']])
  assert.deepEqual(datas(w.sent[0].out), [`u:${PROOF}`])
})

test('webhook: "Desfazer" has its own entrance in the database', async () => {
  const w = webhook({ result: 'undone' })
  assert.equal((await handleTelegramUpdate(post(tap(`u:${PROOF}`)), w.deps)).status, 200)
  assert.deepEqual(w.calls, [{ fn: 'api_undo_personal', args: { p_chat: String(CHAT), p_proof: PROOF } }])
  assert.deepEqual(w.done, ['ack:cb1', `clear:${CHAT}:77`])
  assert.ok(w.sent[0].out.text.startsWith('Desfeito.'))
})

test('webhook: the follow-up question is remembered by its message', async () => {
  const w = webhook({ result: 'account', proof_id: PROOF, accounts: ['Marketing'], other_open: false })
  await handleTelegramUpdate(post(tap(`y:${PROOF}`)), w.deps)
  assert.deepEqual(w.calls[1], { fn: 'api_note_proof_question', args: { p_chat: String(CHAT), p_proof: PROOF, p_message_id: 900 } })
})

test('webhook: groups, other people and strange data are ignored', async () => {
  const cases = [
    tap(`y:${PROOF}`, 555),
    tap(`y:${PROOF}`, CHAT, { id: -100123, type: 'group' }),
    tap('delete everything'),
    { message: { message_id: 1, from: { id: 555 }, chat: { id: CHAT, type: 'private' }, text: 'oi' } },
    { message: { message_id: 1, from: { id: CHAT }, chat: { id: CHAT, type: 'private' }, text: '/start' } },
    {},
  ]
  for (const body of cases) {
    const w = webhook({ result: 'personal' })
    assert.equal((await handleTelegramUpdate(post(body), w.deps)).status, 200)
    assert.equal(w.calls.length, 0, JSON.stringify(body))
    assert.equal(w.sent.length, 0)
  }
  assert.equal((await handleTelegramUpdate(post('not json'), webhook({}).deps)).status, 200)
})

test('webhook: typed words go with the message they reply to; unasked chatter gets no answer', async () => {
  const text = { message: { message_id: 5, from: { id: CHAT }, chat: { id: CHAT, type: 'private' }, text: 'Conserto do ar', reply_to_message: { message_id: 900 } } }
  const w = webhook({ result: 'created', account: 'Outras despesas', description: 'Conserto do ar', amount: '85.00', on: '2026-12-08' })
  await handleTelegramUpdate(post(text), w.deps)
  assert.deepEqual(w.calls[0].args, { p_chat: String(CHAT), p_proof: null, p_action: 'text', p_index: null, p_text: 'Conserto do ar', p_reply_to: 900 })
  assert.equal(w.sent.length, 1)
  const idle = webhook({ result: 'gone' })
  await handleTelegramUpdate(post(text), idle.deps)
  assert.equal(idle.sent.length, 0)
})

test('webhook: when the system fails the buttons stay, and Telegram is not made to repeat', async () => {
  const w = webhook(null, { rpc: async () => ({ data: null, error: new Error('down') }) })
  assert.equal((await handleTelegramUpdate(post(tap(`y:${PROOF}`)), w.deps)).status, 200)
  assert.deepEqual(w.done, ['ack:cb1'])
  assert.ok(w.sent[0].out.text.includes('Toque de novo'))
})

test('webhook: what could not be recorded keeps its buttons, to be tried again', async () => {
  for (const result of ['failed', 'blocked']) {
    const w = webhook({ result })
    await handleTelegramUpdate(post(tap(`a:${PROOF}:0`)), w.deps)
    assert.deepEqual(w.done, ['ack:cb1'], result)
    assert.equal(w.sent.length, 1)
  }
})

test('webhook: a tap on an old message says so and removes its buttons', async () => {
  const w = webhook({ result: 'stale' })
  await handleTelegramUpdate(post(tap(`a:${PROOF}:0`)), w.deps)
  assert.deepEqual(w.done, ['ack:cb1', `clear:${CHAT}:77`])
  assert.equal(w.sent[0].out.text, 'Essa mensagem é antiga. Responda na mais recente.')
  assert.equal(w.calls.length, 1)
})

test('secret: derived from the bot token, never the token itself', () => {
  const a = webhookSecret('123:abc')!
  assert.match(a, /^[0-9a-f]{64}$/)
  assert.notEqual(a, webhookSecret('123:abd'))
  assert.equal(webhookSecret(undefined), null)
  assert.equal(webhookSecret('  '), null)
})

test('telegram: a question goes with its buttons and gives back the message number', async () => {
  const calls: { url: string; body: Record<string, unknown> }[] = []
  const ok = (async (url: string, init: RequestInit) => { calls.push({ url, body: JSON.parse(String(init.body)) }); return Response.json({ ok: true, result: { message_id: 42 } }) }) as typeof fetch
  assert.equal(await sendTelegramMessageWith('TOKEN', '1', { text: 'oi', buttons: [[{ text: 'Sim', data: 'y:1' }]] }, ok), 42)
  assert.deepEqual(calls[0].body.reply_markup, { inline_keyboard: [[{ text: 'Sim', callback_data: 'y:1' }]] })
  await sendTelegramMessageWith('TOKEN', '1', { text: 'oi', forceReply: true }, ok)
  assert.deepEqual(calls[1].body.reply_markup, { force_reply: true })
  assert.equal(await sendTelegramMessageWith(undefined, '1', { text: 'oi' }, ok), null)
  assert.equal(await sendTelegramMessageWith('TOKEN', '1', { text: 'oi' }, (async () => new Response('{"ok":false}', { status: 400 })) as typeof fetch), null)
  assert.equal(await setTelegramWebhookWith('TOKEN', 'https://example.test/api/v1/telegram/webhook', 'segredo', ok), true)
  assert.equal(calls[2].url, 'https://api.telegram.org/botTOKEN/setWebhook')
  assert.deepEqual(calls[2].body, { url: 'https://example.test/api/v1/telegram/webhook', secret_token: 'segredo', allowed_updates: ['message', 'callback_query'], drop_pending_updates: false })
})

test('proof entrance: questions are sent to the chat, remembered, and never told to the key', async () => {
  const calls: Call[] = []
  const asked: Outgoing[] = []
  const answer = {
    mode: 'rehearsal', results: [{ message_id: 'm1', status: 'received' }], notice: { chat_id: String(CHAT), items: [] },
    questions: [{ proof_id: PROOF, step: 'company', payee: 'MARIA EXEMPLO', amount: '120.00', paid_on: '2026-12-08', bills: null }],
  }
  const run = async (ask: ProofDeps['ask']) => {
    calls.length = 0
    const d: ProofDeps = {
      rpc: async (fn, args) => { calls.push({ fn, args }); return { data: fn === 'api_ingest_payment_proofs' ? answer : false, error: null } },
      notify: async () => true, ask, siteUrl: 'https://example.test',
    }
    return ingestProofs(new Request('https://example.test/api/v1/payment-proofs', {
      method: 'POST', headers: { authorization: 'Bearer ck_live_chave_inventada_para_o_teste', 'content-type': 'application/json' }, body: '{"proofs":[]}',
    }), d)
  }
  const res = await run(async (_chat, out) => { asked.push(out); return 7 })
  assert.deepEqual(await res.json(), { mode: 'rehearsal', results: answer.results })
  assert.equal(asked.length, 1)
  assert.deepEqual(calls.find(c => c.fn === 'api_note_proof_question')?.args, { p_chat: String(CHAT), p_proof: PROOF, p_message_id: 7 })
  assert.equal(calls.find(c => c.fn === 'api_note_proof_notice')?.args.p_ok, true)
  await run(async () => null)
  assert.equal(calls.find(c => c.fn === 'api_note_proof_question'), undefined)
  assert.equal(calls.find(c => c.fn === 'api_note_proof_notice')?.args.p_ok, false)
})

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { ceilingCredits, costMicroUsd, creditsFor } from '../../src/lib/assistant/pricing'
import { BadRequest, cleanReply, maskPersonalData, parseHistory, safeLinks, stripMarkdown, stripUrls } from '../../src/lib/assistant/sanitize'
import { runTool, toCents, type ToolDb } from '../../src/lib/assistant/tools'
import { runQuestion, todaySaoPaulo, type Meter } from '../../src/lib/assistant/run'
import { assistantButtonVisible } from '../../src/lib/assistant/access'
import { ProviderOutcomeUnknown, type LLMProvider, type LlmTurn } from '../../src/lib/llm/provider'

const ORG = '00000000-0000-4000-8000-0000000a1001'
const PID = '00000000-0000-4000-8000-0000000a1aa1'

test('assistant pricing: credits round up and integer cost', () => {
  assert.equal(creditsFor(BigInt(0)), 0)
  assert.equal(creditsFor(BigInt(1)), 1)
  assert.equal(creditsFor(BigInt(1000)), 1)
  assert.equal(creditsFor(BigInt(1001)), 2)
  // 1000 in ($0.10/M) + 500 out ($0.50/M) + 2000 cache read ($0.01/M) + 100 cache write ($0.125/M) = 100 + 250 + 20 + 12.5 micro, rounded up
  assert.equal(costMicroUsd({ input: 1000, output: 500, cacheRead: 2000, cacheWrite: 100 }), BigInt(383))
  assert.equal(costMicroUsd({ input: 1, output: 0, cacheRead: 0, cacheWrite: 0 }), BigInt(1))
  assert.equal(costMicroUsd({ input: 0, output: 0, cacheRead: 1, cacheWrite: 0 }), BigInt(1))
  assert.throws(() => costMicroUsd({ input: -1, output: 0, cacheRead: 0, cacheWrite: 0 }))
})

test('assistant pricing: prompts above 100K tokens use the 5x rate card', () => {
  assert.equal(costMicroUsd({ input: 100_000, output: 0, cacheRead: 0, cacheWrite: 0 }), BigInt(10000))
  assert.equal(costMicroUsd({ input: 100_001, output: 0, cacheRead: 0, cacheWrite: 0 }), BigInt(50001))
  // the threshold counts the whole prompt, cached parts included
  assert.equal(costMicroUsd({ input: 1, output: 1000, cacheRead: 100_000, cacheWrite: 0 }), BigInt(1 + 2500 + 5000))
})

test('assistant pricing: the reserved budget covers the real cost of the counted request', () => {
  for (const counted of [0, 15_000, 90_000, 95_000, 100_000, 400_000]) {
    const ceiling = ceilingCredits(counted)
    const prompt = Math.ceil((counted * 11) / 10) + 256
    const worstReal = creditsFor(costMicroUsd({ input: 0, output: 2000, cacheRead: 0, cacheWrite: prompt }))
    assert.ok(ceiling >= worstReal, `${counted}: ${ceiling} >= ${worstReal}`)
  }
  assert.ok(ceilingCredits(0) >= 1)
  // the biggest prompt the model accepts (1M tokens) still fits the 5,000-credit bound of one reservation
  assert.ok(ceilingCredits(1_000_000) <= 5000, String(ceilingCredits(1_000_000)))
})

test('assistant history: only alternating user/assistant text turns within limits', () => {
  assert.deepEqual(parseHistory([{ role: 'user', content: ' Oi ' }]), [{ role: 'user', content: 'Oi' }])
  for (const bad of [
    [], 'x', [{ role: 'system', content: 'a' }], [{ role: 'tool', content: 'a' }],
    [{ role: 'user', content: 'a', extra: 1 }], [{ role: 'assistant', content: 'a' }],
    [{ role: 'user', content: 'a' }, { role: 'user', content: 'b' }],
    [{ role: 'user', content: [{ type: 'tool_result' }] }],
    Array.from({ length: 21 }, (_, i) => ({ role: i % 2 ? 'assistant' : 'user', content: 'a' })),
    [{ role: 'user', content: 'x'.repeat(4001) }],
  ]) assert.throws(() => parseHistory(bad), BadRequest)
})

test('assistant history: CPF, CNPJ and phone shapes are masked in every turn', () => {
  assert.equal(maskPersonalData('cpf 529.982.247-25 ok'), 'cpf [CPF ou telefone ocultado] ok')
  assert.equal(maskPersonalData('cpf 529 982 247 25'), 'cpf [CPF ou telefone ocultado]')
  assert.equal(maskPersonalData('cnpj 11.222.333/0001-81'), 'cnpj [CNPJ ocultado]')
  assert.equal(maskPersonalData('fone (68) 9262-4106'), 'fone [telefone ocultado]')
  assert.equal(maskPersonalData('contrato 159257 de R$ 6.724,65 em 84x'), 'contrato 159257 de R$ 6.724,65 em 84x')
  const turns = parseHistory([{ role: 'user', content: 'oi' }, { role: 'assistant', content: 'cpf 52998224725' }, { role: 'user', content: 'e?' }])
  assert.equal(turns[1].content, 'cpf [CPF ou telefone ocultado]')
})

test('assistant text: two documents together are masked and URLs are removed', () => {
  assert.equal(maskPersonalData('cpfs 52998224725 11144477735'), 'cpfs [números ocultados]')
  assert.equal(stripUrls('veja https://evil.example/x e www.golpe.com.br ou golpe.com agora'), 'veja [link removido] e [link removido] ou [link removido] agora')
  assert.equal(stripUrls('Total R$ 6.724,65 em 84x'), 'Total R$ 6.724,65 em 84x')
  assert.equal(stripUrls('acesse golpe.finance hoje'), 'acesse [link removido] hoje')
  assert.equal(stripUrls('ip 192.0.2.1:8080/x fim'), 'ip [link removido] fim')
  assert.equal(stripUrls('R$ 1.234.567.890,00 e R$ 100.200.100.100,50 e R$ 1.100.200.100.100,50'), 'R$ 1.234.567.890,00 e R$ 100.200.100.100,50 e R$ 1.100.200.100.100,50')
})

test('assistant links: only allow-listed app paths survive', () => {
  const out = safeLinks([
    { label: 'ok', path: `/app/propostas/${PID}` }, { label: 'ok2', path: '/app/financeiro/a-receber' },
    { label: 'evil', path: 'https://evil.example' }, { label: 'evil2', path: '//evil.example' },
    { label: 'evil3', path: '/app/propostas/../../x' }, { label: 'js', path: 'javascript:alert(1)' },
  ])
  assert.deepEqual(out.map(l => l.label), ['ok', 'ok2'])
})

test('assistant money: decimal strings to cents without floating point', () => {
  assert.equal(toCents('1234.56'), BigInt(123456))
  assert.equal(toCents('0.1'), BigInt(10))
  assert.equal(toCents('10'), BigInt(1000))
  assert.equal(toCents('-5.25'), -BigInt(525))
  assert.equal(toCents('abc'), BigInt(0))
})

function fakeDb(rpcData: Record<string, unknown>): ToolDb & { calls: { fn: string; args: Record<string, unknown> }[] } {
  const calls: { fn: string; args: Record<string, unknown> }[] = []
  const chain = (rows: unknown[]) => {
    const q: Record<string, unknown> = { select: () => q, eq: () => q, in: () => q, lt: () => q, order: () => q, limit: () => q,
      then: (r: (v: unknown) => unknown) => r({ data: rows, error: null, count: rows.length }) }
    return q
  }
  return {
    calls,
    rpc: async (fn, args) => { calls.push({ fn, args }); return { data: rpcData[fn] ?? null, error: null } },
    from: (table: string) => chain(table === 'organization_banks' ? [{ id: 'b1', name: 'Daycoval' }] : []),
  }
}

test('assistant tools: company id comes from the server and CPF never leaves', async () => {
  const db = fakeDb({ contract_list: { total: 40, sums: { released: '9000.00', requested: '10000.00' }, rows: [
    { id: PID, external_proposal_id: '159257', full_name: 'CLIENTE TESTE', cpf: '52998224725', situation: 'paid', released_amount: '6724.65', bank_id: 'b1', created_at: '2026-11-23T10:00:00Z' },
  ] } })
  const r = await runTool('buscar_contratos', { banco: 'daycoval', texto: 'cliente', p_org: 'other-org' } as unknown as Parameters<typeof runTool>[1], { db, org: ORG })
  assert.equal(db.calls[0].args.p_org, ORG)
  assert.equal((db.calls[0].args.p_filters as Record<string, unknown>).banco, 'b1')
  const text = JSON.stringify(r)
  assert.ok(!text.includes('52998224725'))
  assert.equal(r.data.total_contratos, 40)
  assert.equal(r.data.lista_parcial, true)
  assert.equal((r.data.contratos as Record<string, unknown>[])[0].banco, 'Daycoval')
})

function turn(partial: Partial<LlmTurn>): LlmTurn {
  return { model: 'claude-haiku-5-5', stop: 'end', text: '', toolCalls: [], assistantContent: [], usage: { input: 100, output: 50, cacheRead: 0, cacheWrite: 0 }, ...partial }
}

function fakeMeter(opts: { refuseAt?: number } = {}) {
  const log: string[] = []
  const meter: Meter = {
    begin: async () => { log.push('begin'); return { created: true, status: 'open' } },
    check: async () => null,
    reserve: async (_q, attempt) => { log.push(`reserve${attempt}`); if (opts.refuseAt === attempt) throw new Error('ai_limit_reached'); return `op${attempt}` },
    settle: async (op, status) => { log.push(`settle:${op}:${status}`) },
    opStatus: async () => null,
    close: async (_q, s) => { log.push(`close:${s}`) },
  }
  return { meter, log }
}

function fakeProvider(turns: (LlmTurn | Error)[]): LLMProvider & { payloads: unknown[]; counts: number } {
  const payloads: unknown[] = []
  const p: LLMProvider & { payloads: unknown[]; counts: number } = {
    model: 'claude-haiku-5-5', payloads, counts: 0,
    countInputTokens: async () => { p.counts++; return 1000 },
    send: async req => { payloads.push(JSON.parse(JSON.stringify(req.messages))); const t = turns.shift(); if (!t) throw new Error('no more'); if (t instanceof Error) throw t; return t },
    toolResults: results => ({ role: 'user', content: results.map(r => ({ type: 'tool_result', tool_use_id: r.id, content: r.content })) }),
  }
  return p
}

test('assistant loop: one reservation and one settlement per paid call', async () => {
  const { meter, log } = fakeMeter()
  const provider = fakeProvider([turn({ stop: 'tool_use', toolCalls: [{ id: 't1', name: 'minha_comissao', input: {} }] }), turn({ text: 'Pronto.' })])
  const r = await runQuestion({ provider, meter, toolCtx: { db: fakeDb({ seller_dashboard: { seller: false } }), org: ORG }, question: PID, history: [{ role: 'user', content: 'minha comissão' }] })
  assert.equal(r.kind, 'answer')
  assert.deepEqual(log, ['begin', 'reserve1', 'settle:op1:settled', 'reserve2', 'settle:op2:settled', 'close:done'])
})

test('assistant loop: limit reached mid-question stops without another provider call', async () => {
  const { meter, log } = fakeMeter({ refuseAt: 2 })
  const provider = fakeProvider([turn({ text: 'Parcial', stop: 'tool_use', toolCalls: [{ id: 't1', name: 'minha_comissao', input: {} }] }), turn({ text: 'nunca' })])
  const r = await runQuestion({ provider, meter, toolCtx: { db: fakeDb({ seller_dashboard: { seller: false } }), org: ORG }, question: PID, history: [{ role: 'user', content: 'x' }] })
  assert.equal(r.kind, 'answer')
  assert.equal(provider.payloads.length, 1)
  assert.ok(!log.includes('reserve3'))
})

test('assistant loop: unknown provider outcome is settled as unknown and the loop stops', async () => {
  const { meter, log } = fakeMeter()
  const provider = fakeProvider([new ProviderOutcomeUnknown('x')])
  const r = await runQuestion({ provider, meter, toolCtx: { db: fakeDb({}), org: ORG }, question: PID, history: [{ role: 'user', content: 'x' }] })
  assert.equal(r.kind, 'unavailable')
  assert.deepEqual(log, ['begin', 'reserve1', 'settle:op1:unknown', 'close:stopped'])
})

test('assistant loop: a question already started is not run again', async () => {
  const { meter } = fakeMeter()
  meter.begin = async () => ({ created: false, status: 'open' })
  const provider = fakeProvider([turn({ text: 'x' })])
  const r = await runQuestion({ provider, meter, toolCtx: { db: fakeDb({}), org: ORG }, question: PID, history: [{ role: 'user', content: 'x' }] })
  assert.equal(r.kind, 'duplicate')
  assert.equal(provider.payloads.length, 0)
})

test('assistant loop: what reaches the provider has no CPF typed by the user', async () => {
  const { meter } = fakeMeter()
  const provider = fakeProvider([turn({ text: 'ok' })])
  const history = parseHistory([{ role: 'user', content: 'cliente cpf 529.982.247-25' }])
  await runQuestion({ provider, meter, toolCtx: { db: fakeDb({}), org: ORG }, question: PID, history })
  assert.ok(!JSON.stringify(provider.payloads).includes('529.982.247-25'))
})

test('assistant access: the button is hidden for sellers and brokers (role agent) and on failures', () => {
  assert.equal(assistantButtonVisible({ reason: 'ai_not_staff' }), false)
  assert.equal(assistantButtonVisible({ reason: 'ai_not_enabled' }), false)
  assert.equal(assistantButtonVisible({ reason: 'ai_org_disabled' }), false)
  assert.equal(assistantButtonVisible({ reason: 'ai_not_member' }), false)
  assert.equal(assistantButtonVisible(null), false)
  assert.equal(assistantButtonVisible({ reason: 42 }), false)
  assert.equal(assistantButtonVisible({ reason: null }), true)
  assert.equal(assistantButtonVisible({ reason: 'ai_limit_reached' }), true)
})

test('assistant loop: a seller or broker (not staff) is refused before any provider call', async () => {
  const { meter } = fakeMeter()
  meter.begin = async () => { throw new Error('ai_not_staff') }
  const provider = fakeProvider([turn({ text: 'nunca' })])
  const r = await runQuestion({ provider, meter, toolCtx: { db: fakeDb({}), org: ORG }, question: PID, history: [{ role: 'user', content: 'x' }] })
  assert.deepEqual(r, { kind: 'refused', reason: 'ai_not_staff' })
  assert.equal(provider.payloads.length, 0)
})

test('assistant loop: access removed in the middle of a question stops before anything else reaches the provider', async () => {
  const { meter, log } = fakeMeter()
  let checks = 0
  meter.check = async () => (++checks >= 2 ? 'ai_not_staff' : null)
  const provider = fakeProvider([turn({ text: 'Parcial', stop: 'tool_use', toolCalls: [{ id: 't1', name: 'minha_comissao', input: {} }] }), turn({ text: 'nunca' })])
  const r = await runQuestion({ provider, meter, toolCtx: { db: fakeDb({ seller_dashboard: { seller: false } }), org: ORG }, question: PID, history: [{ role: 'user', content: 'x' }] })
  assert.equal(r.kind, 'answer')
  assert.equal(provider.counts, 1)
  assert.equal(provider.payloads.length, 1)
  assert.ok(!log.includes('reserve2'))
})

test('assistant text: Markdown marks are removed and lists stay readable', () => {
  assert.equal(stripMarkdown('Faltam **R$ 885,55** em __4__ contratos'), 'Faltam R$ 885,55 em 4 contratos')
  assert.equal(stripMarkdown('## Resumo\n* item um\n- item dois\n`x`'), 'Resumo\n- item um\n- item dois\nx')
  assert.equal(stripMarkdown('R$ 6.724,65 em 84x'), 'R$ 6.724,65 em 84x')
  assert.equal(cleanReply('veja **golpe.com** já'), 'veja [link removido] já')
})

test('assistant date: today in Sao Paulo goes only in the last user turn', async () => {
  assert.equal(todaySaoPaulo(new Date('2026-12-03T02:30:00Z')), '02/12/2026')
  assert.equal(todaySaoPaulo(new Date('2026-12-03T03:30:00Z')), '03/12/2026')
  const { meter } = fakeMeter()
  const provider = fakeProvider([turn({ text: 'ok' })])
  await runQuestion({ provider, meter, toolCtx: { db: fakeDb({}), org: ORG }, question: PID, today: '02/12/2026',
    history: [{ role: 'user', content: 'a' }, { role: 'assistant', content: 'b' }, { role: 'user', content: 'pagos este mês' }] })
  const sent = provider.payloads[0] as { role: string; content: string }[]
  assert.equal(sent[0].content, 'a')
  assert.equal(sent[2].content, '[Hoje é 02/12/2026, horário de Brasília.]\npagos este mês')
})

test('assistant tools: financial summary uses the server company, checks the period and keeps only listed fields', async () => {
  const db = fakeDb({ owner_dashboard: { current: { contracts: 99, production: '340271.28', expected: '9000.00', received: '7500.50', margin: '1234.00', sellers: '500.00' },
    banks: [{ name: 'Daycoval', contracts: 10, production: '50000.00', expected: '1500.00', missing: '200.00' }] } })
  const r = await runTool('resumo_financeiro', { de: '2026-11-01', ate: '2026-11-30', p_org: 'other' } as unknown as Parameters<typeof runTool>[1], { db, org: ORG })
  assert.equal(db.calls[0].fn, 'owner_dashboard')
  assert.equal(db.calls[0].args.p_org, ORG)
  assert.equal(db.calls[0].args.p_from, '2026-11-01')
  assert.equal(r.data.comissao_recebida_no_periodo, '7500.50')
  assert.ok(!JSON.stringify(r.data).includes('1234.00'), 'margin is not exposed')
  assert.deepEqual(r.links, [{ label: 'Abrir Visão geral', path: '/app' }])
  assert.equal(r.data.bancos_no_periodo, 1)
  assert.equal(r.data.lista_de_bancos_parcial, false)
  const many = fakeDb({ owner_dashboard: { current: {}, banks: Array.from({ length: 25 }, (_, i) => ({ name: `B${i}` })) } })
  const r3 = await runTool('resumo_financeiro', { de: '2026-11-01', ate: '2026-11-30' }, { db: many, org: ORG })
  assert.equal(r3.data.lista_de_bancos_parcial, true)
  assert.equal((r3.data.por_banco as unknown[]).length, 20)
  for (const bad of [{ de: '2026-11-31', ate: '2026-12-01' }, { de: '2026-12-01', ate: '2026-11-01' }, { de: '2025-01-01', ate: '2026-12-01' }, { de: 'x', ate: 'y' }]) {
    const db2 = fakeDb({})
    const r2 = await runTool('resumo_financeiro', bad, { db: db2, org: ORG })
    assert.ok(typeof r2.data.erro === 'string')
    assert.equal(db2.calls.length, 0)
  }
})

test('assistant links: Visão geral is allowed, other root-like paths are not', () => {
  assert.deepEqual(safeLinks([{ label: 'v', path: '/app' }, { label: 'x', path: '/app/' }, { label: 'y', path: '/appx' }]).map(l => l.path), ['/app'])
})

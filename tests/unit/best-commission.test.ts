import { test } from 'node:test'
import assert from 'node:assert/strict'
import { fromUnits, lineMatches, parseAmount, readBestFilters, sortBest, sumParty, toUnits, versionsInForce, type BestRow, type Line, type Version } from '../../src/lib/commission/bestCommission'

test('melhor comissão: exact decimal sums, no floating point', () => {
  assert.equal(fromUnits(toUnits('0.1') + toUnits('0.2')), '0.3')
  assert.equal(fromUnits(toUnits('13.65000000') + toUnits('2.10')), '15.75')
  assert.equal(fromUnits(toUnits('21') - toUnits('13.65')), '7.35')
  assert.equal(fromUnits(toUnits('-1.5')), '-1.5')
})

test('melhor comissão: à vista apart, % summed in the total, R$ apart', () => {
  const p = sumParty([
    { typeId: 'up', v: { value_kind: 'percentage', value: '13.65' } },
    { typeId: 'bonus', v: { value_kind: 'percentage', value: '1.5' } },
    { typeId: 'ins', v: { value_kind: 'fixed_brl', value: '25.00' } },
    { typeId: 'grat', v: undefined },
  ], 'up')
  assert.equal(fromUnits(p.upfrontPct), '13.65')
  assert.equal(fromUnits(p.totalPct), '15.15')
  assert.equal(fromUnits(p.fixed), '25')
})

test('melhor comissão: vigência in force on the date, highest version wins', () => {
  const v = (id: string, version: number, status: string, from: string | null, until: string | null = null): Version => ({ id, product_table_id: 't', version, status, effective_from: from, effective_until: until })
  const all = [v('v1', 1, 'superseded', '2026-01-01T03:00:00Z', '2026-11-18T03:00:00Z'), v('v2', 2, 'published', '2026-11-18T03:00:00Z'), v('v3', 3, 'draft', null)]
  assert.equal(versionsInForce(all, '2026-11-17').get('t')?.id, 'v1')
  assert.equal(versionsInForce(all, '2026-11-18').get('t')?.id, 'v2')
  assert.equal(versionsInForce(all, '2025-12-31').get('t'), undefined)
})

test('melhor comissão: line filters by type, term range and amount range', () => {
  const l: Line = { id: 'l', product_table_version_id: 'v', contract_type_id: 'novo', term: null, term_min: 1, term_max: 10, amount_min: '500', amount_max: '5000' }
  assert.equal(lineMatches(l, { tipo: '', prazo: '5', valor: '' }), true)
  assert.equal(lineMatches(l, { tipo: '', prazo: '11', valor: '' }), false)
  assert.equal(lineMatches(l, { tipo: 'refin', prazo: '', valor: '' }), false)
  assert.equal(lineMatches(l, { tipo: '', prazo: '', valor: '1500.00' }), true)
  assert.equal(lineMatches(l, { tipo: '', prazo: '', valor: '499.99' }), false)
})

test('melhor comissão: filters are read safely, today by default', () => {
  const f = readBestFilters(k => ({ data: 'x', prazo: '084', valor: 'R$ 1.500,00', formalizacao: 'x', ordem: 'avista' } as Record<string, string>)[k] ?? '', '2026-12-15')
  assert.equal(f.data, '2026-12-15'); assert.equal(f.prazo, '84'); assert.equal(f.valor, '1500.00'); assert.equal(f.formalizacao, ''); assert.equal(f.ordem, 'avista')
  assert.equal(parseAmount('abc'), null)
})

test('melhor comissão: best first by total (or à vista), then fixed R$', () => {
  const row = (name: string, up: string, total: string, fixed = '0'): BestRow => ({ lineId: name, tableId: name, tableName: name, tableCode: null, bank: 'B', agreement: 'A', provider: null, typeId: 't', termMin: 1, termMax: 1, amountMin: null, amountMax: null, base: null, effectiveFrom: null, effectiveUntil: null, formalization: 'digital', group: { upfrontPct: toUnits(up), totalPct: toUnits(total), fixed: toUnits(fixed) }, company: { upfrontPct: toUnits('0'), totalPct: toUnits('0'), fixed: toUnits('0') } })
  const rows = [row('a', '5', '9'), row('b', '7', '7'), row('c', '5', '9', '10')]
  assert.deepEqual(sortBest(rows, 'total').map(r => r.tableName), ['c', 'a', 'b'])
  assert.deepEqual(sortBest(rows, 'avista').map(r => r.tableName), ['b', 'c', 'a'])
})

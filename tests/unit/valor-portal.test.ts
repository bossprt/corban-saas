import test from 'node:test'
import assert from 'node:assert/strict'
import { dayInSaoPaulo, moneyText, valorAde, valorSheet, valorStage, type ValorOperation } from '../../src/lib/imports/valor-portal'
import { CONTRACT_LAYOUTS, layoutsFor, parseContractSheet, tableFitsLayout } from '../../src/lib/imports/contract-layout'

// Banco Valor portal operations as contract lines (owner, 04/12/2026). Fictitious data in the shape of the probe.
const op = (o: Partial<ValorOperation> = {}): ValorOperation => ({
  id: 70001, externalOperationCode: '900101', acceptanceDate: '2026-07-24', markedAsPaidAt: '2026-07-25T02:59:59.999999Z',
  installmentQuantity: 9, requestedValue: 1979.9, disbursementAmount: 1979.9, installmentValueWithIOF: 404.23, refinancedValue: 0,
  operationStatus: { text: 'Pago', code: 'PAGO' },
  product: { name: 'CONSIG. EMPRESTIMO RIO BRANCO I / PREV' }, productVariant: { name: '6-11X' },
  customer: { registrationNumber: '12345', person: { fullName: 'CLIENTE FICTICIO', documentNumber: '00000000191', mobilePhoneNumber: '68999990000',
    email: 'Cliente@Exemplo.Invalid', birthdate: '1990-01-01', mothersFullName: 'MAE FICTICIA', fathersFullName: null } },
  companyLegalName: 'PREFEITURA MUNICIPAL DE RIO BRANCO', ...o,
})
const layout = CONTRACT_LAYOUTS.find(l => l.key === 'valor-portal')!

test('Valor portal: money as exact decimal text, ADE digits only, São Paulo day', () => {
  assert.equal(moneyText(1979.9), '1979.90')
  assert.equal(moneyText(5522.96), '5522.96')
  assert.equal(moneyText(600), '600.00')
  assert.equal(moneyText('835.91'), '835.91')
  assert.equal(moneyText(0), '')
  assert.equal(moneyText(null), '')
  assert.equal(moneyText(-1), '')
  assert.equal(moneyText(1.234), '')
  assert.equal(valorAde('#900101'), '900101')
  assert.equal(valorAde(' 0900101 '), '900101')
  assert.equal(valorAde(null), '')
  assert.equal(dayInSaoPaulo('2026-07-25T02:59:59.999999Z'), '2026-07-24')
  assert.equal(dayInSaoPaulo('2026-07-25T03:00:00Z'), '2026-07-25')
})

test('Valor portal: status to stage', () => {
  assert.equal(valorStage('Pago'), 'Paga')
  assert.equal(valorStage('A pagar'), 'Aprovada')
  assert.equal(valorStage('AVERBAÇÃO'), 'Aprovada')
  assert.equal(valorStage('PENDENTE AVERBAÇÃO'), 'Pendência')
  assert.equal(valorStage('DOCUMENTAÇÃO'), 'Pendência')
  assert.equal(valorStage('AGUARDANDO  AGENTE'), 'Pendência')
  assert.equal(valorStage('REPROVADO'), 'Recusada')
  assert.equal(valorStage('CAD. REP. VALOR BANK'), 'Recusada')
  assert.equal(valorStage('CANCELADO BARRAMENTO'), 'Cancelada')
  assert.equal(valorStage('Cancelada Paga'), 'Cancelada')
  assert.equal(valorStage('Em assinatura'), 'Em análise no banco')
  assert.equal(valorStage('Formalização'), 'Em análise no banco')
  assert.equal(valorStage('Status novo do portal'), 'Em análise no banco')
  assert.equal(valorStage('TESTE'), null)
})

test('Valor portal: operations become Corban template lines; no bank number waits; test status is left out', () => {
  const s = valorSheet([
    op(),
    op({ id: 2, externalOperationCode: null, operationStatus: { text: 'Em assinatura' } }),
    op({ id: 3, externalOperationCode: '900103', operationStatus: { text: 'TESTE' } }),
    op({ id: 4, externalOperationCode: '#900101' }),
    op({ id: 5, externalOperationCode: '900102', operationStatus: { text: 'Em assinatura' }, markedAsPaidAt: null, refinancedValue: 300, customer: { person: { fullName: 'OUTRO', documentNumber: '00000000272' } } }),
  ], 'Valor Financiamento')
  assert.equal(s.waiting, 1)
  assert.equal(s.ignored, 1)
  assert.equal(s.meta.length, 2, 'the repeated ADE is read once')
  assert.equal(s.meta[0].operation, 'CONSIG. EMPRESTIMO RIO BRANCO I / PREV · 6-11X')
  assert.equal(s.meta[0].portalId, '70001')
  assert.equal(s.meta[0].institution, 'Valor Financiamento')
  const parsed = parseContractSheet(s.rows, '2026-12-04', layout)
  assert.deepEqual(parsed.map.issues, [])
  const [paid, open] = parsed.lines
  assert.equal(paid.ade, '900101')
  assert.equal(paid.cpf, '00000000191')
  assert.equal(paid.term, 9)
  assert.equal(paid.requested, '1979.90')
  assert.equal(paid.released, '1979.90')
  assert.equal(paid.installment, '404.23')
  assert.equal(paid.stage, 'paid')
  assert.equal(paid.paidOn, '2026-07-24')
  assert.equal(paid.typeKey, null)
  assert.equal(paid.seller, '', 'the portal does not name the seller')
  assert.equal(paid.email, 'cliente@exemplo.invalid')
  assert.deepEqual(paid.issues, [])
  assert.equal(open.stage, 'submitted')
  assert.equal(open.paidOn, null)
  assert.equal(open.typeKey, 'refinanciamento')
  assert.equal(open.client.registration, null, 'no registration, no agency')
  assert.ok(paid.client.registration, 'the registration goes to the client record')
})

test('Valor portal layout: only with the bank and a portal login; matches only the bank own tables', () => {
  assert.ok(layoutsFor(['Valor Financiamento'], false, [], true).some(l => l.key === 'valor-portal'))
  assert.ok(!layoutsFor(['Valor Financiamento'], false, [], false).some(l => l.key === 'valor-portal'))
  assert.ok(!layoutsFor(['NASP'], true, [], true).some(l => l.key === 'valor-portal'))
  assert.ok(layoutsFor(['NASP'], true, [], true).some(l => l.key === 'bevicred'))
  const banks = new Set(['b-valor', 'b-other'])
  assert.ok(tableFitsLayout(layout, { bank_id: 'b-valor', provider_name: null }, banks, 'b-valor'))
  assert.ok(!tableFitsLayout(layout, { bank_id: 'b-other', provider_name: null }, banks, 'b-valor'))
})

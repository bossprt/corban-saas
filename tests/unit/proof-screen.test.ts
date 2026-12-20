import { test } from 'node:test'
import assert from 'node:assert/strict'
import { autoSettleLine, candidateBills, formatCnpj, matchingLinks, normName, proofActions, readerSilentSince, screenStatus, supplierChoices } from '../../src/lib/finance/proof-screen'

// Every name and value here is invented (public repository).
test('supplier names compare like the database does (private.fin_norm_name)', () => {
  assert.equal(normName('  Padaria  Exemplo Ltda. '), 'PADARIA EXEMPLO LTDA')
  assert.equal(normName('Café & Pão, Exemplo-ME'), 'CAFE PAO EXEMPLO ME')
  // A MEI legal name carries a CPF: it is never part of the comparison.
  assert.equal(normName('JOSE EXEMPLO 123.456.789-09'), 'JOSE EXEMPLO')
  assert.equal(normName('JOSE EXEMPLO ***456789**'), 'JOSE EXEMPLO')
  assert.equal(normName('EXEMPLO 12345678000199'), 'EXEMPLO 12345678000199')
})

const links = [
  { is_active: true, payee_key: 'PADARIA EXEMPLO LTDA', cnpj: null, counterpart_key: 'PADARIA DA ESQUINA' },
  { is_active: false, payee_key: 'PADARIA EXEMPLO LTDA', cnpj: null, counterpart_key: 'PADARIA ANTIGA' },
  { is_active: true, payee_key: 'OUTRO NOME', cnpj: '12345678000199', counterpart_key: 'PAPELARIA' },
]
const bill = (id: string, counterpart: string, amount: string, due_on = '2026-12-05') => ({ id, counterpart, amount, due_on, description: id })

test('candidate bills: same value to the cent, only of the supplier linked to that receiver, earliest first', () => {
  const bills = [
    bill('b2', 'Padaria da Esquina', '350.00', '2026-12-10'),
    bill('b1', 'PADARIA DA ESQUINA', '350', '2026-12-05'),
    bill('x1', 'Padaria da esquina', '350.01'),
    bill('x2', 'Padaria antiga', '350.00'),
    bill('x3', 'Papelaria', '350.00'),
  ]
  const proof = { payee_key: 'PADARIA EXEMPLO LTDA', cnpj: null, amount: '350.00' }
  assert.deepEqual(candidateBills(proof, links, bills).map(b => b.id), ['b1', 'b2'])
})

test('candidate bills: a receiver also matches by CNPJ, and an unknown receiver has none', () => {
  const bills = [bill('p', 'Papelaria', '10.50')]
  assert.deepEqual(candidateBills({ payee_key: 'QUALQUER', cnpj: '12345678000199', amount: '10.50' }, links, bills).map(b => b.id), ['p'])
  assert.deepEqual(candidateBills({ payee_key: 'QUALQUER', cnpj: null, amount: '10.50' }, links, bills), [])
  // Both sides have a CNPJ and they differ: the equal name is not enough (same rule as the database).
  assert.deepEqual(candidateBills({ payee_key: 'OUTRO NOME', cnpj: '99999999000100', amount: '10.50' }, links, bills), [])
})

test('a receipt whose receiver was deactivated or changed matches no link, so the screen can say so', () => {
  const off = links.map(l => ({ ...l, is_active: false }))
  assert.deepEqual(matchingLinks({ payee_key: 'PADARIA EXEMPLO LTDA', cnpj: null }, off), [])
  assert.deepEqual(matchingLinks({ payee_key: 'PADARIA EXEMPLO LTDA', cnpj: null }, links).map(l => l.counterpart_key), ['PADARIA DA ESQUINA'])
  // Two CNPJs that differ: the equal name is not the same receiver.
  assert.deepEqual(matchingLinks({ payee_key: 'OUTRO NOME', cnpj: '99999999000100' }, links), [])
})

test('actions: money that came back can only be dismissed', () => {
  assert.deepEqual(proofActions({ status: 'doubt', reason: 'multiple' }), { canSettle: true, dismissLabel: 'Descartar' })
  assert.deepEqual(proofActions({ status: 'no_entry', reason: null }), { canSettle: true, dismissLabel: 'Descartar' })
  assert.deepEqual(proofActions({ status: 'doubt', reason: 'returned' }), { canSettle: false, dismissLabel: 'Descartar' })
  assert.deepEqual(proofActions({ status: 'doubt', reason: 'returned_after_settle' }), { canSettle: false, dismissLabel: 'Descartar aviso' })
})

test('history: an automatic settlement says how much, to whom and from which e-mail, in São Paulo time', () => {
  const detail = { auto: true, paid: '1200.00', payee: 'PADARIA EXEMPLO LTDA', email_at: '2026-12-03T13:42:00+00:00' }
  assert.equal(autoSettleLine(detail), 'R$ 1.200,00 para PADARIA EXEMPLO LTDA · e-mail de 03/12 10:42')
  assert.equal(autoSettleLine({ ...detail, email_at: 'infinity' }), 'R$ 1.200,00 para PADARIA EXEMPLO LTDA')
  assert.equal(autoSettleLine({ ...detail, email_at: null }), 'R$ 1.200,00 para PADARIA EXEMPLO LTDA')
  assert.equal(autoSettleLine({ paid: '1200.00' }), null)
  assert.equal(autoSettleLine(null), null)
})

test('supplier choices: one per name however it was typed, in alphabetical order', () => {
  assert.deepEqual(supplierChoices(['Papelaria', null, 'PAPELARIA.', '  ', 'Água Exemplo', 'Zeta', 'agua exemplo']), ['Água Exemplo', 'Papelaria', 'Zeta'])
})

test('CNPJ is shown formatted, and a dash when there is none', () => {
  assert.equal(formatCnpj('12345678000199'), '12.345.678/0001-99')
  assert.equal(formatCnpj(null), '—')
})

test('a receipt being asked about stands for what it would otherwise be', () => {
  assert.equal(screenStatus({ status: 'asking', reason: 'unknown_payee' }), 'no_entry')
  assert.equal(screenStatus({ status: 'asking', reason: 'no_entry' }), 'no_entry')
  assert.equal(screenStatus({ status: 'asking', reason: 'amount_mismatch' }), 'doubt')
  assert.equal(screenStatus({ status: 'doubt', reason: 'multiple' }), 'doubt')
  assert.equal(screenStatus({ status: 'no_entry', reason: null }), 'no_entry')
})

test('proof reader: silent for more than 24 hours is shown, with since when', () => {
  const now = new Date('2026-12-12T12:00:00Z')
  assert.equal(readerSilentSince(null, now), null)
  assert.equal(readerSilentSince({ last_used_at: '2026-12-11T23:00:00Z', created_at: '2026-12-01T00:00:00Z' }, now), null) // 13 h: night gap
  assert.equal(readerSilentSince({ last_used_at: '2026-12-11T11:59:00Z', created_at: '2026-12-01T00:00:00Z' }, now), '2026-12-11T11:59:00Z')
  assert.equal(readerSilentSince({ last_used_at: null, created_at: '2026-12-12T08:00:00Z' }, now), null) // key just created
  assert.equal(readerSilentSince({ last_used_at: null, created_at: '2026-12-10T08:00:00Z' }, now), '2026-12-10T08:00:00Z') // never used
})

test('repasse pago ou em conflito nunca oferece uma segunda baixa manual', () => {
  for (const reason of ['paid_payout_candidate', 'payout_conflict', 'possible_payment', 'payment_conflict', 'already_settled', 'duplicate_pix', 'ambiguous_payee', 'existing_payment', 'pix_review', 'pix_salary_hint', 'pix_benefit_paid', 'pix_bonus_case', 'pix_commission', 'pix_thirteenth_case']) {
    assert.equal(proofActions({ status: 'doubt', reason }).canSettle, false)
  }
})

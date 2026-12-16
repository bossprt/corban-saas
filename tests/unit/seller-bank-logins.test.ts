import test from 'node:test'
import assert from 'node:assert/strict'
import { certificateStatus, certificateText, normalizeLogin } from '../../src/lib/sellerBankLogins'

test('bank login compared trimmed, single spaced and in lower case (as the database keeps it)', () => {
  assert.equal(normalizeLogin('  Joao.SILVA  '), 'joao.silva')
  assert.equal(normalizeLogin('123@TESTE'), '123@teste')
  assert.equal(normalizeLogin('a   b'), 'a b')
})

test('certificate validity: expired, due within 30 days, valid or no date', () => {
  const today = '2026-12-15'
  assert.deepEqual(certificateStatus(null, today), { kind: 'none', days: 0 })
  assert.deepEqual(certificateStatus('2026-12-14', today), { kind: 'expired', days: -1 })
  assert.deepEqual(certificateStatus('2026-12-15', today), { kind: 'soon', days: 0 })
  assert.deepEqual(certificateStatus('2027-01-14', today), { kind: 'soon', days: 30 })
  assert.deepEqual(certificateStatus('2027-01-15', today), { kind: 'ok', days: 31 })
  assert.equal(certificateText('2026-12-14', today), 'Vencido')
  assert.equal(certificateText('2026-12-15', today), 'Vence hoje')
  assert.equal(certificateText('2026-12-16', today), 'Vence em 1 dia')
  assert.equal(certificateText('2027-03-01', today), '')
})

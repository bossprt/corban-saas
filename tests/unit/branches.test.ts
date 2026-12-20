import { test } from 'node:test'
import assert from 'node:assert/strict'
import { branchFields } from '../../src/lib/branches'

test('filial normaliza nome e código', () => {
  assert.deepEqual(branchFields('  São  José ', ' f-01 ').fields, { name: 'São José', code: 'F-01' })
})
test('matriz é reservada', () => {
  assert.ok(branchFields(' matriz ', 'F01').error)
  assert.ok(branchFields('Centro', 'Matriz').error)
})
test('filial rejeita entrada inválida', () => {
  for (const code of [null, '', ' A B ', '/', 'x'.repeat(31)]) assert.ok(branchFields('Centro', code).error)
  for (const name of [null, ' ', 'x'.repeat(121)]) assert.ok(branchFields(name, 'F01').error)
})

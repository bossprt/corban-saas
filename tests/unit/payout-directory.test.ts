import { test } from 'node:test'
import assert from 'node:assert/strict'
import { totals, period, matches, type AccountRow } from '../../src/lib/payout/directory'

const base: AccountRow = {account_id:'1', holder_name:'João Lima', unit:'A', holder_kind:'seller', balance:'0.00', available:'0', model:'closing', pending_entries:0, open_payouts:0, credits:'0', debits:'0'}

test('busca sem acento e unidade são cumulativas',()=>{
  assert.ok(matches(base,' joao ','A','',false))
  assert.ok(!matches(base,'joao','B','',false))
  assert.ok(!matches(base,'outra','','',false))
})
test('saldos e pendências são independentes',()=>{
  assert.ok(matches({...base,balance:'-0.01'},'','','negative',true))
  assert.ok(matches({...base,balance:'0.01'},'','','positive',true))
  assert.ok(!matches(base,'','','positive',false))
  assert.ok(!matches(base,'','','',true))
  assert.ok(matches({...base,pending_entries:1},'','','pending',false))
  assert.ok(matches({...base,open_payouts:1},'','','pending',false))
})
test('período padrão, data impossível e ordem invertida',()=>{
  assert.deepEqual(period(undefined,undefined,'2026-12-19'),{from:'2026-12-01',to:'2026-12-19'})
  assert.equal(period('2026-02-30','2026-03-01','2026-03-01'),null)
  assert.equal(period('2026-03-01','2026-02-28','2026-03-01'),null)
})
test('créditos e débitos em centavos exatos, separados por conta',()=>{
  const sums=totals(['0.10','0.20','-0.23','-0.04'].map(amount=>({account_id:'A',amount})).concat({account_id:'B',amount:'9007199254740993.01'}))
  assert.deepEqual(sums.get('A'),{credits:'0.30',debits:'0.27'})
  assert.equal(sums.get('B')?.credits,'9007199254740993.01')
})

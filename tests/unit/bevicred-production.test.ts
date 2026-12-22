import test from 'node:test'
import assert from 'node:assert/strict'
import { amountRange, bevicredSheet, bevicredStage, bevicredTableName, latestByAde, pickBbTable, rateKey, sameBank, withRates, type BevicredRow } from '../../src/lib/imports/bevicred-production'
import { CONTRACT_LAYOUTS, layoutsFor, parseContractSheet, tableFitsLayout } from '../../src/lib/imports/contract-layout'

// Bevicred "produção sintética" as contract lines (owner request 03/11/2026). Fictitious data in the shape of the probe.
const row = (o: Partial<BevicredRow>): BevicredRow => ({
  financeira: 'C6 BANK', numeroAde: '900000101', cpfCliente: '000.000.001-91', nomeCliente: 'CLIENTE FICTICIO', tabela: null,
  status: 'Pago', dataPagtoCliente: '2026-10-20', dataStatus: '2026-10-20', prazo: '108', valoremprestimo: '4200.00',
  valorLiquido: '4100.50', vlrParcela: '98.10', nomeFormaContrato: 'NOVO', descricaoOperacao: 'INSS ML DWEB Tkt ate 6k Inval-DWeb-ML',
  codigoParceiro: 'SP18-000001', nomeParceiro: 'PARCEIRO FICTICIO', dataNascimento: '1960-05-01', nomeMae: 'MAE FICTICIA',
  nomePai: null, rg: '123456', celular: null, fone: null, beneficio: '1234567890', nomeConvenio: 'INSS', ...o,
})
const layout = CONTRACT_LAYOUTS.find(l => l.key === 'bevicred')!

test('Bevicred: status to stage, table name without the term, bank names', () => {
  assert.equal(bevicredStage('Pago'), 'Paga')
  assert.equal(bevicredStage('CANCELADO'), 'Cancelada')
  assert.equal(bevicredStage('PENDENTE'), 'Pendência')
  assert.equal(bevicredStage('ANDAMENTO'), 'Em análise no banco')
  assert.equal(bevicredStage(''), 'Em análise no banco')
  assert.equal(bevicredTableName('C6 BANK NOVO INSS ML TKT ATE 6K WEB 108X'), 'C6 BANK NOVO INSS ML TKT ATE 6K WEB')
  assert.equal(bevicredTableName('DAYCOVAL GOV ACRE NOVO TAB 5 DIG 60X'), 'DAYCOVAL GOV ACRE NOVO TAB 5 DIG')
  assert.equal(bevicredTableName('BB MAIS INSS REFIN LIQ TAB 85 A 108X'), 'BB MAIS INSS REFIN LIQ TAB')
  assert.equal(bevicredTableName('BB MAIS INSS - NOVO TAB VALOR CONTRATO 100.00 A 19999.99 61 A 84X'), 'BB MAIS INSS - NOVO TAB VALOR CONTRATO 100.00 A 19999.99')
  assert.ok(sameBank('C6 BANK', 'C6 Bank'))
  assert.ok(sameBank('DAYCOVAL', 'Daycoval'))
  assert.ok(!sameBank('BB MAIS', 'BRB'))
  assert.ok(!sameBank('', 'Daycoval'))
})

test('Bevicred: the same ADE on several days keeps the latest status', () => {
  const rows = latestByAde([
    { credential: 'Sub', row: row({ status: 'ANDAMENTO', dataStatus: '2026-10-10' }) },
    { credential: 'Sub', row: row({ status: 'Pago', dataStatus: '2026-10-20' }) },
    { credential: 'Sub', row: row({ numeroAde: '900000102', dataStatus: '2026-10-01' }) },
  ])
  assert.equal(rows.length, 2)
  assert.equal(rows.find(r => r.row.numeroAde === '900000101')?.row.status, 'Pago')
})

test('Bevicred: lines read by the contract import, with client data and the meta to remember choices', () => {
  const sheet = bevicredSheet([
    { credential: 'Sub', row: row({ tabela: 'C6 BANK NOVO INSS ML INVALIDEZ TKT ATE 6K WEB 108X' }) },
    { credential: 'Mais Valor', row: row({ numeroAde: '900000103', status: 'Pago', dataPagtoCliente: null, dataStatus: '2026-10-22', prazo: '0', valoremprestimo: null, valorLiquido: '0.00' }) },
  ])
  const parsed = parseContractSheet(sheet.rows, '2026-11-03', layout)
  assert.deepEqual(parsed.map.issues, [])
  const [a, b] = parsed.lines
  assert.deepEqual([a.cpf, a.ade, a.term, a.requested, a.released, a.installment, a.typeKey, a.stage, a.paidOn, a.table, a.issues],
    ['00000000191', '900000101', 108, '4200.00', '4100.50', '98.10', 'novo', 'paid', '2026-10-20', 'C6 BANK NOVO INSS ML INVALIDEZ TKT ATE 6K WEB', []])
  assert.equal(a.client.profile.mother_name, 'MAE FICTICIA')
  assert.equal(a.client.profile.birth_date, '1960-05-01')
  assert.deepEqual(a.client.registration, { number: '1234567890', agency: 'INSS' })
  // Paid without "dataPagtoCliente": the status date; term 0 and no amount are line errors (the line is left out).
  assert.equal(b.paidOn, '2026-10-22')
  assert.ok(b.issues.includes('term_invalid') && b.issues.includes('amount_required'))
  assert.deepEqual(sheet.meta.map(m => [m.credential, m.institution, m.operationKey, m.partnerCode]), [
    ['Sub', 'C6 BANK', 'inss ml dweb tkt ate 6k inval-dweb-ml', 'SP18-000001'],
    ['Mais Valor', 'C6 BANK', 'inss ml dweb tkt ate 6k inval-dweb-ml', 'SP18-000001'],
  ])
})

test('import layouts: only the banks the company has, Bevicred only with a credential', () => {
  const keys = (banks: string[], bevicred: boolean) => layoutsFor(banks, bevicred).map(l => l.key)
  assert.deepEqual(keys(['C6 Bank', 'Daycoval'], true), ['bevicred'])
  assert.deepEqual(keys(['C6 Bank'], false), [])
  assert.deepEqual(keys(['NASP', 'Hope', 'Valor Financiamento'], false), ['nasp', 'hope', 'valor'])
  assert.deepEqual(layoutsFor(['Daycoval'], true, ['Bevicred', 'Efetivamais']).map(l => l.key), ['efetivamais', 'bevicred'])
  assert.deepEqual(layoutsFor(['Daycoval'], false, ['Efetiva Kessy']).map(l => l.key), ['efetivamais'])
  assert.deepEqual(layoutsFor(['Daycoval'], false, ['Efetiva Kessy', 'Efetiva Norte']).map(l => l.key), [])
  assert.deepEqual(layoutsFor(['Daycoval'], false, ['Efetivo Promotora']).map(l => l.key), [])
})

test('Bevicred search offers only the Bevicred tables of the line banks (owner, 03/12/2026)', () => {
  const banks = new Set(['daycoval', 'c6'])
  const bev = CONTRACT_LAYOUTS.find(l => l.key === 'bevicred')!
  const efm = CONTRACT_LAYOUTS.find(l => l.key === 'efetivamais')!
  const nasp = CONTRACT_LAYOUTS.find(l => l.key === 'nasp')!
  // Same bank, same bank code under two promoters: only the Bevicred one for a Bevicred contract.
  assert.equal(tableFitsLayout(bev, { bank_id: 'daycoval', provider_name: 'Bevicred' }, banks, 'daycoval'), true)
  assert.equal(tableFitsLayout(bev, { bank_id: 'daycoval', provider_name: ' BEVICRED ' }, banks, 'daycoval'), true)
  assert.equal(tableFitsLayout(bev, { bank_id: 'daycoval', provider_name: 'Efetivamais' }, banks, 'daycoval'), false)
  assert.equal(tableFitsLayout(bev, { bank_id: 'daycoval', provider_name: null }, banks, 'daycoval'), false)
  assert.equal(tableFitsLayout(bev, { bank_id: 'outro', provider_name: 'Bevicred' }, banks, 'daycoval'), false)
  // The promoter layout keeps its own promoter; a bank layout keeps its bank whatever the promoter.
  assert.equal(tableFitsLayout(efm, { bank_id: 'daycoval', provider_name: 'Efetivamais' }, banks, 'daycoval'), true)
  assert.equal(tableFitsLayout(efm, { bank_id: 'daycoval', provider_name: 'Bevicred' }, banks, 'daycoval'), false)
  assert.equal(tableFitsLayout(nasp, { bank_id: 'nasp', provider_name: null }, banks, 'nasp'), true)
  assert.equal(tableFitsLayout(nasp, { bank_id: 'daycoval', provider_name: 'Bevicred' }, banks, 'nasp'), false)
})

test('Banco do Brasil: Bevicred "BB+" is the bank registered as Banco do Brasil', () => {
  assert.ok(sameBank('BB+', 'Banco do Brasil'))
  assert.ok(sameBank('BB', 'BANCO DO BRASIL S.A.'))
  assert.ok(sameBank('BB MAIS', 'Banco do Brasil')) // as the API sends it (print of 16/12/2026)
  assert.ok(!sameBank('BB+', 'BRB'))
  assert.ok(!sameBank('BMG', 'Banco do Brasil'))
})

test('Banco do Brasil (Bevicred): each API table name finds its one imported table', async () => {
  const { matchTable } = await import('../../src/lib/imports/contract-layout')
  // The names the Bevicred table import gives the 4 BB MAIS INSS tables (file of 16/12/2026).
  const tables = ['BB MAIS INSS - NOVO TAB', 'BB MAIS INSS - NOVO TAB VALOR CONTRATO 100.00 A 19999.99',
    'BB MAIS INSS - NOVO TAB VALOR CONTRATO ACIMA DE 20000.00', 'BB MAIS INSS REFIN LIQ TAB'].map(name => ({ name }))
  const cases: [string, string][] = [
    ['BB MAIS INSS REFIN LIQ TAB 85 A 108X', 'BB MAIS INSS REFIN LIQ TAB'],
    ['BB MAIS INSS - NOVO TAB 48 A 60X', 'BB MAIS INSS - NOVO TAB'],
    ['BB MAIS INSS - NOVO TAB VALOR CONTRATO 100.00 A 19999.99 61 A 84X', 'BB MAIS INSS - NOVO TAB VALOR CONTRATO 100.00 A 19999.99'],
    ['BB MAIS INSS - NOVO TAB VALOR CONTRATO ACIMA DE 20000.00 85 A 108X', 'BB MAIS INSS - NOVO TAB VALOR CONTRATO ACIMA DE 20000.00'],
  ]
  for (const [api, want] of cases) {
    const hit = matchTable(bevicredTableName(api), tables)
    assert.equal(typeof hit === 'object' ? hit.name : hit, want, api)
  }
})

// Banco do Brasil: tables of the owner's file (16/12/2026); a rate range is saved without a rate.
const TAB = { name: 'BB MAIS INSS - NOVO TAB', rates: [null] }
const LOW = { name: 'BB MAIS INSS - NOVO TAB VALOR CONTRATO 100.00 A 19999.99', rates: [1.85] }
const HIGH = { name: 'BB MAIS INSS - NOVO TAB VALOR CONTRATO ACIMA DE 20000.00', rates: [null] }
const REFIN = { name: 'BB MAIS INSS REFIN LIQ TAB', rates: ['1.750000'] }
const NOVO = [TAB, LOW, HIGH]

test('BB: the table name carries the amounts it is for', () => {
  assert.deepEqual(amountRange(LOW.name), { min: BigInt(10000), max: BigInt(1999999) })
  assert.deepEqual(amountRange(HIGH.name), { min: BigInt(2000000), max: null })
  assert.equal(amountRange(TAB.name), null)
})

test('BB: rates compare as text and zero is not informed', () => {
  assert.equal(rateKey('1.850000'), rateKey(1.85))
  assert.equal(rateKey('0.000000'), null)
  assert.equal(rateKey('10.00'), '10')
})

test('BB: amount and rate choose alone only when one table is certain', () => {
  assert.equal(pickBbTable(NOVO, '7000.00', '1.85').sure, LOW)
  // 20,000 or more: the two remaining tables have no saved rate, so the person chooses between them.
  const high = pickBbTable(NOVO, '21500.00', '1.85')
  assert.equal(high.sure, undefined)
  assert.deepEqual(high.fits, [TAB, HIGH])
  // Limits of the ranges.
  assert.deepEqual(pickBbTable(NOVO, '19999.99', undefined).fits, [TAB, LOW])
  assert.deepEqual(pickBbTable(NOVO, '20000.00', undefined).fits, [TAB, HIGH])
  // Without the rate, or with one no table has written, nothing is guessed.
  assert.equal(pickBbTable(NOVO, '7000.00', undefined).sure, undefined)
  assert.equal(pickBbTable(NOVO, '7000.00', '1.80').sure, undefined)
})

test('BB: the table Bevicred names is only taken when amount and rate agree', () => {
  assert.equal(pickBbTable(NOVO, '21500.00', '1.80', HIGH).sure, HIGH)
  assert.equal(pickBbTable(NOVO, '1350.00', '1.85', TAB).sure, undefined)
  assert.equal(pickBbTable(NOVO, '21600.00', '1.85', TAB).sure, undefined)
  assert.equal(pickBbTable(NOVO, '7000.00', '1.85', HIGH).sure, undefined)
})

test('BB: a rate the only table does not have asks and warns', () => {
  assert.equal(pickBbTable([REFIN], '9000.00', '1.75').sure, REFIN)
  const other = pickBbTable([REFIN], '9000.00', '1.85')
  assert.equal(other.sure, undefined)
  assert.match(other.warning ?? '', /1,85%/)
})

test('BB: the rate comes by proposal number, only for Banco do Brasil', () => {
  const report = [{ numeroProposta: '900000301', taxaMensalJuros: '1.85' }, { numeroProposta: '900000302', taxaMensalJuros: '1.75' }]
  const got = withRates([{ row: row({ financeira: 'BB MAIS', numeroAde: '900000301' }) }, { row: row({ numeroAde: '900000302' }) }, { row: row({ financeira: 'BB MAIS', numeroAde: '900000303' }) }], report)
  assert.deepEqual(got.map(g => g.row.taxaMensal), ['1.85', undefined, undefined])
  assert.equal(bevicredSheet([{ credential: 'A', row: got[0].row }]).meta[0].rate, '1.85')
})

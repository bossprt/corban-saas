import { normalize } from './contract-layout'

// Bevicred "produção sintética" (webservice, assunto PRODUCAOSINTETICO) as contract lines (owner request 03/11/2026).
// One call per import day returns every bank's contracts in the same shape; the same contract (ADE) comes again on the
// days its status changes, so the latest status wins. The fields come from the probe of 03/11 (dates yyyy-mm-dd, money
// with a decimal point, CPF with dots). "tabela" is the bank's table name plus the term ("... WEB 108X"), the same name
// the company's Bevicred tables carry; it is empty on many lines, and "descricaoOperacao" (product + Bevicred table)
// is always there, so it is the key the owner's table choice is remembered by. Address and bank account come without
// CEP or bank code and the marital status as a number, so they are left out; the client record gets what is complete.

export type BevicredRow = {
  financeira?: string | null; numeroAde?: string | null; cpfCliente?: string | null; nomeCliente?: string | null
  tabela?: string | null; status?: string | null; dataPagtoCliente?: string | null; dataStatus?: string | null
  prazo?: string | null; valoremprestimo?: string | null; valorLiquido?: string | null; vlrParcela?: string | null
  nomeFormaContrato?: string | null; descricaoOperacao?: string | null; codigoParceiro?: string | null; nomeParceiro?: string | null
  dataNascimento?: string | null; nomeMae?: string | null; nomePai?: string | null; rg?: string | null
  celular?: string | null; fone?: string | null; beneficio?: string | null; nomeConvenio?: string | null
  // Monthly rate, only for Banco do Brasil: it comes from the bank's own report (see withRates).
  taxaMensal?: string | null
}

// What the line carries besides the contract: shown on screen and used to remember the owner's choices.
export type BevicredMeta = {
  credential: string; institution: string; operation: string; operationKey: string; tableName: string
  partnerCode: string; partnerName: string; status: string; rate?: string
}

const text = (v: unknown) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim() : '')

// Bevicred status -> the stage name the contract import understands (owner, 03/11/2026).
export function bevicredStage(status: string): string {
  const s = normalize(status)
  if (s === 'pago') return 'Paga'
  if (s === 'cancelado') return 'Cancelada'
  if (s === 'pendente') return 'Pendência'
  return 'Em análise no banco'
}

// "C6 BANK NOVO INSS ML TKT ATE 6K WEB 108X" is the table "C6 BANK NOVO INSS ML TKT ATE 6K WEB".
// Banco do Brasil names carry the whole term range ("BB MAIS INSS REFIN LIQ TAB 85 A 108X"): it is cut the same way the
// Bevicred table import cuts it (bevicred-table.ts), or the contract never finds its table (owner, 16/12/2026).
export const bevicredTableName = (s: string) => text(s).replace(/\s+(\d{1,3}\s+A\s+)?\d{1,3}\s*X$/i, '').trim()

// "C6 BANK" and "C6 Bank", "BANCO DAYCOVAL" and "Daycoval": the same bank.
// Bevicred calls Banco do Brasil "BB MAIS" ("BB+" in the owner's words, 16/12/2026): the bank's short names are the same bank.
const BANK_ALIASES: Record<string, string> = { bb: 'do brasil', 'bb mais': 'do brasil', brasil: 'do brasil' }
const bankCore = (s: string) => {
  const core = normalize(s).replace(/\b(banco|bank|s\.?a\.?)\b/g, ' ').replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim()
  return BANK_ALIASES[core] ?? core
}
export const sameBank = (bevicred: string, corban: string) => !!bankCore(bevicred) && bankCore(bevicred) === bankCore(corban)

// The same ADE on several days: the latest status date wins (ties keep the later row).
export function latestByAde<T extends { row: BevicredRow }>(rows: T[]): T[] {
  const best = new Map<string, T>()
  const loose: T[] = []
  for (const r of rows) {
    const ade = text(r.row.numeroAde)
    if (!ade) { loose.push(r); continue }
    const prev = best.get(ade)
    if (!prev || text(r.row.dataStatus) >= text(prev.row.dataStatus)) best.set(ade, r)
  }
  return [...best.values(), ...loose]
}

// Banco do Brasil (owner, 22/12/2026): the same operation has several tables, and what separates them is the contract
// amount (written in the table's name) and the monthly rate. The rate is not in the synthetic report: it comes from
// PRODUCAOBANCO / BBMAIS, by proposal number. The commission follows the rate (1.75% and 1.85% of the same table were
// paid differently), so a table is only taken alone when amount and rate leave no doubt.
export const isBancoDoBrasil = (institution: string) => sameBank(institution, 'Banco do Brasil')

export function withRates<T extends { row: BevicredRow }>(rows: T[], report: Record<string, unknown>[]): T[] {
  const rateOf = new Map<string, string>()
  for (const r of report) { const ade = text(r.numeroProposta), rate = rateKey(r.taxaMensalJuros); if (ade && rate) rateOf.set(ade, rate) }
  return rows.map(r => {
    const rate = isBancoDoBrasil(text(r.row.financeira)) ? rateOf.get(text(r.row.numeroAde)) : undefined
    return rate ? { ...r, row: { ...r.row, taxaMensal: rate } } : r
  })
}

// "1.85", "1.850000" and 1.85 are the same rate, compared as text. Zero means not informed.
export function rateKey(v: unknown): string | null {
  const m = /^(\d+)(?:[.,](\d+))?$/.exec(String(v ?? '').trim())
  if (!m) return null
  const whole = m[1].replace(/^0+(?=\d)/, ''), dec = (m[2] ?? '').replace(/0+$/, '')
  return whole === '0' && !dec ? null : dec ? `${whole}.${dec}` : whole
}

const toCents = (v: string) => {
  const m = /^(\d+)(?:\.(\d{1,2})\d*)?$/.exec(v.trim())
  return m ? BigInt(m[1]) * BigInt(100) + BigInt((m[2] ?? '').padEnd(2, '0')) : null
}
// "... VALOR CONTRATO 100.00 A 19999.99" and "... VALOR CONTRATO ACIMA DE 20000.00": the amounts the table is for.
export function amountRange(tableName: string): { min: bigint; max: bigint | null } | null {
  const between = /VALOR CONTRATO (\d+(?:\.\d{1,2})?) A (\d+(?:\.\d{1,2})?)(?!\S)/i.exec(tableName)
  const above = /VALOR CONTRATO ACIMA DE (\d+(?:\.\d{1,2})?)(?!\S)/i.exec(tableName)
  if (between) return { min: toCents(between[1])!, max: toCents(between[2])! }
  return above ? { min: toCents(above[1])!, max: null } : null
}

// `rates`: the rates of the table's lines for the contract's type and term (null: the line has none, as when the bank's
// file brings a range). `fits` are the tables the amount allows; `sure` is set only when one table is certain.
export type BbTable = { name: string; rates: (string | number | null)[] }
export function pickBbTable<T extends BbTable>(tables: T[], amount: string | null, rate: string | undefined, named?: T): { fits: T[]; sure?: T; warning?: string } {
  const cents = amount ? toCents(amount) : null
  const fits = tables.filter(t => { const r = amountRange(t.name); return !r || cents === null || (cents >= r.min && (r.max === null || cents <= r.max)) })
  const want = rateKey(rate)
  const known = (t: T) => t.rates.map(rateKey).filter((x): x is string => !!x)
  const open = (t: T) => !t.rates.length || t.rates.some(x => !rateKey(x))
  const exact = want ? fits.filter(t => known(t).includes(want)) : []
  const possible = want ? fits.filter(t => exact.includes(t) || open(t)) : fits
  if (want && !possible.length && fits.length) return { fits, warning: `A taxa do contrato (${want.replace('.', ',')}%) não é a da tabela: confira a comissão` }
  // The rate written on one table's line decides, unless Bevicred names another table.
  if (exact.length === 1 && (!named || named === exact[0])) return { fits, sure: exact[0] }
  // Bevicred's own table name decides when no other table is possible, or when the name carries the amount.
  if (named && possible.includes(named) && !exact.length && (possible.length === 1 || amountRange(named.name))) return { fits, sure: named }
  // A single table for the contract, without a rate to compare.
  if (tables.length === 1 && possible.length === 1) return { fits, sure: possible[0] }
  return { fits }
}

const HEADER = ['CPF', 'Nome', 'Tabela', 'Prazo', 'Valor solicitado', 'Valor liberado', 'Valor da parcela', 'Nº contrato/ADE', 'Tipo',
  'Etapa', 'Pago ao cliente em', 'Data de nascimento', 'Nome da mãe', 'Nome do pai', 'RG', 'Celular', 'Matrícula', 'Órgão']

// The rows as a sheet the contract import reads (Corban template headers), and the meta of each line in the same order.
export function bevicredSheet(rows: { credential: string; row: BevicredRow }[]): { rows: string[][]; meta: BevicredMeta[] } {
  const sheet: string[][] = [HEADER]
  const meta: BevicredMeta[] = []
  for (const { credential, row: r } of latestByAde(rows)) {
    const status = text(r.status)
    const stage = bevicredStage(status)
    // A paid line without "dataPagtoCliente" uses the date its status changed to paid.
    const paidOn = stage === 'Paga' ? text(r.dataPagtoCliente) || text(r.dataStatus) : text(r.dataPagtoCliente)
    // A blank or "0" amount is not informed (the synthetic report sends null for some banks).
    const money = (v: unknown) => { const t = text(v); return /^0+(\.0+)?$/.test(t) ? '' : t }
    const benefit = text(r.beneficio)
    sheet.push([
      text(r.cpfCliente), text(r.nomeCliente), bevicredTableName(text(r.tabela)), text(r.prazo), money(r.valoremprestimo),
      money(r.valorLiquido), money(r.vlrParcela), text(r.numeroAde), text(r.nomeFormaContrato), stage, paidOn,
      text(r.dataNascimento), text(r.nomeMae), text(r.nomePai), text(r.rg), text(r.celular) || text(r.fone),
      benefit, benefit ? text(r.nomeConvenio) : '',
    ])
    const operation = text(r.descricaoOperacao)
    meta.push({
      credential, institution: text(r.financeira), operation, operationKey: normalize(operation), tableName: bevicredTableName(text(r.tabela)),
      partnerCode: text(r.codigoParceiro), partnerName: text(r.nomeParceiro), status: status || 'sem status',
      ...(rateKey(r.taxaMensal) ? { rate: rateKey(r.taxaMensal)! } : {}),
    })
  }
  return { rows: sheet, meta }
}

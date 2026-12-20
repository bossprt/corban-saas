import { add, fromDecimalString, toDecimalString } from '../commission/money'

export type Summary = { account_id: string; holder_name: string; holder_kind: string; model: string; balance: string; available: string; pending_entries: number; open_payouts: number }
export type AccountRow = Summary & { unit: string; credits: string | null; debits: string | null }
export type Movement = { account_id: string; amount: string }
export const normalize = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim()

export function period(start: string | undefined, end: string | undefined, today: string) {
  const valid = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s) && Number.isFinite(Date.parse(s)) && new Date(s).toISOString().slice(0,10) === s
  const from = start || today.slice(0,8)+'01'
  const to = end || today
  return valid(from) && valid(to) && from <= to ? { from, to } : null
}

export function totals(rows: Movement[]) {
  const result = new Map<string, { credits: string; debits: string }>()
  for (const row of rows) {
    const values = result.get(row.account_id) ?? { credits: '0', debits: '0' }
    const amount = String(row.amount)
    const side = amount.startsWith('-') ? 'debits' : 'credits'
    values[side] = toDecimalString(add(fromDecimalString(values[side]), fromDecimalString(amount.replace(/^-/, ''))))
    result.set(row.account_id, values)
  }
  return result
}

export function matches(row: AccountRow, text: string, unit: string, mode: string, hideZero: boolean) {
  if (unit && unit !== row.unit || !normalize(row.holder_name).includes(normalize(text))) return false
  const value = fromDecimalString(String(row.balance)).n
  if (hideZero && value === BigInt(0)) return false
  if (mode === 'positive') return value > BigInt(0)
  if (mode === 'negative') return value < BigInt(0)
  if (mode === 'pending') return row.pending_entries > 0 || row.open_payouts > 0
  return true
}

// Pix receipts (baixa automática): what the screens decide on their own. No I/O. The database stays the authority:
// public.fin_approve_proof refuses anything that is not an equal-value manual bill of the same company.
import { brl, toCents } from './labels'

// Same comparison as private.fin_norm_name: no CPF, no accents, upper case, anything else is one space.
const CPF = /(?<![0-9*])[0-9*]{3}\.?[0-9]{3}\.?[0-9]{3}-?[0-9*]{2}(?![0-9*])/g
export const normName = (s: string) =>
  s.replace(CPF, ' ').normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase().replace(/[^A-Z0-9]+/g, ' ').trim()

export type PayeeLink = { is_active: boolean; payee_key: string; cnpj: string | null; counterpart_key: string }

// The active links of that receiver, matched like the database does: equal CNPJ, or equal name when one side has none.
// None means it was deactivated or changed after the receipt arrived.
export function matchingLinks<L extends PayeeLink>(proof: { payee_key: string; cnpj: string | null }, links: L[]): L[] {
  return links.filter(l => l.is_active && ((!!l.cnpj && l.cnpj === proof.cnpj) || (l.payee_key === proof.payee_key && (!l.cnpj || !proof.cnpj))))
}

// The open bills a person may settle with this receipt: the same value, of the supplier linked to that receiver.
export function candidateBills<T extends { counterpart: string | null; amount: string; due_on: string }>(
  proof: { payee_key: string; cnpj: string | null; amount: string }, links: PayeeLink[], openBills: T[],
): T[] {
  const suppliers = new Set(matchingLinks(proof, links).map(l => l.counterpart_key))
  const cents = toCents(String(proof.amount))
  return openBills
    .filter(b => toCents(String(b.amount)) === cents && suppliers.has(normName(b.counterpart ?? '')))
    .sort((a, b) => a.due_on.localeCompare(b.due_on))
}

// A receipt being asked about on Telegram stands, on the screen, for what it would otherwise be.
export const screenStatus = (p: { status: string; reason: string | null }) =>
  p.status !== 'asking' ? p.status : p.reason === 'amount_mismatch' ? 'doubt' : 'no_entry'

export function proofActions(p: { status: string; reason: string | null }) {
  const cameBack = p.reason === 'returned' || p.reason === 'returned_after_settle'
  return { canSettle: !cameBack && !p.reason?.startsWith('pix_') && !['paid_payout_candidate', 'payout_conflict', 'possible_payment', 'payment_conflict', 'already_settled', 'duplicate_pix', 'ambiguous_payee', 'existing_payment'].includes(p.reason ?? ''), dismissLabel: p.reason === 'returned_after_settle' ? 'Descartar aviso' : 'Descartar' }
}

const whenSP = new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })
export function emailWhen(value: unknown): string | null {
  const at = typeof value === 'string' ? new Date(value) : null
  return at && !Number.isNaN(at.getTime()) ? whenSP.format(at).replace(', ', ' ') : null
}

// The history line of a bill settled by a receipt; null for any other settlement.
export function autoSettleLine(detail: Record<string, unknown> | null | undefined): string | null {
  if (!detail || detail.auto !== true) return null
  const when = emailWhen(detail.email_at)
  return `${brl(String(detail.paid ?? ''))} para ${String(detail.payee ?? '')}${when ? ` · e-mail de ${when}` : ''}`
}

// The company has no supplier registry: the choices are the names already typed on payables, once each.
export function supplierChoices(counterparts: (string | null)[]): string[] {
  const seen = new Map<string, string>()
  for (const name of counterparts) {
    const key = normName(name ?? '')
    if (key.length >= 2 && !seen.has(key)) seen.set(key, name!.trim())
  }
  return [...seen.values()].sort((a, b) => a.localeCompare(b, 'pt-BR'))
}

export const formatCnpj = (c: string | null) =>
  c && c.length === 14 ? `${c.slice(0, 2)}.${c.slice(2, 5)}.${c.slice(5, 8)}/${c.slice(8, 12)}-${c.slice(12)}` : '—'

// The Gmail reader (Apps Script) calls the API at 9, 14 and 20 h every day, and each call marks its key as used. A key
// silent for more than 24 hours means at least two runs did not reach Corban (script off, authorization revoked,
// triggers deleted), which the reader itself cannot report. Returns since when it is silent, or null.
export const READER_SILENT_HOURS = 24
export function readerSilentSince(key: { last_used_at: string | null; created_at: string } | null | undefined, now = new Date()): string | null {
  if (!key) return null
  const at = key.last_used_at ?? key.created_at
  return now.getTime() - new Date(at).getTime() > READER_SILENT_HOURS * 3_600_000 ? at : null
}

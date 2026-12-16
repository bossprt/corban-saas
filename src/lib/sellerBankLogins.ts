// Usuários nos bancos (15/12/2026): helpers shared by the screen, the Excel and the contract import.

// The login as the database keeps it for comparing (seller_bank_logins.login_normalized): trimmed, single spaces,
// lower case.
export const normalizeLogin = (v: string) => v.trim().replace(/\s+/g, ' ').toLowerCase()

const dayMs = 86_400_000
const toDay = (iso: string) => Date.UTC(Number(iso.slice(0, 4)), Number(iso.slice(5, 7)) - 1, Number(iso.slice(8, 10)))

// The certificate's validity on a day: expired, due within 30 days (with the days left), valid, or no date.
export function certificateStatus(until: string | null, today: string): { kind: 'none' | 'ok' | 'soon' | 'expired'; days: number } {
  if (!until) return { kind: 'none', days: 0 }
  const days = Math.round((toDay(until) - toDay(today)) / dayMs)
  return { kind: days < 0 ? 'expired' : days <= 30 ? 'soon' : 'ok', days }
}

export function certificateText(until: string | null, today: string): string {
  const s = certificateStatus(until, today)
  if (s.kind === 'expired') return 'Vencido'
  if (s.kind === 'soon') return s.days === 0 ? 'Vence hoje' : `Vence em ${s.days} dia${s.days === 1 ? '' : 's'}`
  return ''
}

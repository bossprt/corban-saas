// Words for the Valor 3-hour search on the screens (Configuração > Banco Valor and the Esteira).

export type RunSummary = {
  status: string; origin: string; started_at: string; finished_at: string | null
  created_count: number; moved_count: number; waiting_count: number; failed_count: number; message: string | null
}

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`

// "hoje, 15:00", "ontem, 21:00" or "03/12, 09:00", in São Paulo time.
export function whenText(iso: string, now = new Date()): string {
  const day = (d: Date) => d.toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' })
  const time = new Date(iso).toLocaleTimeString('pt-BR', { timeZone: 'America/Sao_Paulo', hour: '2-digit', minute: '2-digit' })
  const d = day(new Date(iso))
  if (d === day(now)) return `hoje, ${time}`
  if (d === day(new Date(now.getTime() - 86_400_000))) return `ontem, ${time}`
  return `${d.slice(0, 5)}, ${time}`
}

export function runCountsText(r: RunSummary): string {
  const parts = [
    plural(r.created_count, 'contrato novo', 'contratos novos'),
    plural(r.moved_count, 'mudou de etapa', 'mudaram de etapa'),
  ]
  if (r.waiting_count) parts.push(`${r.waiting_count} esperando você`)
  if (r.failed_count) parts.push(plural(r.failed_count, 'não gravou', 'não gravaram'))
  return parts.join(' · ')
}

// The job runs at 00, 03, ..., 21 h UTC, which is the same hours in São Paulo (UTC-3).
export function nextRunText(now = new Date()): string {
  const h = (now.getUTCHours() + 21) % 24
  const next = (Math.floor(h / 3) + 1) * 3 % 24
  return `${String(next).padStart(2, '0')}:00`
}

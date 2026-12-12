// Words for the Valor 3-hour search on the screens (Configuração > Banco Valor and the Esteira).

export type RunSummary = {
  status: string; origin: string; started_at: string; finished_at: string | null
  created_count: number; moved_count: number; existed_count: number; waiting_count: number; failed_count: number; message: string | null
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
  // Contracts the portal had that were already in Corban at the same stage (nothing to do).
  if (r.existed_count) parts.push(plural(r.existed_count, 'já estava no Corban', 'já estavam no Corban'))
  if (r.waiting_count) parts.push(`${r.waiting_count} esperando você`)
  if (r.failed_count) parts.push(plural(r.failed_count, 'não gravou', 'não gravaram'))
  return parts.join(' · ')
}

// What the run record keeps (owner, 12/12/2026): the outcome plus what the portal said besides the lines (a partial
// error, operations still without the bank number), so Configuração > Banco Valor shows it instead of only "Concluída.".
export function runMessage(out: { error?: string; quiet?: boolean; stopped?: boolean; notices?: string[] }, failed: boolean): string {
  const head = failed ? (out.error ?? 'Falhou.') : out.quiet ? 'Nada novo no portal.' : out.stopped ? 'Parou no meio (outra busca assumiu).' : 'Concluída.'
  return [head, ...(out.notices ?? [])].join(' ').slice(0, 300)
}

// The job runs every 3 hours: a last run older than 6 hours means at least two runs did not happen (the job stopped, its
// secret is wrong, or the search broke before it started), which leaves no run record of its own.
export const STALE_HOURS = 6
export function isStale(r: Pick<RunSummary, 'started_at'>, now = new Date()): boolean {
  return now.getTime() - new Date(r.started_at).getTime() > STALE_HOURS * 3_600_000
}

// The short line on the Esteira: when it ran, only the counts that are not zero, and the next run. A run that did not
// finish says "falhou" (never zeros that hide an error); the reason stays in Configuração > Banco Valor. A search that
// stopped running says so instead of promising the next run.
export function lastRunText(r: RunSummary, next: string, now = new Date()): string {
  const when = whenText(r.started_at, now)
  if (isStale(r, now)) return `Busca na Valor parada: não roda desde ${when}. Avise o suporte.`
  if (r.status !== 'done') return `Busca na Valor: ${when} · falhou (veja em Configuração > Banco Valor) · próxima ${next}`
  const parts = [
    r.created_count ? plural(r.created_count, 'novo', 'novos') : '',
    r.moved_count ? plural(r.moved_count, 'mudou de etapa', 'mudaram de etapa') : '',
    r.existed_count ? `${r.existed_count} já no Corban` : '',
    r.waiting_count ? `${r.waiting_count} esperando você` : '',
    r.failed_count ? plural(r.failed_count, 'não gravou', 'não gravaram') : '',
  ].filter(Boolean)
  return `Busca na Valor: ${when} · ${parts.length ? parts.join(' · ') : 'nada novo'} · próxima ${next}`
}

// The job runs at 00, 03, ..., 21 h UTC, which is the same hours in São Paulo (UTC-3).
export function nextRunText(now = new Date()): string {
  const h = (now.getUTCHours() + 21) % 24
  const next = (Math.floor(h / 3) + 1) * 3 % 24
  return `${String(next).padStart(2, '0')}:00`
}

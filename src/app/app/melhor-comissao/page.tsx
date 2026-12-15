import Link from 'next/link'
import { Download, Search } from 'lucide-react'
import { Card, PageHeader } from '@/components/ui'
import { requireAppContext } from '@/lib/appContext'
import { atLeast, canViewCommission } from '@/lib/rbac'
import { todaySP } from '@/lib/dates'
import { decimalBr, PAGE_SIZES, pageSize, rangeText, termText } from '@/lib/commission/tableValues'
import { baseLabel } from '@/lib/commission/tableSheet'
import { BEST_LIMIT, fromUnits, loadBestOptions, readBestFilters, searchBest, type Party } from '@/lib/commission/bestCommission'

type SP = Record<string, string | string[] | undefined>
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? ''
const lbl = 'text-[13px] font-medium text-ink-soft'
const dateBr = (iso: string | null) => iso ? new Date(iso).toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' }) : ''
const pct = (n: bigint) => `${decimalBr(fromUnits(n))}%`
const partyText = (p: Party) => `${pct(p.totalPct)}${p.fixed ? ` + R$ ${decimalBr(fromUnits(p.fixed), true)}` : ''}`

// Melhor comissão (owner, 15/12/2026, after the 2tech screen): what each table pays on a date, the best first.
// Team view (supervisor and up): the chosen group's share, the company's and the margin. Sellers get their own view later.
export default async function BestCommissionPage({ searchParams }: { searchParams: Promise<SP> }) {
  const { supabase, membership } = await requireAppContext()
  if (!atLeast(membership.role, 'supervisor') || !canViewCommission(membership.role)) {
    return <section><PageHeader title="Melhor comissão" /><Card className="p-5 text-sm text-ink-soft">Somente supervisor, gerente e administrador veem esta tela por enquanto.</Card></section>
  }
  const sp = await searchParams
  const opts = await loadBestOptions(supabase)
  const f = readBestFilters(k => one(sp[k]), todaySP())
  if (!f.grupo || !opts.groups.some(g => g.id === f.grupo)) f.grupo = opts.groups[0]?.id ?? ''
  const searched = !!(f.convenio || f.banco)
  const { rows, truncated } = searched ? await searchBest(supabase, f, opts.currentRule) : { rows: [], truncated: false }
  const typeName = new Map(opts.types.map(t => [t.id, t.name]))
  const groupName = opts.groups.find(g => g.id === f.grupo)?.name ?? 'Grupo'
  const size = pageSize(one(sp.n), 50), pages = Math.max(1, Math.ceil(rows.length / size))
  const page = Math.min(Math.max(1, Number(one(sp.p)) || 1), pages)
  const shown = rows.slice((page - 1) * size, page * size)
  const params = (patch: Record<string, string | number>) => new URLSearchParams(Object.entries({ ...f, n: size, p: page, ...patch })
    .filter(([, v]) => v !== '' && v !== undefined).map(([k, v]) => [k, String(v)])).toString()

  return (
    <section>
      <PageHeader title="Melhor comissão" description="Escolha o convênio ou o banco: o Corban mostra o que cada tabela paga na data, ao grupo escolhido e à empresa, com a melhor primeiro." />
      <Card className="mb-4">
        <form action="/app/melhor-comissao" className="grid gap-3 p-4 sm:grid-cols-2 sm:p-5 lg:grid-cols-4">
          <label className={lbl}>Data de referência<input type="date" name="data" defaultValue={f.data} className="field mt-1.5" /></label>
          <label className={lbl}>Convênio<select name="convenio" defaultValue={f.convenio} className="field mt-1.5"><option value="">Todos</option>{opts.agreements.map(a => <option key={a.id} value={a.id}>{a.name}</option>)}</select></label>
          <label className={lbl}>Banco<select name="banco" defaultValue={f.banco} className="field mt-1.5"><option value="">Todos</option>{opts.banks.map(b => <option key={b.id} value={b.id}>{b.name}</option>)}</select></label>
          <label className={lbl}>Tipo de contrato<select name="tipo" defaultValue={f.tipo} className="field mt-1.5"><option value="">Todos</option>{opts.types.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}</select></label>
          <label className={lbl}>Tabela (nome)<input name="tabela" defaultValue={f.tabela} maxLength={80} placeholder="Parte do nome" className="field mt-1.5" /></label>
          <label className={lbl}>Prazo<input name="prazo" defaultValue={f.prazo} inputMode="numeric" maxLength={3} placeholder="Qualquer" className="field mt-1.5" /></label>
          <label className={lbl}>Valor do contrato<input name="valor" defaultValue={f.valor ? decimalBr(f.valor, true) : ''} inputMode="decimal" placeholder="Qualquer" className="field mt-1.5" /></label>
          <label className={lbl}>Formalização<select name="formalizacao" defaultValue={f.formalizacao} className="field mt-1.5"><option value="">Todas</option><option value="digital">Digital</option><option value="physical">Física</option></select></label>
          <label className={lbl}>Grupo de vendedor<select name="grupo" defaultValue={f.grupo} className="field mt-1.5">{opts.groups.map(g => <option key={g.id} value={g.id}>{g.name}</option>)}</select></label>
          <label className={lbl}>Ordenar por<select name="ordem" defaultValue={f.ordem} className="field mt-1.5"><option value="total">Maior comissão total</option><option value="avista">Maior à vista</option></select></label>
          <div className="flex items-end gap-2 lg:col-span-2">
            <button className="inline-flex h-10 items-center gap-1.5 rounded-[10px] bg-brand px-4 text-sm font-semibold text-white hover:bg-brand-strong"><Search size={15} aria-hidden />Buscar</button>
            {searched && rows.length > 0 && <a href={`/api/melhor-comissao?${params({})}`} className="inline-flex h-10 items-center gap-1.5 rounded-[10px] border border-line-strong bg-surface px-4 text-sm font-medium text-ink hover:bg-surface-muted"><Download size={15} aria-hidden />Excel</a>}
          </div>
        </form>
      </Card>

      {!searched ? <Card className="p-5 text-sm text-ink-soft">Escolha o convênio ou o banco e clique em Buscar.</Card>
        : !rows.length ? <Card className="p-5 text-sm text-ink-soft">Nenhuma tabela em vigor em {dateBr(`${f.data}T12:00:00-03:00`)} com esses filtros.</Card>
        : <Card>
          <div className="flex flex-wrap items-center justify-between gap-2 px-5 py-3 text-sm text-ink-soft">
            <span>{rows.length} linha(s) de tabela em vigor em {dateBr(`${f.data}T12:00:00-03:00`)}{truncated ? ` (mostrando as ${BEST_LIMIT} melhores)` : ''}</span>
            <span>Valores em % da operação; R$ quando a tabela paga fixo.</span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[980px] text-left text-[13px]">
              <thead className="border-y border-line bg-surface-muted text-xs text-muted">
                <tr>
                  <th className="px-5 py-2 font-medium">Banco · tabela</th>
                  <th className="px-2 py-2 font-medium">Tipo</th>
                  <th className="px-2 py-2 font-medium">Prazo</th>
                  <th className="px-2 py-2 font-medium">Valor</th>
                  <th className="px-2 py-2 text-right font-medium">{groupName}: à vista</th>
                  <th className="px-2 py-2 text-right font-medium">{groupName}: total</th>
                  <th className="px-2 py-2 text-right font-medium">Empresa recebe</th>
                  <th className="px-2 py-2 text-right font-medium">Margem</th>
                  <th className="px-2 py-2 font-medium">Base</th>
                  <th className="px-5 py-2 font-medium">Vigência</th>
                </tr>
              </thead>
              <tbody>
                {shown.map(r => (
                  <tr key={r.lineId} className="border-b border-line align-top">
                    <td className="px-5 py-2.5"><Link href={`/app/comercial/tabelas/${r.tableId}`} className="font-medium text-ink hover:text-brand">{r.tableName}</Link>
                      <div className="text-xs text-ink-soft">{r.bank} · {r.agreement}{r.provider ? ` · por ${r.provider}` : ''}{r.formalization === 'physical' ? ' · física' : ''}</div></td>
                    <td className="px-2 py-2.5">{typeName.get(r.typeId) ?? '—'}</td>
                    <td className="px-2 py-2.5">{termText(r.termMin, r.termMax)}</td>
                    <td className="px-2 py-2.5 text-xs text-ink-soft">{r.amountMin === null && r.amountMax === null ? '—' : rangeText(r.amountMin, r.amountMax)}</td>
                    <td className="px-2 py-2.5 text-right">{pct(r.group.upfrontPct)}</td>
                    <td className="px-2 py-2.5 text-right font-semibold text-ink">{partyText(r.group)}</td>
                    <td className="px-2 py-2.5 text-right">{partyText(r.company)}</td>
                    <td className="px-2 py-2.5 text-right">{pct(r.company.totalPct - r.group.totalPct)}</td>
                    <td className="px-2 py-2.5">{baseLabel(r.base) || '—'}</td>
                    <td className="px-5 py-2.5 text-xs text-ink-soft">desde {dateBr(r.effectiveFrom)}{r.effectiveUntil ? ` até ${dateBr(r.effectiveUntil)}` : ''}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2 px-5 py-3 text-sm">
            <span className="text-ink-soft">Por página: {PAGE_SIZES.map(n => <Link key={n} href={`/app/melhor-comissao?${params({ n, p: 1 })}`} className={`ml-2 ${n === size ? 'font-semibold text-ink' : 'text-ink-soft hover:text-brand'}`}>{n}</Link>)}</span>
            {pages > 1 && <span className="flex items-center gap-3">
              {page > 1 && <Link href={`/app/melhor-comissao?${params({ p: page - 1 })}`} className="text-brand">Anterior</Link>}
              <span className="text-ink-soft">Página {page} de {pages}</span>
              {page < pages && <Link href={`/app/melhor-comissao?${params({ p: page + 1 })}`} className="text-brand">Próxima</Link>}
            </span>}
          </div>
        </Card>}
    </section>
  )
}

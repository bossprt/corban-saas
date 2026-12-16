'use client'

import { useEffect, useRef, useState } from 'react'
import { FileSpreadsheet } from 'lucide-react'

const fold = (v: string) => v.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim()
const lbl = 'text-[13px] font-medium text-ink-soft'

// The search of Usuários nos bancos filters the rows on the page as you type: a login may be a CPF, and a CPF never
// goes in the address. "Excel" posts the same filters to /api/usuarios-bancos (POST, not in the address either).
export function RowFilter({ tableId, banks, sellers }: { tableId: string; banks: { id: string; name: string }[]; sellers: { id: string; name: string }[] }) {
  const [f, setF] = useState({ login: '', banco: '', vendedor: '', obs: '', situacao: 'ativos' })
  const count = useRef<HTMLSpanElement>(null)
  // Shows or hides the rows (the table is drawn by the server) and writes how many are shown.
  useEffect(() => {
    const rows = document.querySelectorAll<HTMLTableRowElement>(`#${tableId} tr[data-row]`)
    let n = 0
    rows.forEach(r => {
      const d = r.dataset
      const ok = (!f.login || fold(d.login ?? '').includes(fold(f.login)) || (d.digits ?? '').includes(f.login.replace(/\D/g, '') || '\u0000'))
        && (!f.banco || d.bank === f.banco) && (!f.vendedor || d.seller === f.vendedor)
        && (!f.obs || fold(d.note ?? '').includes(fold(f.obs)))
        && (f.situacao === 'todos' || (f.situacao === 'ativos') === (d.active === '1'))
      r.hidden = !ok
      if (ok) n++
    })
    if (count.current) count.current.textContent = `${n} encontrado${n === 1 ? '' : 's'}`
  }, [f, tableId])
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF(o => ({ ...o, [k]: e.target.value }))
  return (
    <form method="post" action="/api/usuarios-bancos" className="grid items-end gap-3 p-4 sm:grid-cols-2 sm:p-5 lg:grid-cols-3 2xl:grid-cols-[1fr_1fr_1fr_1fr_.8fr_auto]" onSubmit={e => { if ((e.nativeEvent as SubmitEvent).submitter?.getAttribute('value') !== 'excel') e.preventDefault() }}>
      <label className={lbl}>Usuário<input name="login" value={f.login} onChange={set('login')} autoComplete="off" placeholder="Parte do login" className="field mt-1.5" /></label>
      <label className={lbl}>Banco<select name="banco" value={f.banco} onChange={set('banco')} className="field mt-1.5"><option value="">Todos</option>{banks.map(b => <option key={b.id} value={b.id}>{b.name}</option>)}</select></label>
      <label className={lbl}>Vendedor<select name="vendedor" value={f.vendedor} onChange={set('vendedor')} className="field mt-1.5"><option value="">Todos</option>{sellers.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}</select></label>
      <label className={lbl}>Observação<input name="obs" value={f.obs} onChange={set('obs')} autoComplete="off" placeholder="Parte do texto" className="field mt-1.5" /></label>
      <label className={lbl}>Situação<select name="situacao" value={f.situacao} onChange={set('situacao')} className="field mt-1.5"><option value="ativos">Ativos</option><option value="desativados">Desativados</option><option value="todos">Todos</option></select></label>
      <div className="flex items-center gap-3">
        <button name="acao" value="excel" className="inline-flex h-10 items-center gap-1.5 rounded-[10px] border border-line-strong bg-surface px-4 text-sm text-ink hover:bg-surface-muted"><FileSpreadsheet size={15} aria-hidden />Excel</button>
        <span ref={count} aria-live="polite" className="whitespace-nowrap text-xs text-muted" />
      </div>
    </form>
  )
}

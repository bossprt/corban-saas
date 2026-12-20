'use client'

import { useState } from 'react'
import Link from 'next/link'
import { matches, normalize, type AccountRow } from '@/lib/payout/directory'
import { brlText } from '@/lib/receipts/format'
import { MODEL_LABEL } from '@/lib/payout/format'
import { SubmitButton } from '@/components/SubmitButton'
import { openAccount } from './actions'

const action = 'inline-flex items-center rounded-lg border border-line px-3 py-2 text-sm font-medium text-brand hover:bg-surface-muted'
type Choice = { value: string; label: string }

type Route = 'credito' | 'debito' | 'extrato'
function accountPath(id:string, route:Route) {
  const base = '/app/repasse/'+id
  return base + (route==='extrato' ? '#extrato' : '?lancar='+route+'#lancamento')
}

export function QuickActions({ people, canCreate }: { people: {id:string; label:string}[]; canCreate:boolean }) {
  const [route,setRoute] = useState<Route | null>(null)
  const [term,setTerm] = useState('')
  const choices = people.filter(p=>normalize(p.label).includes(normalize(term)))
  const labels = { credito: '+ Crédito', debito: '− Débito', extrato: 'Extrato' }
  return <div className="mb-3">
    <div className="flex flex-wrap gap-2">
      {(['credito','debito','extrato'] as const).filter(k=>canCreate || k==='extrato').map(k=>
        <button key={k} type="button" className={action+' aria-pressed:bg-surface-muted'} aria-expanded={route===k} aria-pressed={route===k} onClick={()=>setRoute(route===k ? null : k)}>{labels[k]}</button>
      )}
    </div>
    {route && <div className="mt-2 max-w-xl rounded-xl border border-line bg-surface p-4">
      <label className="text-sm font-semibold">{labels[route]} · escolha uma conta existente
        <input className="field mt-2" placeholder="Pesquisar por nome ou código" type="search" value={term} onChange={e=>setTerm(e.target.value)} />
      </label>
      <div className="mt-2 max-h-56 overflow-y-auto">
        {choices.map(p=><Link key={p.id} prefetch={false} href={accountPath(p.id,route)} className="block border-t border-line py-2 text-sm hover:text-brand">{p.label}</Link>)}
        {!choices.length && <p className="text-sm">Nenhuma conta encontrada.</p>}
      </div>
    </div>}
  </div>
}

export function OpenAccount({ choices, company }: { choices: Choice[]; company: string }) {
  const [term, setTerm] = useState('')
  const found = choices.filter(c => normalize(c.label).includes(normalize(term)))
  return <details className="w-full">
    <summary className="cursor-pointer text-sm font-semibold text-brand">Abrir conta para quem ainda não tem</summary>
    <form action={openAccount} className="mt-3 flex flex-wrap items-end gap-3">
      <input type="hidden" name="company" value={company} />
      <label className="text-sm">Pesquisar pessoa sem conta
        <input className="field mt-1" type="search" value={term} onChange={e => setTerm(e.target.value)} placeholder="Nome, código ou e-mail" />
      </label>
      <label className="min-w-0 flex-1 text-sm">Pessoa
        <select key={term} name="payee" className="field mt-1" required defaultValue="">
          <option value="" disabled>{found.length ? 'Selecione a pessoa' : 'Nenhuma pessoa encontrada'}</option>
          {found.map(c => <option key={c.value} value={c.value}>{c.label}</option>)}
        </select>
      </label>
      <SubmitButton className={action} disabled={!found.length}>Abrir conta</SubmitButton>
    </form>
  </details>
}

export function Directory({ rows, units, canCreate }: { rows: AccountRow[]; units: {id:string; name:string}[]; canCreate:boolean }) {
  const [term,setTerm] = useState('')
  const [unit,setUnit] = useState('')
  const [mode,setMode] = useState('')
  const [hide,setHide] = useState(false)
  const visible = rows.filter(row => matches(row,term,unit,mode,hide))
  const names = new Map(units.map(u => [u.id,u.name]))
  return <>
    <div className="grid items-end gap-3 px-5 pb-3 text-sm sm:grid-cols-2 xl:grid-cols-4">
      <label>Pesquisar conta<input type="search" placeholder="Nome da pessoa" value={term} onChange={e=>setTerm(e.target.value)} className="field mt-1" /></label>
      <label>Unidade<select className="field mt-1" value={unit} onChange={e=>setUnit(e.target.value)}>
        <option value="">Todas as unidades</option>
        {units.map(u=><option key={u.id} value={u.id}>{u.name}</option>)}
        <option value="none">Sem unidade identificada</option>
      </select></label>
      <label>Situação<select className="field mt-1" value={mode} onChange={e=>setMode(e.target.value)}>
        <option value="">Todas as contas</option><option value="positive">Saldo positivo</option><option value="negative">Saldo negativo</option><option value="pending">Com pendências</option>
      </select></label>
      <label className="py-2"><input type="checkbox" checked={hide} onChange={e=>setHide(e.target.checked)} /> Ocultar saldo zero</label>
    </div>
    <div className="flex flex-wrap items-center justify-between gap-2 px-5 pb-3 text-sm">
      <span aria-live="polite">{visible.length} de {rows.length} contas</span>
      <button type="button" onClick={()=>{setTerm('');setUnit('');setMode('');setHide(false)}} className="text-brand">Limpar filtros</button>
    </div>
    <div className="overflow-x-auto">
      <table className="w-full text-left text-sm">
        <thead className="bg-surface-muted text-xs text-muted"><tr>
          <th className="px-4 py-3">Pessoa e unidade</th>
          {['Créditos','Débitos','Saldo atual','Disponível hoje'].map(h=><th key={h} className="px-3 py-3 text-right">{h}</th>)}
          <th className="px-3">Pendências</th><th className="sticky right-0 bg-surface-muted px-3">Ações</th>
        </tr></thead>
        <tbody>{visible.map(s=>{
          const link = '/app/repasse/'+s.account_id
          return <tr key={s.account_id} className="border-t border-line hover:bg-surface-muted">
            <td className="min-w-48 px-4 py-3"><Link className="font-semibold hover:underline" href={link}>{s.holder_name}</Link>
              <div className="text-xs text-muted">{s.holder_kind==='seller' ? 'Vendedor' : 'Equipe'} · {names.get(s.unit) ?? 'Sem unidade identificada'}</div>
              <div className="text-xs text-muted">{MODEL_LABEL[s.model]}</div>
            </td>
            <td className="num whitespace-nowrap px-3 text-right">{brlText(s.credits)}</td>
            <td className="num whitespace-nowrap px-3 text-right">{brlText(s.debits)}</td>
            <td className="num whitespace-nowrap px-3 text-right font-semibold">{brlText(s.balance)}</td>
            <td className="num whitespace-nowrap px-3 text-right">{s.model==='account' ? brlText(s.available) : '—'}</td>
            <td className="px-3 text-xs">{s.pending_entries>0 && <div>{s.pending_entries} lançamento(s)</div>}{s.open_payouts>0 && <div>{s.open_payouts} repasse(s)</div>}{!s.pending_entries && !s.open_payouts && '—'}</td>
            <td className="sticky right-0 bg-surface px-2 py-2"><div className="flex flex-col gap-1 whitespace-nowrap xl:flex-row">
              {canCreate && <><Link className={action} prefetch={false} href={accountPath(s.account_id,'credito')}>+ Crédito</Link>
              <Link className={action} prefetch={false} href={accountPath(s.account_id,'debito')}>− Débito</Link></>}
              <Link className={action} prefetch={false} href={accountPath(s.account_id,'extrato')}>Extrato</Link>
            </div></td>
          </tr>
        })}</tbody>
      </table>
    </div>
    {!visible.length && <p className="p-5 text-sm">{rows.length ? 'Nenhuma conta corresponde aos filtros.' : 'Nenhuma conta aberta.'}</p>}
  </>
}

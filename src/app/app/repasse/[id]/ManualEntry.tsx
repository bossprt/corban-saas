'use client'

import { useState } from 'react'
import { SubmitButton } from '@/components/SubmitButton'
import { addEntry } from '../actions'

export function ManualEntry({ account, today, initial }: {account:string; today:string; initial?:string}) {
  const [side,setSide] = useState(initial === 'credito' ? 'credit' : initial === 'debito' ? 'debit' : '')
  const [adjust,setAdjust] = useState(false)
  const credit = side === 'credit'
  const label = 'text-sm text-ink-soft'
  return <div id="lancamento" className="scroll-mt-20">
    <h2 className="font-semibold">Conta corrente de repasse</h2>
    <div className="my-3 flex flex-wrap gap-2">
      {['credit','debit'].map(k=><button key={k} type="button" aria-pressed={side===k}
        className={side===k ? 'rounded-lg bg-brand px-4 py-2 text-sm text-white' : 'rounded-lg border border-line px-4 py-2 text-sm text-brand'}
        onClick={()=>{if(side!==k){setSide(k);setAdjust(false)}}}>{k==='credit'?'+ Crédito':'− Débito'}</button>)}
      <a href="#extrato" className="px-3 py-2 text-sm text-brand hover:underline">Extrato</a>
    </div>
    <p className="text-sm text-ink-soft">O lançamento precisa da aprovação de outra pessoa. Não transfere dinheiro nem altera a folha salarial.</p>
    {side && <form key={side} action={addEntry} className="mt-3 grid gap-3 sm:grid-cols-3">
      <input type="hidden" name="account_id" value={account} />
      <input type="hidden" name="direction" value={side} />
      <label className={label}>Tipo de {credit?'crédito':'débito'}
        <select name="kind" className="field mt-1" onChange={e=>setAdjust(e.target.value==='adjustment')}>
          {credit ? <option value="bonus">Bônus</option> : <><option value="advance">Vale</option><option value="discount">Desconto</option></>}
          <option value="adjustment">Ajuste de {credit?'crédito':'débito'}</option>
        </select>
      </label>
      <label className={label}>Valor (R$)<input name="amount" inputMode="decimal" required placeholder="0,00" className="field mt-1" /></label>
      <label className={label}>A partir de<input name="effective_on" type="date" required defaultValue={today} className="field mt-1" /></label>
      <label className={label+' sm:col-span-2'}>Descrição<input name="description" required minLength={3} maxLength={180} className="field mt-1" /></label>
      {!credit && !adjust && <label className={label}>Parcelas<input name="installments" type="number" required min={1} max={48} defaultValue={1} className="field mt-1" /></label>}
      <div className="flex gap-4 sm:col-span-3"><SubmitButton className="rounded-lg bg-brand px-4 py-2 text-sm text-white">Enviar {credit?'crédito':'débito'} para aprovação</SubmitButton>
        <button type="button" onClick={()=>setSide('')} className="text-sm">Cancelar</button>
      </div>
    </form>}
  </div>
}

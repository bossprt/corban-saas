'use client'

import { useActionState, useState } from 'react'
import type { Branch } from '@/lib/branches'
import { saveBranch } from './branchActions'

export function BranchEditor({ company, unit }: { company: string; unit?: Branch }) {
  const [open, setOpen] = useState(false)
  const [name, setName] = useState(unit?.name ?? '')
  const [code, setCode] = useState(unit?.code ?? '')
  const [target, setTarget] = useState<{ id: string; updated_at: string } | null>(null)
  const [state, submit, busy] = useActionState(async (_prev: { error?: string; success?: string }, data: FormData) => {
    const result = await saveBranch(company, target, data)
    if (result.success) setOpen(false)
    return result
  }, {})
  if (!open) return <div className="flex flex-wrap items-center gap-3">
    <button type="button" className="text-sm font-semibold text-brand hover:underline"
      aria-label={unit ? 'Editar filial ' + unit.name : 'Cadastrar filial'}
      onClick={() => { setName(unit?.name ?? ''); setCode(unit?.code ?? ''); setTarget(unit ? { id: unit.id, updated_at: unit.updated_at } : null); setOpen(true) }}>
      {unit ? 'Editar' : '+ Cadastrar filial'}
    </button>
    {state.success && <span role="status" className="text-sm">{state.success}</span>}
  </div>
  return <form action={submit} className="mt-2 w-full rounded-xl border border-line p-4">
    <fieldset disabled={busy} className="grid gap-3 sm:grid-cols-3">
      <legend className="mb-3 font-semibold">{unit ? 'Editar filial' : 'Nova filial'}</legend>
      <label className="text-sm sm:col-span-2">Nome da filial
        <input className="field mt-1" name="name" required maxLength={120} placeholder="Ex.: Centro" value={name} onChange={e => setName(e.target.value)} />
      </label>
      <label className="text-sm">Código
        <input className="field mt-1 uppercase" name="code" required maxLength={30} placeholder="Ex.: F01" value={code} onChange={e => setCode(e.target.value)} />
      </label>
      {state.error && <p role="alert" className="text-sm text-red-700 sm:col-span-3">{state.error}</p>}
      <div className="flex items-center gap-4 sm:col-span-3">
        <button className="rounded-lg bg-brand px-4 py-2 text-sm font-semibold text-white" type="submit">{busy ? 'Salvando…' : 'Salvar filial'}</button>
        <button type="button" className="text-sm" onClick={() => setOpen(false)}>Cancelar</button>
      </div>
    </fieldset>
  </form>
}

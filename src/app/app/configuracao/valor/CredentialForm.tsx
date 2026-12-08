'use client'

import { useActionState } from 'react'
import { Button } from '@/components/ui'
import { saveValorCredential, type ValorCredentialState } from './actions'

// The company's portal login (new, or "Trocar acesso"). The password field is never filled back.
export function ValorCredentialForm({ onCancel }: { onCancel?: () => void }) {
  const [state, action, pending] = useActionState<ValorCredentialState, FormData>(saveValorCredential, {})
  return (
    <form action={action} className="space-y-3">
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block text-[13px] font-medium text-ink-soft">E-mail de acesso ao portal
          <input name="login" type="email" required maxLength={120} autoComplete="off" placeholder="operacional@empresa.com.br" className="field mt-1.5 w-full" />
        </label>
        <label className="block text-[13px] font-medium text-ink-soft">Senha do portal
          <input name="password" type="password" required maxLength={200} autoComplete="new-password" className="field mt-1.5 w-full" />
        </label>
      </div>
      <div className="flex flex-wrap gap-3">
        <Button type="submit" disabled={pending}>{pending ? 'Salvando e testando...' : 'Salvar e testar'}</Button>
        {onCancel && <Button type="button" variant="ghost" onClick={onCancel} disabled={pending}>Cancelar</Button>}
      </div>
      {state.message && (
        <p role={state.ok ? 'status' : 'alert'} className={`rounded-lg px-3 py-2 text-sm ${state.ok ? 'bg-brand-soft text-brand-strong' : 'bg-[#FDE2E1] text-[#991B1B]'}`}>{state.message}</p>
      )}
    </form>
  )
}

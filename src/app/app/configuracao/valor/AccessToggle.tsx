'use client'

import { useState, type ReactNode } from 'react'
import { Button } from '@/components/ui'
import { ValorCredentialForm } from './CredentialForm'

// "Trocar acesso" as a real button beside "Testar" (owner, 08/12/2026: important buttons need prominence). When the
// portal refused the login (search paused or last test failed) the button is primary and the form starts open.
export function ValorAccessToggle({ row, attention }: { row: ReactNode; attention: boolean }) {
  const [open, setOpen] = useState(attention)
  return (
    <>
      <div className="mt-3 flex flex-wrap items-center gap-3 border-t border-line px-5 py-3 text-sm">
        {row}
        <Button type="button" variant={attention ? 'primary' : 'secondary'} aria-expanded={open} aria-controls="trocar-acesso" onClick={() => setOpen(o => !o)}>Trocar acesso</Button>
      </div>
      {open && (
        <div id="trocar-acesso" className="scroll-mt-4 border-t border-line bg-surface-muted px-5 py-4">
          <ValorCredentialForm onCancel={() => setOpen(false)} />
          <p className="mt-3 text-xs text-muted">Ao salvar, o Corban entra no portal e lê a lista de operações para testar. Nada é gravado no portal, nos contratos ou no financeiro.</p>
        </div>
      )}
    </>
  )
}

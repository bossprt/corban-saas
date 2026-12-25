'use client'

import { useEffect, useRef, type ReactNode } from 'react'
import { usePathname, useRouter } from 'next/navigation'

// Filters the seller list while the user types (owner, 15/12/2026): name or code go to ?q= after a short pause.
// Digits that may be a CPF/CNPJ never go in the address bar (RULES 2.7): the list waits for Buscar, which looks them up
// by POST. The Situação select filters at once.
export const mayBeDocument = (term: string) => !/[a-z]/i.test(term) && term.replace(/\D/g, '').length >= 10

export function LiveSearch({ action, className, children }: { action: (f: FormData) => void; className?: string; children: ReactNode }) {
  const router = useRouter(), path = usePathname()
  const form = useRef<HTMLFormElement>(null), timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current) }, [])

  function apply(delay: number) {
    if (timer.current) clearTimeout(timer.current)
    timer.current = setTimeout(() => {
      const f = new FormData(form.current!)
      const q = String(f.get('q') ?? '').trim().slice(0, 80), status = String(f.get('situacao') ?? '')
      if (mayBeDocument(q)) return
      const qs = new URLSearchParams(Object.entries({ q, situacao: status, unidade: String(f.get('unidade') ?? '') }).filter(([, v]) => v)).toString()
      router.replace(`${path}${qs ? `?${qs}` : ''}`, { scroll: false })
    }, delay)
  }

  return (
    <form ref={form} action={action} role="search" className={className}
      onInput={e => { const t = e.target as HTMLElement; if (t instanceof HTMLInputElement && t.name === 'q') apply(300) }}
      onChange={e => { if ((e.target as HTMLElement) instanceof HTMLSelectElement) apply(0) }}>
      {children}
    </form>
  )
}

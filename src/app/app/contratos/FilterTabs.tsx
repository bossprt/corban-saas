'use client'

import { useState, type ReactNode } from 'react'

// The filter tabs of Contratos (Busca de contratos, 15/12/2026). Every panel stays in the page, only hidden, so the
// fields of a closed tab still go with the search.
export function FilterTabs({ tabs, initial = 0 }: { tabs: { label: string; content: ReactNode }[]; initial?: number }) {
  const [active, setActive] = useState(Math.min(Math.max(initial, 0), tabs.length - 1))
  return (
    <div className="mt-3">
      <div role="tablist" aria-label="Filtros" className="flex flex-wrap gap-1 border-b border-line">
        {tabs.map((t, i) => (
          <button key={t.label} type="button" role="tab" id={`ftab-${i}`} aria-selected={i === active} aria-controls={`fpanel-${i}`} onClick={() => setActive(i)}
            className={`-mb-px whitespace-nowrap border-b-2 px-3 py-2 text-sm ${i === active ? 'border-brand font-semibold text-brand' : 'border-transparent text-ink-soft hover:text-ink'}`}>
            {t.label}
          </button>
        ))}
      </div>
      {tabs.map((t, i) => (
        <div key={t.label} role="tabpanel" id={`fpanel-${i}`} aria-labelledby={`ftab-${i}`} hidden={i !== active} className="pt-3">{t.content}</div>
      ))}
    </div>
  )
}

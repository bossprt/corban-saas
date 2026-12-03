'use client'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import Link from 'next/link'
import { ChevronDown } from 'lucide-react'

export type RowMenuItem = { acao: string; label: string; href: string }

const MENU_WIDTH = 224
const GAP = 4

// The little arrow under the row's checkbox (owner, 08/10/2026): a short menu of quick changes; each one opens its window
// over the list, and closing it brings back the same list.
// Placement (owner, 02/12/2026): the menu floats over the page (not inside the table, which cut it off) and opens upward
// when there is no room below, so the last rows of the list show it without scrolling.
export function RowMenu({ label, items }: { label: string; items: RowMenuItem[] }) {
  const [open, setOpen] = useState(false)
  const [pos, setPos] = useState<{ top: number; left: number } | null>(null)
  const box = useRef<HTMLDivElement>(null)
  const button = useRef<HTMLButtonElement>(null)
  const menu = useRef<HTMLUListElement>(null)

  useLayoutEffect(() => {
    if (!open) return
    const place = () => {
      const b = button.current?.getBoundingClientRect()
      if (!b) return
      const h = menu.current?.offsetHeight ?? items.length * 36 + 8
      const below = window.innerHeight - b.bottom
      const top = below >= h + GAP || b.top < h + GAP ? b.bottom + GAP : b.top - h - GAP
      const left = Math.max(8, Math.min(b.left, window.innerWidth - MENU_WIDTH - 8))
      setPos({ top: Math.max(8, top), left })
    }
    place()
    window.addEventListener('resize', place)
    window.addEventListener('scroll', place, true)
    return () => { window.removeEventListener('resize', place); window.removeEventListener('scroll', place, true) }
  }, [open, items.length])

  useEffect(() => {
    if (!open) return
    const close = (e: MouseEvent) => {
      const t = e.target as Node
      if (!box.current?.contains(t) && !menu.current?.contains(t)) setOpen(false)
    }
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false) }
    document.addEventListener('mousedown', close); document.addEventListener('keydown', esc)
    return () => { document.removeEventListener('mousedown', close); document.removeEventListener('keydown', esc) }
  }, [open])

  return (
    <div ref={box} className="relative mt-1">
      <button ref={button} type="button" onClick={() => { setPos(null); setOpen(o => !o) }} aria-expanded={open} aria-haspopup="menu" aria-label={`Alterações rápidas: ${label}`}
        className={`inline-flex size-6 items-center justify-center rounded-md border text-white ${open ? 'border-brand-strong bg-brand-strong' : 'border-brand bg-brand hover:bg-brand-strong'}`}>
        <ChevronDown size={14} aria-hidden className={open ? 'rotate-180 transition-transform' : 'transition-transform'} />
      </button>
      {open && typeof document !== 'undefined' && createPortal(
        <ul ref={menu} role="menu" aria-label={`Alterações rápidas: ${label}`}
          style={{ position: 'fixed', top: pos?.top ?? -9999, left: pos?.left ?? -9999, width: MENU_WIDTH, visibility: pos ? 'visible' : 'hidden' }}
          className="z-50 overflow-hidden rounded-[10px] border border-line bg-surface py-1 shadow-lg">
          {items.map(i => (
            <li key={i.acao} role="none">
              <Link role="menuitem" href={i.href} scroll={false} onClick={() => setOpen(false)} className="block px-3 py-2 text-sm text-ink hover:bg-surface-muted">{i.label}</Link>
            </li>
          ))}
        </ul>,
        document.body,
      )}
    </div>
  )
}

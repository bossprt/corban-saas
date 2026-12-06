'use client'

import { useEffect, useRef, useState, type ReactNode } from 'react'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { cn } from './cn'

// A row of tabs that may not fit (phone): a soft fade and an arrow show that there is more on each side, and the open tab
// is scrolled into view when the page loads (owner, 06/12/2026: the Esteira stages were cut off with no sign they scroll).
export function ScrollTabs({ label, className, children }: { label: string; className?: string; children: ReactNode }) {
  const ref = useRef<HTMLElement>(null)
  const [edges, setEdges] = useState({ left: false, right: false })

  useEffect(() => {
    const el = ref.current
    if (!el) return
    const update = () => setEdges({ left: el.scrollLeft > 4, right: el.scrollLeft + el.clientWidth < el.scrollWidth - 4 })
    const open = el.querySelector<HTMLElement>('[aria-current="page"]')
    if (open && (open.offsetLeft < el.scrollLeft || open.offsetLeft + open.offsetWidth > el.scrollLeft + el.clientWidth)) {
      el.scrollLeft = Math.max(open.offsetLeft - 24, 0)
    }
    update()
    el.addEventListener('scroll', update, { passive: true })
    const observer = new ResizeObserver(update)
    observer.observe(el)
    return () => { el.removeEventListener('scroll', update); observer.disconnect() }
  }, [])

  const move = (dir: 1 | -1) => ref.current?.scrollBy({ left: dir * ref.current.clientWidth * 0.7, behavior: 'smooth' })
  const arrow = 'absolute top-0 bottom-px z-10 flex w-10 items-center text-ink-soft hover:text-ink'

  return (
    <div className={cn('relative', className)}>
      <nav ref={ref} aria-label={label} className="flex gap-1 overflow-x-auto border-b border-line [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        {children}
      </nav>
      {edges.left && (
        <button type="button" onClick={() => move(-1)} aria-label="Ver abas anteriores" className={cn(arrow, 'left-0 justify-start bg-gradient-to-r from-canvas via-canvas/90 to-transparent')}>
          <ChevronLeft size={18} aria-hidden />
        </button>
      )}
      {edges.right && (
        <button type="button" onClick={() => move(1)} aria-label="Ver mais abas" className={cn(arrow, 'right-0 justify-end bg-gradient-to-l from-canvas via-canvas/90 to-transparent')}>
          <ChevronRight size={18} aria-hidden />
        </button>
      )}
    </div>
  )
}

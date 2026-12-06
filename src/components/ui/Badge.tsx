import type { ReactNode } from 'react'
import { cn } from './cn'

export type Tone = 'neutral' | 'brand' | 'received' | 'diverged' | 'reversed' | 'paid-out' | 'pending' | 'expected'

const tones: Record<Tone, string> = {
  neutral: 'bg-[#F1F0EC] text-ink-soft',
  brand: 'bg-brand-soft text-brand-strong',
  received: 'bg-[#DCEFE6] text-[#064E3B]',
  diverged: 'bg-[#FEF3C7] text-[#92400E]',
  reversed: 'bg-[#FDE2E1] text-[#991B1B]',
  'paid-out': 'bg-[#E8EEF7] text-[#1E3A8A]',
  pending: 'bg-[#EDE9FE] text-[#5B21B6]',
  expected: 'bg-[#EEF0F3] text-[#3B4656]',
}

// A thin outline in the text colour (owner, 06/12/2026: "contornos" on every status label). Padding is 1px smaller so the size stays the same.
export function Badge({ tone = 'neutral', children, className }: { tone?: Tone; children: ReactNode; className?: string }) {
  return <span className={cn('inline-flex items-center rounded-md border border-current/30 px-[7px] py-px text-xs font-semibold', tones[tone], className)}>{children}</span>
}

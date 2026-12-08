import Link from 'next/link'
import { requireAppContext } from '@/lib/appContext'

const TABS = [
  { href: '/app/financeiro/empresa', label: 'Contas a pagar e receber' },
  { href: '/app/financeiro/empresa/conferir', label: 'A conferir' },
  { href: '/app/financeiro/empresa/a-lancar', label: 'Comissões e repasses a lançar' },
  { href: '/app/financeiro/empresa/extrato', label: 'Extrato bancário' },
  { href: '/app/financeiro/empresa/contas', label: 'Contas bancárias' },
  { href: '/app/financeiro/empresa/relatorios', label: 'Fluxo de caixa e DRE' },
  { href: '/app/financeiro/empresa/plano', label: 'Plano de contas' },
]

// The company finance pages share this row of tabs: daily use first, setup last (04/11/2026).
export async function FinanceTabs({ current }: { current: string }) {
  // How many Pix receipts wait for a person; a failed count only hides the number.
  const { supabase, organization } = await requireAppContext()
  const { count } = await supabase.from('fin_payment_proofs').select('id', { count: 'exact', head: true }).eq('organization_id', organization.id).in('status', ['doubt', 'no_entry', 'asking'])
  return (
    <nav aria-label="Financeiro da empresa" className="mb-5 flex flex-wrap gap-1.5">
      {TABS.map(t => (
        <Link key={t.href} href={t.href} aria-current={t.href === current ? 'page' : undefined}
          className={`rounded-[10px] border px-3 py-1.5 text-sm ${t.href === current ? 'border-brand bg-brand text-white' : 'border-line bg-surface text-ink-soft hover:bg-surface-muted'}`}>
          {t.label}
          {t.href.endsWith('/conferir') && !!count && <span className={`num ml-1.5 inline-block rounded-full px-1.5 text-[11px] font-bold ${t.href === current ? 'bg-white text-brand' : 'bg-accent text-white'}`}>{count}</span>}
        </Link>
      ))}
    </nav>
  )
}

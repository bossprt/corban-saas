import { Directory, OpenAccount, QuickActions } from './Directory'
import { period, totals, type Summary, type Movement } from '@/lib/payout/directory'
import Link from 'next/link'
import { redirect } from 'next/navigation'
import { Card, CardHeader, PageHeader } from '@/components/ui'
import { can } from '@/lib/access'
import { requireAppContext } from '@/lib/appContext'
import { atLeast } from '@/lib/rbac'
import { payToText } from '@/lib/sellers'
import { memberEmails } from '@/lib/team.server'
import { brlText } from '@/lib/receipts/format'
import { add, fromDecimalString, toDecimalString, type Rational } from '@/lib/commission/money'
import { dateBr, ENTRY_KIND_LABEL } from '@/lib/payout/format'
import { closePeriod, decideEntry } from './actions'
import { PayoutRows, type PayoutRow } from './PayoutRows'
import { PayBatch } from './PayBatch'
import { bankAccountChoice } from '@/lib/finBankAccounts'
import { payBatch } from './actions'
import { loadPayList } from '@/lib/payout/pay-list'
import { todaySP } from '@/lib/dates'

type Pending = { id: string; account_id: string; kind: string; amount: string; effective_on: string; description: string | null; entry_group: string | null; created_at: string }
const todayIso = () => todaySP()

// Payout home. Finance sees every account, the approvals and the period closing; a person goes to their own account.
export default async function PayoutPage({ searchParams }: { searchParams: Promise<{ de?: string; ate?: string }> }) {
  const { de, ate } = await searchParams
  const range = period(de, ate, todaySP())
  const { supabase, organization, access, membership } = await requireAppContext()
  const { data: summaryRows, error: summaryError } = await supabase.rpc('payout_account_summaries', { p_org: organization.id })
  if (summaryError) return <Card role="alert">Não foi possível consultar as contas de repasse.</Card>
  const summaries = (summaryRows ?? []) as Summary[]
  const finance = can(access, 'repasse.view')
  if (!finance) {
    if (summaries.length === 1) redirect(`/app/repasse/${summaries[0].account_id}`)
    return <section><PageHeader title="Repasse" /><Card className="p-5 text-sm text-ink-soft">Você ainda não tem conta de repasse. Ela abre com o primeiro recebimento conciliado de uma venda sua.</Card></section>
  }
  const canCreate = can(access, 'repasse.create') || can(access, 'repasse.edit')
  const canApprove = can(access, 'repasse.approve')
  const [{ data: pendingRows }, { data: payoutRows }, sellerList, { data: members }, accountList, unitList] = await Promise.all([
    supabase.from('payout_entries').select('id,account_id,kind,amount,effective_on,description,entry_group,created_at').eq('organization_id', organization.id).eq('status', 'pending').order('created_at').limit(300),
    supabase.from('payouts').select('id,account_id,kind,period_start,period_end,carry_in,period_net,debt_deduction,amount,carry_out,status,requested_at,paid_on,payment_reference,note').eq('organization_id', organization.id).in('status', ['pending', 'approved']).order('requested_at').limit(300),
    supabase.from('commercial_sellers').select('id,name,code,is_active,branch_id', {count:'exact'}).eq('organization_id', organization.id).order('name'),
    supabase.from('organization_memberships').select('user_id').eq('organization_id', organization.id).eq('status', 'active'),
    supabase.from('payout_accounts').select('id,seller_id,user_id', {count:'exact'}).eq('organization_id', organization.id),
    supabase.from('organization_branches').select('id,name').eq('organization_id', organization.id).order('name'),
  ])
  const accounts = accountList.data ?? []
  const sellers = sellerList.data ?? []
  const complete = !accountList.error && accounts.length === accountList.count && !sellerList.error && sellers.length === sellerList.count
  const unitOf = new Map(sellers.map(s => [s.id, s.branch_id]))
  const sellerCodes = new Map(sellers.map(s => [s.id,s.code]))
  const codes = new Map(accounts.map(a=>[a.id,sellerCodes.get(a.seller_id)]))
  const byAccount = new Map(accounts.map(a => [a.id, unitOf.get(a.seller_id)]))
  const usedSellers = new Set(accounts.map(a => a.seller_id))
  const usedMembers = new Set(accounts.map(a => a.user_id))
  const movementRows: Movement[] = []
  let validTotals = !!range
  if (range) {
    // Never display partial totals as complete when a response is truncated.
    for (let offset = 0; ; offset += 500) {
      const { data, count, error } = await supabase.from('payout_entries')
        .select('account_id,amount:amount::text', { count: 'exact' }).eq('organization_id', organization.id)
        .eq('status','approved').gte('effective_on',range.from).lte('effective_on',range.to)
        .order('id').range(offset,offset+499)
      if (error || !data || count === null || count > 25000) { validTotals=false; break }
      movementRows.push(...data)
      if (movementRows.length === count) break
      if (data.length !== 500 || movementRows.length > count) { validTotals=false; break }
    }
  }
  const sums = totals(validTotals ? movementRows : [])
  const rows = summaries.map(s => ({
    account_id: s.account_id, holder_name: s.holder_name, holder_kind: s.holder_kind, model: s.model,
    balance: String(s.balance), available: s.available, pending_entries: s.pending_entries, open_payouts: s.open_payouts,
    unit: byAccount.get(s.account_id) || 'none',
    credits: validTotals ? sums.get(s.account_id)?.credits ?? '0' : null,
    debits: validTotals ? sums.get(s.account_id)?.debits ?? '0' : null,
  }))
  const names = new Map(summaries.map(s => [s.account_id, s.holder_name]))
  // Where to send each seller's money: the primary account of the seller file (bank data: admin, manager, finance).
  const payTo = new Map<string, string>()
  if (can(access, 'financeiro.view') || atLeast(membership.role, 'manager')) {
    const { data: banks } = await supabase.from('seller_bank_accounts').select('seller_id,transfer_method,pix_key_type,pix_key,bank_code,bank_name,branch,account_number,account_digit,holder_name,holder_document').eq('organization_id', organization.id)
        .eq('is_primary', true).is('removed_at', null)
    const bySeller = new Map((banks ?? []).map(b => [b.seller_id, payToText(b)]))
    for (const a of accounts) if (a.seller_id) payTo.set(a.id, bySeller.get(a.seller_id) ?? '')
  }
  const emails = canCreate ? await memberEmails((members ?? []).filter(m=>!usedMembers.has(m.user_id)).map(m => m.user_id)) : new Map<string,string>()
  // Paying several sellers at once (06/10/2026): who may approve a payment pays in the bank and confirms here.
  const payLines = canApprove ? await loadPayList(supabase, organization.id) : []
  const payBanks = canApprove || canCreate ? await bankAccountChoice(supabase, 'payout') : { banks: [], suggested: '' }
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date())
  // One row per manual entry group (installments of the same advance are approved together).
  const groups = new Map<string, Pending & { count: number; total: Rational }>()
  for (const e of (pendingRows ?? []) as Pending[]) {
    const k = e.entry_group ?? e.id
    const g = groups.get(k)
    if (g) { g.count++; g.total = add(g.total, fromDecimalString(String(e.amount))) } else groups.set(k, { ...e, count: 1, total: fromDecimalString(String(e.amount)) })
  }

  return (
    <section>
      <PageHeader title="Repasse" description="Conta corrente de cada pessoa: comissões conciliadas, estornos, vales, bônus e descontos. Todo pagamento é aprovado por outra pessoa."
        actions={can(access, 'repasse.view') ? <Link href="/app/repasse/lotes" className="inline-flex h-9 items-center rounded-[10px] border border-line-strong bg-surface px-3 text-sm hover:bg-surface-muted">Lotes de pagamento</Link> : null} />

      <QuickActions canCreate={canCreate} people={rows.map(row=>({ id: row.account_id, label: row.holder_name+' · '+(row.holder_kind==='seller' ? 'Vendedor '+(codes.get(row.account_id) ?? '') : 'Equipe') }))} />
      <nav aria-label="Atalhos de repasse" className="mb-4 flex flex-wrap gap-3 text-sm font-semibold text-brand">
        <a href="#contas">Contas e extratos</a>
        {canCreate && <a href="#fechar">Fechar período</a>}
        {canApprove && <a href="#pagar">Pagar vendedores</a>}
        <a href="#aprovacoes">Aguardando aprovação ({groups.size})</a>
      </nav>
      {canApprove && (
        <Card className="mb-4" id="pagar">
          <CardHeader title="Pagar vendedores" />
          <p className="px-5 pb-3 text-[13px] text-ink-soft">O valor de cada um é exatamente o que o sistema registra ao pagar. Pague no banco (QR Code PIX com o valor, copia e cola ou TED) e depois confirme os pagos.</p>
          <PayBatch lines={payLines} action={payBatch} today={today} banks={payBanks.banks} suggestedBank={payBanks.suggested} />
        </Card>
      )}

      {canCreate && (
        <Card className="mb-4 p-5">
          <div className="flex flex-wrap items-end gap-6">
            <form id="fechar" action={closePeriod} className="flex scroll-mt-20 flex-wrap items-end gap-2">
              <label className="text-[13px] font-medium text-ink-soft">Quem recebe
                <select name="frequency" defaultValue="daily" aria-label="Frequência do fechamento" className="field mt-1.5"><option value="daily">Diário</option><option value="weekly">Semanal</option><option value="biweekly">Quinzenal</option><option value="monthly">Mensal</option></select>
              </label>
              <label className="text-[13px] font-medium text-ink-soft">Fechar período até<input type="date" name="period_end" defaultValue={todayIso()} max={todayIso()} className="field mt-1.5" /></label>
              <button className="h-10 rounded-[10px] bg-brand px-4 text-sm font-semibold text-white hover:bg-brand-strong">Fechar período</button>
            </form>
            {complete ? <OpenAccount company={organization.id} choices={[
              ...sellers.filter(s => s.is_active && !usedSellers.has(s.id)).map(s=>({value:'seller:'+s.id,label:'Vendedor · '+s.code+' · '+s.name})),
              ...(members ?? []).filter(m=>!usedMembers.has(m.user_id) && emails.get(m.user_id)).map(m=>({value:'member:'+m.user_id,label:'Equipe · '+emails.get(m.user_id)})),
            ]} /> : <p role="alert">Lista incompleta. Não foi possível conferir as contas existentes.</p>}
          </div>
          <p className="mt-3 text-xs text-muted">O fechamento gera o extrato de quem está no modelo de fechamento: lançamentos aprovados até a data. Saldo negativo passa adiante e cada extrato desconta no máximo o limite configurado.</p>
        </Card>
      )}

      <Card id="contas" className="mb-4 scroll-mt-20 overflow-hidden">
        <CardHeader title="Contas e extratos" />
        <form action="/app/repasse#contas" className="flex flex-wrap items-end gap-3 px-5 pb-3 text-sm">
          <label>De<input type="date" required name="de" className="field mt-1" defaultValue={range?.from ?? de} /></label>
          <label>Até<input type="date" required name="ate" className="field mt-1" defaultValue={range?.to ?? ate} /></label>
          <button className="rounded-lg border border-line px-3 py-2 text-brand">Consultar período</button>
        </form>
        <p className="px-5 pb-3 text-xs text-muted">Créditos e débitos incluem todos os movimentos aprovados do período, inclusive pagamentos e estornos. O saldo e a disponibilidade são atuais. Os filtros não alteram o fechamento ou os pagamentos.</p>
        {!validTotals && <p role="alert" className="px-5 pb-3">{range ? 'Totais indisponíveis. Tente um período menor.' : 'Confira as datas do período.'}</p>}
        {(!complete || unitList.error) && <p role="alert" className="px-5 pb-3">Não foi possível identificar todas as unidades.</p>}
        <Directory rows={rows} units={unitList.data ?? []} canCreate={canCreate} />
      </Card>

      <Card id="aprovacoes" className="mb-4 scroll-mt-20 overflow-hidden">
        <CardHeader title="Lançamentos aguardando aprovação" />
        <ul className="text-sm">
          {[...groups.values()].map(g => (
            <li key={g.id} className="flex flex-wrap items-center justify-between gap-3 border-t border-line px-5 py-3 first:border-t-0">
              <span><Link href={`/app/repasse/${g.account_id}`} className="font-medium text-ink hover:underline">{names.get(g.account_id) ?? 'Conta'}</Link> · {ENTRY_KIND_LABEL[g.kind]} · {g.description}
                <span className="num ml-2">{brlText(toDecimalString(g.total, 2))}{g.count > 1 ? ` em ${g.count} parcelas` : ''} · a partir de {dateBr(g.effective_on)}</span></span>
              {canApprove && (
                <span className="flex gap-2">
                  <form action={decideEntry}><input type="hidden" name="entry_id" value={g.id} /><input type="hidden" name="back" value="/app/repasse" /><input type="hidden" name="decision" value="approve" />
                    <button className="h-8 rounded-md bg-brand px-3 text-xs font-semibold text-white hover:bg-brand-strong">Aprovar</button></form>
                  <form action={decideEntry} className="flex gap-1"><input type="hidden" name="entry_id" value={g.id} /><input type="hidden" name="back" value="/app/repasse" /><input type="hidden" name="decision" value="reject" />
                    <input name="note" required minLength={3} placeholder="Motivo" className="field h-8 w-28 text-xs" /><button className="h-8 rounded-md px-2 text-xs text-ink-soft hover:bg-surface-muted">Recusar</button></form>
                </span>
              )}
            </li>
          ))}
          {!groups.size && <li className="px-5 py-6 text-center text-muted">Nada aguardando aprovação.</li>}
        </ul>
      </Card>

      <Card className="overflow-hidden">
        <CardHeader title="Repasses em aberto" />
        <PayoutRows rows={(payoutRows ?? []) as PayoutRow[]} names={names} back="/app/repasse" canApprove={canApprove} canPay={canCreate || canApprove} payTo={payTo} banks={payBanks} />
      </Card>
    </section>
  )
}

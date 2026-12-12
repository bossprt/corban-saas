import Link from 'next/link'
import { Badge, Card, PageHeader } from '@/components/ui'
import { ConfirmSubmit } from '@/components/ConfirmSubmit'
import { can } from '@/lib/access'
import { requireAppContext } from '@/lib/appContext'
import { brl, dayLabel } from '@/lib/finance/labels'
import { PROOF_REASON_SCREEN } from '@/lib/finance/proof-notice'
import { candidateBills, emailWhen, matchingLinks, proofActions, readerSilentSince, screenStatus, type PayeeLink } from '@/lib/finance/proof-screen'
import { FinanceTabs } from '../FinanceTabs'
import { NoticeFailed, ReaderSilent } from '@/components/NoticeFailed'
import { proofReaderKey } from '@/lib/finance/proof-reader'
import { approveProof, dismissProof } from './actions'

type Proof = { id: string; payee_name: string; payee_key: string; cnpj: string | null; amount: string; paid_on: string; received_at: string; status: string; reason: string | null; entry_id: string | null; ask_step: string | null }
type Bill = { id: string; description: string; counterpart: string | null; amount: string; due_on: string; account_id: string }
type Link_ = PayeeLink & { counterpart: string }

const BASE = '/app/financeiro/empresa'
const linkCls = 'text-sm text-brand underline'

// "A conferir": the Pix the system did not settle on its own, each with the reason, and what it did settle.
export default async function ProofReviewPage() {
  const { supabase, organization, access } = await requireAppContext()
  if (!can(access, 'financeiro.view')) return <section><PageHeader title="A conferir" /><Card className="p-5 text-sm text-ink-soft">Seu perfil não vê o financeiro.</Card></section>
  const edit = can(access, 'financeiro.edit')
  const org = organization.id

  const [{ data: waiting }, { data: done }, { data: linkRows }, { data: payout }, { data: settings }, { data: readerKey }] = await Promise.all([
    supabase.from('fin_payment_proofs').select('id,payee_name,payee_key,cnpj,amount,paid_on,received_at,status,reason,entry_id,ask_step')
      .eq('organization_id', org).in('status', ['doubt', 'no_entry', 'asking']).order('paid_on', { ascending: false }).order('received_at', { ascending: false }).limit(100),
    supabase.from('fin_payment_proofs').select('id,payee_name,amount,paid_on,entry_id')
      .eq('organization_id', org).or('status.eq.settled,and(status.eq.approved,resolved_by.is.null)').order('created_at', { ascending: false }).limit(20),
    supabase.from('fin_payee_links').select('is_active,payee_key,cnpj,counterpart,counterpart_key').eq('organization_id', org),
    supabase.from('fin_chart_accounts').select('id').eq('organization_id', org).eq('system_key', 'payout'),
    supabase.from('fin_proof_settings').select('mode,telegram_chat_id,notice_failed_at').eq('organization_id', org).maybeSingle(),
    proofReaderKey(supabase, org),
  ])
  const pending = (waiting ?? []) as Proof[]
  const settled = (done ?? []) as Pick<Proof, 'id' | 'payee_name' | 'amount' | 'paid_on' | 'entry_id'>[]
  const links = (linkRows ?? []) as Link_[]

  const amounts = [...new Set(pending.map(p => String(p.amount)))]
  const entryIds = [...new Set([...pending, ...settled].map(p => p.entry_id).filter((v): v is string => !!v))]
  const [{ data: openRows }, { data: entryRows }] = await Promise.all([
    amounts.length
      ? supabase.from('fin_entries').select('id,description,counterpart,amount,due_on,account_id')
        .eq('organization_id', org).eq('direction', 'out').eq('source', 'manual').eq('status', 'open').in('amount', amounts).limit(1000)
      : Promise.resolve({ data: [] }),
    entryIds.length ? supabase.from('fin_entries').select('id,description,status').eq('organization_id', org).in('id', entryIds) : Promise.resolve({ data: [] }),
  ])
  const payoutAccounts = new Set((payout ?? []).map(a => a.id))
  const openBills = ((openRows ?? []) as Bill[]).filter(b => !payoutAccounts.has(b.account_id))
  const entry = new Map(((entryRows ?? []) as { id: string; description: string; status: string }[]).map(e => [e.id, e]))

  const supplierOf = (p: Proof) => matchingLinks(p, links)[0]?.counterpart ?? p.payee_name
  // Deactivated or changed after the receipt arrived: say that, never "launch the bill" (it would be typed twice).
  const unknown = (p: Proof) => p.reason === 'unknown_payee' && !matchingLinks(p, links).length
  const unlinked = (p: Proof) => !unknown(p) && proofActions(p).canSettle && !matchingLinks(p, links).length
  const entries = (ver: string, search: string, extra = '') => `${BASE}?ver=${ver}&busca=${encodeURIComponent(search)}${extra}`

  // Where the person goes when the answer is not a one-click settlement.
  const wayOut = (p: Proof, found: number) => {
    if (unlinked(p) || unknown(p)) return { href: '/app/cadastros/recebedores-pix', label: 'Ver Recebedores do Pix' }
    const settledEntry = p.entry_id ? entry.get(p.entry_id) : undefined
    if (p.reason === 'returned_after_settle' && settledEntry) return { href: entries('todos', settledEntry.description, `&historico=${p.entry_id}#l-${p.entry_id}`), label: 'Abrir a conta em Lançamentos' }
    if (screenStatus(p) === 'no_entry' && !found) return { href: `${BASE}?novo=1#novo`, label: '+ Lançar a conta' }
    if (p.reason === 'already_settled') return { href: entries('baixados', supplierOf(p)), label: 'Ver o que já foi pago' }
    return { href: entries('pagar', supplierOf(p)), label: 'Abrir a conta em Lançamentos' }
  }
  const why = (p: Proof, found: number) => {
    if (unlinked(p)) return 'Esse recebedor foi desativado ou alterado em Recebedores do Pix. Reative para dar a baixa, ou descarte.'
    if (unknown(p)) return PROOF_REASON_SCREEN.unknown_payee
    if (screenStatus(p) !== 'no_entry') return PROOF_REASON_SCREEN[p.reason ?? ''] ?? 'Confira antes de decidir.'
    return found ? 'A conta já aparece abaixo. Confira e dê a baixa.'
      : `Não há conta aberta de “${supplierOf(p)}”. Lance a conta para esse fornecedor e volte aqui para dar a baixa, ou descarte.`
  }

  return (
    <section>
      <PageHeader title="A conferir" description="Pix que o sistema não baixou sozinho. Aqui quem decide é você."
        actions={<Link href="/app/cadastros/recebedores-pix" className="inline-flex h-10 items-center rounded-[10px] border border-line-strong bg-surface px-4 text-sm text-ink hover:bg-surface-muted">Recebedores do Pix</Link>} />
      <FinanceTabs current={`${BASE}/conferir`} />

      {!settings ? <p className="mb-3 rounded-[10px] border border-line bg-surface px-4 py-3 text-sm text-ink-soft">A baixa automática ainda não foi configurada. O Administrador configura em <Link href="/app/cadastros/recebedores-pix" className="text-brand underline">Recebedores do Pix</Link>.</p>
        : settings.mode === 'rehearsal' ? <p className="mb-3 rounded-[10px] border border-[#FAC775] bg-[#FAEEDA] px-4 py-3 text-sm text-[#854F0B]">A baixa automática está em <b>ensaio</b>: o sistema não baixa nem lança nada sozinho. {settings.telegram_chat_id ? 'Os avisos chegam no Telegram.' : 'Falta o número do Telegram: por enquanto nenhum aviso chega.'}</p> : null}
      <NoticeFailed at={settings?.notice_failed_at} />
      {settings && <ReaderSilent since={readerSilentSince(readerKey)} />}

      {!pending.length ? <Card className="p-5 text-sm text-muted">Nada a conferir.</Card> : (
        <div className="space-y-3">
          {pending.map(p => {
            const { canSettle, dismissLabel } = proofActions(p)
            const bills = canSettle ? candidateBills(p, links, openBills) : []
            // One obvious bill comes marked; never when the money may already have been accounted for.
            const preselect = bills.length === 1 && p.reason !== 'already_settled' && p.reason !== 'duplicate_pix'
            const out = wayOut(p, bills.length)
            const when = emailWhen(p.received_at)
            const tone = p.reason === 'returned' || p.reason === 'returned_after_settle' ? 'border-[#F7C1C1] bg-[#FCEBEB] text-[#991B1B]'
              : screenStatus(p) === 'no_entry' ? 'border-line bg-surface-muted text-ink-soft' : 'border-[#FAC775] bg-[#FAEEDA] text-[#854F0B]'
            const approveId = `dar-baixa-${p.id}`
            return (
              <Card key={p.id} className="p-5">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div><p className="font-semibold text-ink">{p.payee_name}</p><p className="num text-[13px] text-muted">Pix enviado em {dayLabel(p.paid_on).slice(0, 5)}{when ? ` · e-mail de ${when}` : ''}</p></div>
                  <p className="num text-xl font-semibold text-ink">{brl(String(p.amount))}</p>
                </div>
                <p className={`my-3 rounded-[10px] border px-3 py-2 text-[13px] ${tone}`}>{p.ask_step && <b>Esperando sua resposta no Telegram. </b>}{why(p, bills.length)}</p>
                {edit && bills.length > 0 && (
                  <form id={approveId} action={approveProof} className="mb-3 space-y-1.5">
                    <input type="hidden" name="proof_id" value={p.id} />
                    {bills.map(b => (
                      <label key={b.id} className="flex cursor-pointer flex-wrap items-center gap-2.5 rounded-[10px] border border-line px-3 py-2 text-sm has-[:checked]:border-brand has-[:checked]:bg-brand-soft">
                        <input type="radio" name="entry_id" value={b.id} required defaultChecked={preselect} className="accent-[var(--brand)]" />
                        <span className="font-medium text-ink">{b.description}</span><span className="text-[13px] text-muted">{b.counterpart}</span>
                        <span className="num ml-auto text-[13px] text-muted">vence {dayLabel(b.due_on).slice(0, 5)}</span>
                      </label>
                    ))}
                  </form>
                )}
                <div className="flex flex-wrap items-center gap-3">
                  {edit && bills.length > 0 && <button type="submit" form={approveId} className="inline-flex h-9 items-center rounded-[10px] bg-brand px-4 text-sm font-semibold text-white hover:bg-brand-strong">Dar baixa</button>}
                  <Link href={out.href} className={linkCls}>{out.label}</Link>
                  {edit && (
                    <form action={dismissProof} className="ml-auto">
                      <input type="hidden" name="proof_id" value={p.id} />
                      <ConfirmSubmit confirm="Descartar este comprovante? Nenhuma conta muda, e ele não volta para esta lista." pendingText="Descartando..." className="inline-flex h-9 items-center rounded-[10px] border border-line-strong bg-surface px-4 text-sm font-semibold text-ink hover:bg-surface-muted">{dismissLabel}</ConfirmSubmit>
                    </form>
                  )}
                </div>
              </Card>
            )
          })}
        </div>
      )}

      <h2 className="mb-2 mt-6 text-sm font-semibold text-ink">Últimas baixas automáticas</h2>
      <Card className="overflow-hidden">
        {!settled.length ? <p className="px-5 py-5 text-sm text-muted">Nenhuma baixa automática ainda.</p> : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-surface-muted text-xs text-muted"><tr><th className="px-4 py-2">Pix</th><th className="px-4 py-2">Recebedor</th><th className="px-4 py-2">Conta</th><th className="px-4 py-2 text-right">Valor</th><th className="px-4 py-2">Situação</th></tr></thead>
              <tbody>
                {settled.map(p => {
                  const e = p.entry_id ? entry.get(p.entry_id) : undefined
                  return (
                    <tr key={p.id} className="border-t border-line">
                      <td className="num px-4 py-2.5">{dayLabel(p.paid_on).slice(0, 5)}</td>
                      <td className="px-4 py-2.5 text-ink">{p.payee_name}</td>
                      <td className="px-4 py-2.5 text-ink-soft">{e ? <Link href={entries('todos', e.description, `&historico=${p.entry_id}#l-${p.entry_id}`)} className="underline-offset-2 hover:underline">{e.description}</Link> : '—'}</td>
                      <td className="num whitespace-nowrap px-4 py-2.5 text-right">{brl(String(p.amount))}</td>
                      <td className="px-4 py-2.5">{e?.status === 'settled' ? <Badge tone="received">Baixada</Badge> : <Badge tone="neutral">Desfeita</Badge>}</td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>
      {!edit && pending.length > 0 && <p className="mt-3 text-xs text-muted">Seu perfil vê, mas não decide.</p>}
    </section>
  )
}

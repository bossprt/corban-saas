import Link from 'next/link'
import { NoticeFailed, ReaderSilent } from '@/components/NoticeFailed'
import { proofReaderKey } from '@/lib/finance/proof-reader'
import { readerSilentSince } from '@/lib/finance/proof-screen'
import { Badge, Card, PageHeader } from '@/components/ui'
import { SubmitButton } from '@/components/SubmitButton'
import { can } from '@/lib/access'
import { requireAppContext } from '@/lib/appContext'
import { dayLabel } from '@/lib/finance/labels'
import { formatCnpj, supplierChoices } from '@/lib/finance/proof-screen'
import { isUuid } from '@/lib/team'
import { savePayee, setProofAsking } from './actions'
import { SettingsForm } from './SettingsForm'

type Payee = { id: string; payee_name: string; cnpj: string | null; counterpart: string; is_active: boolean }

const PAGE = '/app/cadastros/recebedores-pix'
const label = 'text-[13px] font-medium text-ink-soft'
const primary = 'h-10 rounded-[10px] bg-brand px-5 text-sm font-semibold text-white hover:bg-brand-strong'

// "Recebedores do Pix": which name on a Pix is which supplier of the payables. Only these receivers ever reach the system.
export default async function PixPayeesPage({ searchParams }: { searchParams: Promise<{ alterar?: string }> }) {
  const { supabase, organization, membership, access } = await requireAppContext()
  if (!can(access, 'financeiro.view')) return <section><PageHeader title="Recebedores do Pix" /><Card className="p-5 text-sm text-ink-soft">Seu perfil não vê o financeiro.</Card></section>
  const edit = can(access, 'financeiro.edit')
  const admin = membership.role === 'admin'
  const sp = await searchParams
  const editing = isUuid(sp.alterar ?? '') ? sp.alterar! : null
  const org = organization.id

  const [{ data: rows }, { data: settings }, { data: banks }, { data: paid }, { data: readerKey }] = await Promise.all([
    supabase.from('fin_payee_links').select('id,payee_name,cnpj,counterpart,is_active').eq('organization_id', org).order('payee_name'),
    supabase.from('fin_proof_settings').select('mode,bank_account_id,telegram_chat_id,notice_failed_at,ask_from').eq('organization_id', org).maybeSingle(),
    supabase.from('fin_bank_accounts').select('id,label').eq('organization_id', org).eq('is_active', true).order('label'),
    supabase.from('fin_entries').select('counterpart').eq('organization_id', org).eq('direction', 'out').eq('source', 'manual')
      .not('counterpart', 'is', null).order('created_at', { ascending: false }).limit(1000),
    proofReaderKey(supabase, org),
  ])
  const payees = (rows ?? []) as Payee[]
  const suppliers = supplierChoices((paid ?? []).map(e => e.counterpart as string | null))

  const fields = (p?: Payee) => (
    <>
      <label className={label}>Nome como sai no Pix<input name="payee_name" required minLength={2} maxLength={120} defaultValue={p?.payee_name} placeholder="Como aparece no e-mail do banco" className="field mt-1.5 w-full" /></label>
      <label className={label}>CNPJ <span className="font-normal text-muted">(se tiver)</span><input name="cnpj" maxLength={18} defaultValue={p?.cnpj ?? ''} placeholder="opcional" className="field mt-1.5 w-full" /></label>
      <label className={label}>Fornecedor nas contas a pagar
        <select name="counterpart" required defaultValue={p?.counterpart ?? ''} className="field mt-1.5 w-full">
          <option value="">Escolher</option>
          {(p && !suppliers.includes(p.counterpart) ? [p.counterpart, ...suppliers] : suppliers).map(s => <option key={s} value={s}>{s}</option>)}
        </select>
      </label>
    </>
  )

  return (
    <section>
      <PageHeader title="Recebedores do Pix" description={settings?.ask_from
        ? 'Diga quem é quem. O Pix de quem não está nesta lista também chega, para o sistema perguntar no Telegram se é da empresa.'
        : 'Diga quem é quem. Só Pix para os nomes desta lista é olhado; os outros nem chegam ao sistema.'}
        actions={<Link href="/app/financeiro/empresa/conferir" className="inline-flex h-10 items-center rounded-[10px] border border-line-strong bg-surface px-4 text-sm text-ink hover:bg-surface-muted">A conferir</Link>} />

      <NoticeFailed at={settings?.notice_failed_at} />
      {settings && <ReaderSilent since={readerSilentSince(readerKey)} />}

      {admin && (
        <Card className="mb-4">
          <p className="border-b border-line px-5 py-3 text-sm font-semibold text-ink">Como funciona <span className="font-normal text-muted">(só o Administrador vê este quadro)</span></p>
          {(banks ?? []).length
            ? <SettingsForm saved={settings?.mode === 'live' ? 'live' : 'rehearsal'} bankId={settings?.bank_account_id ?? ''} chatId={settings?.telegram_chat_id ?? ''} banks={banks ?? []} />
            : <p className="p-5 text-sm text-ink-soft">Primeiro cadastre uma conta bancária em <Link href="/app/financeiro/empresa/contas" className="text-brand underline">Financeiro › Contas bancárias</Link>.</p>}
          {settings && (
            <div className="flex flex-wrap items-center gap-3 border-t border-line px-5 py-4">
              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold text-ink">Perguntar no Telegram {settings.ask_from ? <Badge tone="received">Ligado desde {dayLabel(settings.ask_from).slice(0, 5)}</Badge> : <Badge tone="neutral">Desligado</Badge>}</p>
                <p className="mt-1 text-[13px] text-muted">Quando o sistema não souber o que é um Pix, ele pergunta se é da empresa e lança pelas suas respostas. Só funciona com o número da sua conversa particular com o robô.</p>
              </div>
              <form action={setProofAsking}>
                <input type="hidden" name="on" value={settings.ask_from ? 'no' : 'yes'} />
                <SubmitButton className="h-10 rounded-[10px] border border-line-strong bg-surface px-4 text-sm font-semibold text-ink hover:bg-surface-muted" pendingText="Salvando...">{settings.ask_from ? 'Desligar perguntas' : 'Ligar perguntas'}</SubmitButton>
              </form>
            </div>
          )}
        </Card>
      )}

      {edit && (
        <Card className="mb-4 p-5">
          <p className="mb-3 text-sm font-semibold text-ink">Novo recebedor</p>
          {suppliers.length ? (
            <form action={savePayee} className="grid items-end gap-3 lg:grid-cols-[1.2fr_.8fr_1.2fr_auto]">
              {fields()}
              <SubmitButton className={primary} pendingText="Salvando...">Adicionar</SubmitButton>
            </form>
          ) : <p className="text-sm text-ink-soft">Lance primeiro uma <Link href="/app/financeiro/empresa?novo=1#novo" className="text-brand underline">conta a pagar</Link> com o nome do fornecedor.</p>}
          {suppliers.length > 0 && <p className="mt-2 text-xs text-muted">A lista de fornecedores vem das contas a pagar já lançadas.</p>}
        </Card>
      )}

      <Card className="overflow-hidden">
        {!payees.length ? <p className="px-5 py-6 text-sm text-muted">Nenhum recebedor cadastrado.</p> : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-surface-muted text-xs text-muted"><tr><th className="px-4 py-2">Nome no Pix</th><th className="px-4 py-2">CNPJ</th><th className="px-4 py-2">Fornecedor nas contas a pagar</th><th className="px-4 py-2">Situação</th><th className="px-4 py-2"><span className="sr-only">Ações</span></th></tr></thead>
              <tbody>
                {payees.map(p => edit && editing === p.id ? (
                  <tr key={p.id} className="border-t border-line bg-surface-muted/60"><td colSpan={5} className="px-4 py-3">
                    <form action={savePayee} className="grid items-end gap-3 lg:grid-cols-[1.2fr_.8fr_1.2fr_auto_auto]">
                      <input type="hidden" name="id" value={p.id} /><input type="hidden" name="active" value={String(p.is_active)} />
                      {fields(p)}
                      <SubmitButton className={primary} pendingText="Salvando...">Salvar</SubmitButton>
                      <Link href={PAGE} className="inline-flex h-10 items-center px-2 text-sm text-muted underline">Fechar</Link>
                    </form>
                  </td></tr>
                ) : (
                  <tr key={p.id} className="border-t border-line">
                    <td className="px-4 py-2.5 text-ink">{p.payee_name}</td>
                    <td className="num px-4 py-2.5 text-ink-soft">{formatCnpj(p.cnpj)}</td>
                    <td className="px-4 py-2.5 text-ink-soft">{p.counterpart}</td>
                    <td className="px-4 py-2.5">{p.is_active ? <Badge tone="received">Ativo</Badge> : <Badge tone="neutral">Desativado</Badge>}</td>
                    <td className="px-4 py-2.5">
                      {edit && (
                        <div className="flex justify-end gap-3">
                          <Link href={`${PAGE}?alterar=${p.id}`} className="text-brand underline">Alterar</Link>
                          <form action={savePayee}>
                            <input type="hidden" name="id" value={p.id} /><input type="hidden" name="payee_name" value={p.payee_name} />
                            <input type="hidden" name="cnpj" value={p.cnpj ?? ''} /><input type="hidden" name="counterpart" value={p.counterpart} />
                            <input type="hidden" name="active" value={String(!p.is_active)} />
                            <SubmitButton className="text-brand underline" pendingText="Salvando...">{p.is_active ? 'Desativar' : 'Reativar'}</SubmitButton>
                          </form>
                        </div>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </section>
  )
}

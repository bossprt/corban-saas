import Link from 'next/link'
import { Badge, Card, PageHeader } from '@/components/ui'
import { SubmitButton } from '@/components/SubmitButton'
import { requireAppContext } from '@/lib/appContext'
import { atLeast } from '@/lib/rbac'
import { todaySP } from '@/lib/dates'
import { isUuid } from '@/lib/team'
import { certificateStatus, certificateText } from '@/lib/sellerBankLogins'
import { saveBankLogin } from './actions'
import { RowFilter } from './RowFilter'

type Login = { id: string; seller_id: string; bank_id: string; login: string; certificate_number: string | null; certificate_valid_until: string | null; note: string | null; is_active: boolean }

const PAGE = '/app/cadastros/usuarios-bancos'
const lbl = 'text-[13px] font-medium text-ink-soft'
const primary = 'h-10 rounded-[10px] bg-brand px-5 text-sm font-semibold text-white hover:bg-brand-strong'
const dateBr = (iso: string | null) => (iso ? iso.split('-').reverse().join('/') : '')

// Usuários nos bancos (owner, 15/12/2026, after the 2tech screen): each seller's login at each bank, the certificate
// number and its validity. Supervisor and up. The contract import uses the login of the report to find the seller.
export default async function BankLoginsPage({ searchParams }: { searchParams: Promise<{ alterar?: string; vendedor?: string }> }) {
  const { supabase, organization, membership } = await requireAppContext()
  if (!atLeast(membership.role, 'supervisor')) return <section><PageHeader title="Usuários nos bancos" /><Card className="p-5 text-sm text-ink-soft">Sem permissão.</Card></section>
  const sp = await searchParams
  const editing = isUuid(sp.alterar ?? '') ? sp.alterar! : null
  const preSeller = isUuid(sp.vendedor ?? '') ? sp.vendedor! : ''
  const today = todaySP()

  const [{ data: rows }, { data: banks }, { data: sellers }] = await Promise.all([
    supabase.from('seller_bank_logins').select('id,seller_id,bank_id,login,certificate_number,certificate_valid_until,note,is_active').eq('organization_id', organization.id),
    supabase.from('organization_banks').select('id,name').order('name'),
    supabase.from('commercial_sellers').select('id,name,code,is_active').order('name'),
  ])
  const sellerName = (s: { name: string; code: number | string | null }) => `${s.code ? `${String(s.code).padStart(3, '0')} · ` : ''}${s.name}`
  const sellerOf = new Map((sellers ?? []).map(s => [s.id, sellerName(s)]))
  const bankOf = new Map((banks ?? []).map(b => [b.id, b.name]))
  const logins = ((rows ?? []) as Login[]).sort((a, b) => (sellerOf.get(a.seller_id) ?? '').localeCompare(sellerOf.get(b.seller_id) ?? '', 'pt-BR') || a.login.localeCompare(b.login))
  const activeSellers = (sellers ?? []).filter(s => s.is_active)
  const expiring = logins.filter(l => l.is_active && ['soon', 'expired'].includes(certificateStatus(l.certificate_valid_until, today).kind)).length

  const fields = (l?: Login) => (
    <>
      <label className={lbl}>Vendedor
        <select name="seller_id" required defaultValue={l?.seller_id ?? preSeller} className="field mt-1.5 w-full">
          <option value="">Escolher</option>
          {(l && !activeSellers.some(s => s.id === l.seller_id) ? [...activeSellers, ...(sellers ?? []).filter(s => s.id === l.seller_id)] : activeSellers).map(s => <option key={s.id} value={s.id}>{sellerName(s)}</option>)}
        </select>
      </label>
      <label className={lbl}>Banco
        <select name="bank_id" required defaultValue={l?.bank_id ?? ''} className="field mt-1.5 w-full"><option value="">Escolher</option>{(banks ?? []).map(b => <option key={b.id} value={b.id}>{b.name}</option>)}</select>
      </label>
      <label className={lbl}>Usuário no banco (login ou CPF)<input name="login" required maxLength={80} defaultValue={l?.login} autoComplete="off" className="field mt-1.5 w-full" /></label>
      <label className={lbl}>Nº do certificado <span className="font-normal text-muted">(opcional)</span><input name="certificate_number" maxLength={60} defaultValue={l?.certificate_number ?? ''} autoComplete="off" className="field mt-1.5 w-full" /></label>
      <label className={lbl}>Validade do certificado<input type="date" name="certificate_valid_until" defaultValue={l?.certificate_valid_until ?? ''} className="field mt-1.5 w-full" /></label>
      <label className={`${lbl} sm:col-span-2 lg:col-span-1`}>Observação <span className="font-normal text-muted">(opcional)</span><input name="note" maxLength={300} defaultValue={l?.note ?? ''} className="field mt-1.5 w-full" /></label>
    </>
  )

  return (
    <section>
      <PageHeader title="Usuários nos bancos" description="O login de cada vendedor em cada banco e o certificado. Na importação de contratos, o login do relatório (Digitador) já preenche o vendedor." />

      <Card className="mb-4 p-5">
        <p className="mb-3 text-sm font-semibold text-ink">Cadastrar usuário</p>
        {!(banks ?? []).length || !activeSellers.length
          ? <p className="text-sm text-ink-soft">Cadastre primeiro os <Link href="/app/comercial/instituicoes" className="text-brand underline">bancos</Link> e os <Link href="/app/cadastros/vendedores" className="text-brand underline">vendedores</Link>.</p>
          : <form action={saveBankLogin} className="grid items-end gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {fields()}
              <div><SubmitButton className={primary} pendingText="Salvando...">Cadastrar</SubmitButton></div>
            </form>}
      </Card>

      {expiring > 0 && <p role="status" className="mb-4 rounded-[10px] border border-[#FCD34D] bg-[#FFFBEB] px-4 py-3 text-sm text-[#92400E]">{expiring} certificado{expiring === 1 ? '' : 's'} vencido{expiring === 1 ? '' : 's'} ou vencendo nos próximos 30 dias.</p>}

      <Card className="overflow-hidden">
        <RowFilter tableId="logins" banks={banks ?? []} sellers={(sellers ?? []).map(s => ({ id: s.id, name: sellerName(s) }))} />
        {!logins.length ? <p className="border-t border-line px-5 py-6 text-sm text-muted">Nenhum usuário cadastrado.</p> : (
          <div className="overflow-x-auto border-t border-line">
            <table id="logins" className="w-full min-w-[860px] text-left text-sm">
              <thead className="bg-surface-muted text-xs text-muted"><tr>
                <th className="px-4 py-2 font-medium">Vendedor</th><th className="px-4 py-2 font-medium">Banco</th><th className="px-4 py-2 font-medium">Usuário</th>
                <th className="px-4 py-2 font-medium">Certificado</th><th className="px-4 py-2 font-medium">Observação</th><th className="px-4 py-2 font-medium">Situação</th><th className="px-4 py-2"><span className="sr-only">Ações</span></th>
              </tr></thead>
              <tbody>
                {logins.map(l => {
                  const data = { 'data-row': '1', 'data-login': l.login, 'data-digits': l.login.replace(/\D/g, ''), 'data-bank': l.bank_id, 'data-seller': l.seller_id, 'data-note': l.note ?? '', 'data-active': l.is_active ? '1' : '0' }
                  const cert = certificateStatus(l.certificate_valid_until, today)
                  if (editing === l.id) return (
                    <tr key={l.id} {...data} className="border-t border-line bg-surface-muted/60"><td colSpan={7} className="px-4 py-3">
                      <form action={saveBankLogin} className="grid items-end gap-3 sm:grid-cols-2 lg:grid-cols-3">
                        <input type="hidden" name="id" value={l.id} /><input type="hidden" name="active" value={String(l.is_active)} />
                        {fields(l)}
                        <div className="flex items-center gap-2"><SubmitButton className={primary} pendingText="Salvando...">Salvar</SubmitButton><Link href={PAGE} className="px-2 text-sm text-muted underline">Fechar</Link></div>
                      </form>
                    </td></tr>
                  )
                  return (
                    <tr key={l.id} {...data} hidden={!l.is_active} className="border-t border-line">
                      <td className="px-4 py-2.5 text-ink">{sellerOf.get(l.seller_id) ?? '—'}</td>
                      <td className="px-4 py-2.5 text-ink-soft">{bankOf.get(l.bank_id) ?? '—'}</td>
                      <td className="px-4 py-2.5 font-mono text-[13px] text-ink">{l.login}</td>
                      <td className="px-4 py-2.5 text-ink-soft">
                        {l.certificate_number && <span className="block font-mono text-[13px]">{l.certificate_number}</span>}
                        {l.certificate_valid_until && <span className="block text-xs text-muted">até {dateBr(l.certificate_valid_until)}</span>}
                        {(cert.kind === 'soon' || cert.kind === 'expired') && <Badge tone={cert.kind === 'expired' ? 'reversed' : 'pending'}>{certificateText(l.certificate_valid_until, today)}</Badge>}
                        {!l.certificate_number && !l.certificate_valid_until && '—'}
                      </td>
                      <td className="px-4 py-2.5 text-ink-soft">{l.note ?? ''}</td>
                      <td className="px-4 py-2.5">{l.is_active ? <Badge tone="received">Ativo</Badge> : <Badge tone="neutral">Desativado</Badge>}</td>
                      <td className="px-4 py-2.5">
                        <div className="flex justify-end gap-3">
                          <Link href={`${PAGE}?alterar=${l.id}`} className="text-brand underline">Alterar</Link>
                          <form action={saveBankLogin}>
                            <input type="hidden" name="id" value={l.id} /><input type="hidden" name="seller_id" value={l.seller_id} /><input type="hidden" name="bank_id" value={l.bank_id} />
                            <input type="hidden" name="login" value={l.login} /><input type="hidden" name="certificate_number" value={l.certificate_number ?? ''} />
                            <input type="hidden" name="certificate_valid_until" value={l.certificate_valid_until ?? ''} /><input type="hidden" name="note" value={l.note ?? ''} />
                            <input type="hidden" name="active" value={String(!l.is_active)} />
                            <SubmitButton className="text-brand underline" pendingText="Salvando...">{l.is_active ? 'Desativar' : 'Reativar'}</SubmitButton>
                          </form>
                        </div>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </section>
  )
}

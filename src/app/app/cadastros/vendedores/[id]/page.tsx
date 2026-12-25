import { openAccount } from '../../../repasse/actions'
import Link from 'next/link'
import { ConfirmSubmit } from '@/components/ConfirmSubmit'
import { notFound } from 'next/navigation'
import { ArrowLeft } from 'lucide-react'
import { Badge, Card, CardHeader, PageHeader } from '@/components/ui'
import { SubmitButton } from '@/components/SubmitButton'
import { can } from '@/lib/access'
import { requireAppContext } from '@/lib/appContext'
import { atLeast } from '@/lib/rbac'
import { CATEGORY_LABEL, originText, sellerCode } from '@/lib/sellers'
import { isUuid } from '@/lib/team'
import { todaySP } from '@/lib/dates'
import { certificateStatus, certificateText } from '@/lib/sellerBankLogins'
import { createSellerPortalAccess, linkSellerUser, saveSeller, setSellerActive } from '../actions'
import { memberEmails } from '@/lib/team.server'
import { PasswordPair } from '@/components/PasswordPair'
import { SellerForm, type SellerValues } from '../SellerForm'
import type { SellerAccount, SellerContact } from '../SellerRows'

// The seller file is the registration form ("novo" registers a new seller), plus portal access and activation.
type SignupPayload = { name?: string; tax_id?: string; category?: string; profile?: Record<string, string>; accounts?: Record<string, unknown>[]; contacts?: SellerContact[] }

export default async function SellerPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ pedido?: string; unidade?: string }> }) {
  const { id } = await params
  const { pedido, unidade } = await searchParams
  const isNew = id === 'novo'
  if (!isNew && !isUuid(id)) notFound()
  const { supabase, membership, organization, access } = await requireAppContext()
  if (!atLeast(membership.role, 'supervisor')) return <section><PageHeader title="Vendedor" /><Card className="p-5 text-sm text-ink-soft">Sem permissão.</Card></section>
  const canEdit = atLeast(membership.role, 'manager')
  if (isNew && !canEdit) return <section><PageHeader title="Novo vendedor" /><Card className="p-5 text-sm text-ink-soft">Seu papel não cadastra vendedores.</Card></section>
  // Bank data: admin, manager and finance (the database enforces the same).
  const canSeeBank = canEdit || can(access, 'financeiro.view')

  const [{ data: groups }, { data: branches }, seller, profile, accounts, contacts, bankLogins] = await Promise.all([
    supabase.from('commission_groups').select('id,name,is_active').order('sort_order').order('name'),
    supabase.from('organization_branches').select('id,name,branch_type').eq('organization_id', membership.organization_id).eq('is_active', true).order('name'),
    isNew ? Promise.resolve({ data: null }) : supabase.from('commercial_sellers').select('id,code,name,tax_id,seller_category,commission_group_id,branch_id,is_active,user_id,origin,imported_at,commission_payment_frequency,receives_deferred,is_internal').eq('organization_id', membership.organization_id).eq('id', id).maybeSingle(),
    isNew ? Promise.resolve({ data: null }) : supabase.from('seller_profiles').select('*').eq('seller_id', id).maybeSingle(),
    isNew || !canSeeBank ? Promise.resolve({ data: [] }) : supabase.from('seller_bank_accounts')
      .select('id,transfer_method,account_type,bank_code,bank_name,branch,account_number,account_digit,pix_key_type,pix_key,holder_name,holder_document,note,is_primary').eq('organization_id', membership.organization_id)
      .eq('seller_id', id).is('removed_at', null).order('is_primary', { ascending: false }).order('created_at'),
    isNew ? Promise.resolve({ data: [] }) : supabase.from('seller_contacts').select('name,cpf,role,mobile,email').eq('seller_id', id).order('created_at'),
    isNew ? Promise.resolve({ data: [] }) : supabase.from('seller_bank_logins').select('id,login,certificate_number,certificate_valid_until,organization_banks(name)').eq('seller_id', id).eq('is_active', true).order('login'),
  ])
  const s = seller.data
  const payout = s && can(access,'repasse.view')
    ? await supabase.from('payout_accounts').select('id').eq('organization_id', membership.organization_id).eq('seller_id',s.id).eq('organization_id',membership.organization_id).maybeSingle()
    : null
  if (!isNew && !s) notFound()
  const p = (profile.data ?? {}) as Record<string, string | null>
  const values: SellerValues | undefined = s ? {
    id: s.id, code: s.code, name: s.name, tax_id: s.tax_id, is_internal: s.is_internal, seller_category: s.seller_category, commission_group_id: s.commission_group_id, branch_id: s.branch_id,
    commission_payment_frequency: s.commission_payment_frequency, receives_deferred: s.receives_deferred,
    trade_name: p.trade_name ?? null, birth_or_opening_date: p.birth_or_opening_date ?? null, identity_or_registration_number: p.identity_or_registration_number ?? null,
    identity_issuer: p.identity_issuer ?? null, rg_issued_on: p.rg_issued_on ?? null, mother_name: p.mother_name ?? null, father_name: p.father_name ?? null,
    phone: p.phone ?? null, whatsapp: p.whatsapp ?? null, other_phones: p.other_phones ?? null, email: p.email ?? null,
    zip: p.zip ?? null, street: p.street ?? null, number: p.number ?? null, complement: p.complement ?? null, district: p.district ?? null, city: p.city ?? null, state: p.state ?? null,
    business_zip: p.business_zip ?? null, business_street: p.business_street ?? null, business_number: p.business_number ?? null, business_complement: p.business_complement ?? null,
    business_district: p.business_district ?? null, business_city: p.business_city ?? null, business_state: p.business_state ?? null,
  } : undefined
  // A request from the registration link (05/11/2026) opens here as a new seller already filled, with the link's group;
  // saving it approves the request. Bank data is shown only to who may see it (admin and manager open this page).
  const { data: request } = isNew && pedido && isUuid(pedido)
    ? await supabase.from('seller_signup_requests').select('id,commission_group_id,payload').eq('id', pedido).eq('status', 'pending').maybeSingle()
    : { data: null }
  // An old "Ver e aprovar" link, or another manager decided first: say so instead of opening a blank new seller.
  if (isNew && pedido && !request) {
    const { data: decided } = isUuid(pedido)
      ? await supabase.from('seller_signup_requests').select('status,seller_id').eq('id', pedido).maybeSingle()
      : { data: null }
    return (
      <section>
        <Link href="/app/cadastros/vendedores" className="mb-3 inline-flex items-center gap-1.5 text-sm text-muted hover:text-ink"><ArrowLeft size={15} aria-hidden />Vendedores</Link>
        <PageHeader title="Cadastro do link" />
        <Card className="p-5 text-sm text-ink-soft">
          {decided ? <>Este pedido já foi decidido: {decided.status === 'approved' ? 'aprovado' : 'recusado'}.</> : 'Pedido não encontrado.'}
          {decided?.seller_id && <> <Link href={`/app/cadastros/vendedores/${decided.seller_id}`} className="text-brand hover:text-brand-strong">Abrir o vendedor</Link>.</>}
        </Card>
      </section>
    )
  }
  const r = (request?.payload ?? null) as SignupPayload | null
  const rp = r?.profile ?? {}
  const prefill: Partial<SellerValues> | undefined = request && r ? {
    name: r.name ?? '', tax_id: r.tax_id ?? null, seller_category: r.category ?? '', commission_group_id: request.commission_group_id,
    trade_name: rp.trade_name || null, birth_or_opening_date: rp.birth_date || null, identity_or_registration_number: rp.rg || null,
    identity_issuer: rp.rg_issuer || null, rg_issued_on: rp.rg_issued_on || null, mother_name: rp.mother_name || null, father_name: rp.father_name || null,
    phone: rp.mobile || null, whatsapp: rp.whatsapp || null, other_phones: rp.other_phones || null, email: rp.email || null,
    zip: rp.zip || null, street: rp.street || null, number: rp.number || null, complement: rp.complement || null, district: rp.district || null, city: rp.city || null, state: rp.state || null,
    business_zip: rp.business_zip || null, business_street: rp.business_street || null, business_number: rp.business_number || null, business_complement: rp.business_complement || null,
    business_district: rp.business_district || null, business_city: rp.business_city || null, business_state: rp.business_state || null,
  } : undefined
  const prefillAccounts: SellerAccount[] = (r?.accounts ?? []).map(a => {
    const t = (k: string) => (typeof a[k] === 'string' && a[k] ? a[k] as string : null)
    return { id: '', transfer_method: t('transfer_method') ?? 'pix', account_type: t('account_type'), bank_code: t('bank_code'), bank_name: t('bank_name'), branch: t('branch'),
      account_number: t('account_number'), account_digit: t('account_digit'), pix_key_type: t('pix_key_type'), pix_key: t('pix_key'),
      holder_name: t('holder_name'), holder_document: t('holder_document'), note: t('note'), is_primary: a.primary === true }
  })
  if (isNew && unidade && !branches?.some(b => b.id === unidade)) return <section><PageHeader title="Novo vendedor" /><Card className="p-5">Unidade indisponível. Volte à lista de filiais e selecione uma unidade ativa.</Card></section>
  const groupOptions = (groups ?? []).filter(g => g.is_active || g.id === s?.commission_group_id).map(g => ({ id: g.id, name: g.name }))
  // Team members with a login (06/10/2026): a seller can be linked to one of them, of any role, instead of a new
  // portal login. Shown to whoever may link (admin, manager).
  type Member = { user_id: string; role: string; organization_roles: { name: string; key: string } | { name: string; key: string }[] | null }
  const [{ data: memberRows }, { data: linkedRows }] = s && canEdit ? await Promise.all([
    supabase.from('organization_memberships').select('user_id,role,organization_roles(name,key)').eq('organization_id', membership.organization_id).eq('status', 'active'),
    supabase.from('commercial_sellers').select('id,user_id').eq('organization_id', membership.organization_id).not('user_id', 'is', null),
  ]) : [{ data: [] }, { data: [] }]
  const members = ((memberRows ?? []) as Member[]).map(m => {
    const r = Array.isArray(m.organization_roles) ? m.organization_roles[0] : m.organization_roles
    return { id: m.user_id, role: r?.name ?? m.role, portal: r?.key === 'corretor' }
  })
  const emailOf = members.length ? await memberEmails(members.map(m => m.id)) : new Map<string, string>()
  const takenBy = new Map(((linkedRows ?? []) as { id: string; user_id: string }[]).map(r => [r.user_id, r.id]))
  const linked = s?.user_id ? members.find(m => m.id === s.user_id) : undefined
  const free = members.filter(m => !m.portal && (!takenBy.has(m.id) || takenBy.get(m.id) === s?.id))
  const sameEmail = p.email ? free.find(m => (emailOf.get(m.id) ?? '').toLowerCase() === (p.email ?? '').toLowerCase()) : undefined
  const missing = s && !s.is_internal ? [!p.phone && 'celular', !p.email && 'e-mail', !(accounts.data ?? []).length && canSeeBank && 'dados para pagamento'].filter(Boolean) : []

  return (
    <section>
      <Link href="/app/cadastros/vendedores" className="mb-3 inline-flex items-center gap-1.5 text-sm text-muted hover:text-ink"><ArrowLeft size={15} aria-hidden />Vendedores</Link>
      <PageHeader
        actions={s && payout && (payout.data ?
          <Link className="inline-flex rounded-lg border border-line px-4 py-2 text-sm font-semibold text-brand" href={'/app/repasse/'+payout.data.id}>Conta corrente</Link>
          : payout.error ? <span role="alert">Conta corrente indisponível</span>
          : s.is_active && (can(access,'repasse.create') || can(access,'repasse.edit')) ?
            <form action={openAccount}>
              <input type="hidden" name="company" value={membership.organization_id} />
              <input type="hidden" name="payee" value={'seller:'+s.id} />
              <SubmitButton className="rounded-lg border border-line px-4 py-2 text-sm text-brand">Abrir conta corrente</SubmitButton>
            </form> : <span className="text-sm text-muted">Sem conta de repasse</span>)}
        title={s ? s.name : request ? 'Aprovar cadastro do link' : 'Novo vendedor'}
        description={s ? (
          <span className="flex flex-wrap items-center gap-2">
            <span className="font-mono">Código {sellerCode(s.code)}</span>
            <span>{CATEGORY_LABEL[s.seller_category] ?? s.seller_category}</span>
            <Badge tone={s.is_active ? 'received' : 'neutral'}>{s.is_active ? 'Ativo' : 'Inativo'}</Badge>
            {s.user_id && <Badge tone="brand">{linked && !linked.portal ? `Usuário da equipe · ${linked.role}` : 'Com acesso ao portal'}</Badge>}
            {originText(s.origin, s.imported_at) && <span className="text-xs">{originText(s.origin, s.imported_at)}</span>}
            {s.is_internal && <Badge tone="neutral">Interno</Badge>}
            {missing.length > 0 && <><Badge tone="pending">Cadastro incompleto</Badge><span className="text-xs">Falta: {missing.join(', ')}.</span></>}
          </span>
        ) : 'O código do vendedor é gerado automaticamente ao cadastrar.'}
      />
      <Card className="p-5">
        {request && <p className="mb-4 rounded-[10px] bg-[#FAEEDA] px-3 py-2 text-sm text-[#854F0B]">Cadastro enviado pelo link. Confira os dados, ajuste o que precisar e clique em Aprovar e cadastrar.</p>}
        <SellerForm key={s ? `${s.id}-${p.updated_at ?? ''}` : request ? request.id : 'novo'} action={saveSeller} seller={values} prefill={prefill} signupId={request?.id}
          accounts={request ? prefillAccounts : (accounts.data ?? []) as SellerAccount[]} contacts={request ? r?.contacts ?? [] : (contacts.data ?? []) as SellerContact[]}
          groups={groupOptions} initialUnit={isNew ? unidade : undefined} companyName={organization.name} branches={branches ?? []} canEdit={canEdit} canSeeBank={canSeeBank} />
      </Card>

      {s && (
        <Card className="mt-4">
          <CardHeader title="Usuários nos bancos" action={<Link href={`/app/cadastros/usuarios-bancos?vendedor=${s.id}`} className="text-sm text-brand underline">Cadastrar ou alterar</Link>} />
          <div className="px-5 pb-5 pt-3 text-sm">
            {!(bankLogins.data ?? []).length ? <p className="text-muted">Nenhum login cadastrado.</p> : (
              <ul className="grid gap-1.5">
                {((bankLogins.data ?? []) as unknown as { id: string; login: string; certificate_number: string | null; certificate_valid_until: string | null; organization_banks: { name: string } | null }[]).map(l => (
                  <li key={l.id} className="flex flex-wrap items-center gap-2 text-ink-soft">
                    <span className="text-ink">{l.organization_banks?.name ?? 'Banco'}</span><span className="font-mono text-[13px] text-ink">{l.login}</span>
                    {l.certificate_number && <span className="text-xs">cert. {l.certificate_number}</span>}
                    {certificateText(l.certificate_valid_until, todaySP()) && <Badge tone={certificateStatus(l.certificate_valid_until, todaySP()).kind === 'expired' ? 'reversed' : 'pending'}>{certificateText(l.certificate_valid_until, todaySP())}</Badge>}
                  </li>
                ))}
              </ul>
            )}
          </div>
        </Card>
      )}

      {s && canEdit && (
        <div className="mt-4 grid gap-4 md:grid-cols-2">
          <Card>
            <CardHeader title="Acesso ao sistema" />
            <div className="px-5 pb-5 pt-3 text-sm">
              {s.user_id && linked && !linked.portal ? (
                <form action={linkSellerUser} className="grid gap-2">
                  <p className="text-ink-soft">Ligado ao usuário da equipe <strong className="text-ink">{emailOf.get(linked.id) ?? 'usuário'}</strong> ({linked.role}). A produção deste vendedor conta como dele; o papel e o que ele vê não mudam.</p>
                  <input type="hidden" name="id" value={s.id} /><input type="hidden" name="user_id" value="" />
                  <SubmitButton pendingText="..." className="h-9 w-fit rounded-[10px] border border-line bg-surface px-3 text-sm text-ink hover:bg-surface-muted">Desfazer ligação</SubmitButton>
                </form>
              ) : s.user_id ? <p className="text-ink-soft">Este vendedor já entra no portal do corretor.</p> : !s.is_active ? <p className="text-muted">Reative o vendedor para dar acesso.</p> : (<>
                {sameEmail && (
                  <form action={linkSellerUser} className="mb-4 grid gap-2 rounded-[10px] border border-[#FCD34D] bg-[#FFFBEB] p-3">
                    <p className="text-[#92400E]">O e-mail deste vendedor já é de um usuário da equipe ({sameEmail.role}). Ligue o vendedor a esse usuário em vez de criar outro login.</p>
                    <input type="hidden" name="id" value={s.id} /><input type="hidden" name="user_id" value={sameEmail.id} />
                    <SubmitButton pendingText="Ligando..." className="h-9 w-fit rounded-[10px] bg-brand px-3 text-sm font-semibold text-white hover:bg-brand-strong">Ligar a {emailOf.get(sameEmail.id)}</SubmitButton>
                  </form>
                )}
                {free.length > 0 && (
                  <form action={linkSellerUser} className="mb-4 flex flex-wrap items-end gap-2">
                    <input type="hidden" name="id" value={s.id} />
                    <label className="text-xs text-muted">Ligar a um usuário da equipe
                      <select name="user_id" required defaultValue="" className="field mt-1 block w-72">
                        <option value="" disabled>Escolha</option>
                        {free.map(m => <option key={m.id} value={m.id}>{emailOf.get(m.id) ?? 'usuário'} · {m.role}</option>)}
                      </select>
                    </label>
                    <SubmitButton pendingText="Ligando..." className="h-10 rounded-[10px] border border-line-strong bg-surface px-4 text-sm text-ink hover:bg-surface-muted">Ligar</SubmitButton>
                  </form>
                )}
                <p className="mb-2 text-xs font-medium text-ink-soft">Ou crie um acesso novo ao portal do corretor:</p>
                <form action={createSellerPortalAccess} className="flex flex-wrap items-end gap-2">
                  <input type="hidden" name="id" value={s.id} />
                  <label className="text-xs text-muted">E-mail do corretor<input required name="email" type="email" defaultValue={p.email ?? ''} className="field mt-1 block w-72" /></label>
                  <PasswordPair idPrefix="portal" />
                  <label className="flex h-10 items-center gap-1.5 text-xs text-muted"><input type="checkbox" name="must_change" className="accent-[var(--brand)]" />Pedir nova senha no primeiro acesso</label>
                  <SubmitButton pendingText="Criando..." className="h-10 rounded-[10px] bg-brand px-4 text-sm font-semibold text-white hover:bg-brand-strong">Criar acesso</SubmitButton>
                </form>
              </>)}
              <p className="mt-2 text-xs text-muted">Entra com o papel Corretor: vê só as propostas e o extrato dele.</p>
            </div>
          </Card>
          <Card>
            <CardHeader title="Situação" />
            <form action={setSellerActive} className="flex items-center justify-between gap-3 px-5 pb-5 pt-3 text-sm">
              <span className="text-ink-soft">{s.is_active ? 'Ativo: aparece nas propostas e recebe comissão.' : 'Inativo: não aparece em propostas novas.'}</span>
              <input type="hidden" name="id" value={s.id} />
              <input type="hidden" name="active" value={s.is_active ? 'false' : 'true'} />
              {s.is_active
                ? <ConfirmSubmit confirm={`Inativar ${s.name}? Ele deixa de aparecer em propostas novas; dá para reativar depois.`} className="h-9 rounded-[10px] border border-line bg-surface px-3 text-sm text-ink hover:bg-surface-muted">Inativar</ConfirmSubmit>
                : <SubmitButton className="h-9 rounded-[10px] border border-line bg-surface px-3 text-sm text-ink hover:bg-surface-muted">Reativar</SubmitButton>}
            </form>
          </Card>
        </div>
      )}
    </section>
  )
}

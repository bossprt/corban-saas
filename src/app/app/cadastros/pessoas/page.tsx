import Link from 'next/link'
import { Card, PageHeader } from '@/components/ui'
import { requireAppContext } from '@/lib/appContext'
import { can } from '@/lib/access'
import { isUuid } from '@/lib/team'
import { savePerson } from './actions'

const path = '/app/cadastros/pessoas'
const roles = { supplier: 'Fornecedor', employee: 'Funcionário', client: 'Cliente', seller: 'Vendedor' }
const feedback: Record<string, string> = {
  ok: 'Dados salvos.', denied: 'Confira a empresa ativa e suas permissões.',
  document: 'Confira o CPF ou CNPJ informado.', duplicate: 'Já existe um vínculo, documento ou conta com esses dados. Confira o cadastro existente.',
  choose_primary: 'Defina outra conta principal antes de inativar esta.',
  seller_document: 'O documento difere do cadastro do vendedor.',
  linked_role: 'Preserve o documento, o vendedor vinculado e as funções com contas ativas.',
  invalid_account: 'Informe Pix ou banco, agência e conta. Para terceiros, informe nome e documento juntos.',
  stale_person: 'Cadastro alterado em outra sessão. Confira os dados atualizados.',
  invalid: 'Não foi possível salvar. Confira os campos, as funções e a empresa ativa.',
}
const button = 'rounded-lg bg-brand px-4 py-2 text-sm font-semibold text-white'
const line = 'flex flex-wrap items-center gap-3'
const grid = 'mt-3 grid gap-3 text-sm sm:grid-cols-2'
type Person = { id: string; name: string; document: string | null; roles: string[]; seller_id: string | null; updated_at: string }

export default async function People({ searchParams }: { searchParams: Promise<{ person?: string; result?: string; q?: string }> }) {
  const { supabase, membership, organization, access } = await requireAppContext()
  if (!can(access, 'financeiro.view')) return <Card>Sem acesso ao financeiro.</Card>
  const edit = can(access, 'financeiro.edit')
  const org = membership.organization_id
  const { person, result, q } = await searchParams
  const save = savePerson.bind(null, org)
  const creating = person === 'nova'
  const [list, sellers, selected] = await Promise.all([
    supabase.from('fin_people').select('id,name,roles').eq('organization_id', org).ilike('name', '%' + (q ?? '').slice(0, 100) + '%').order('name').limit(100),
    supabase.from('commercial_sellers').select('id,name,code,is_active').eq('organization_id', org).order('name'),
    person && isUuid(person) ? supabase.from('fin_people').select('id,name,document,roles,seller_id,updated_at').eq('organization_id', org).eq('id',person).maybeSingle() : null,
  ])
  if (list.error || sellers.error || selected?.error) return <Card role="alert">Cadastro indisponível. Confira as permissões e a versão do banco.</Card>
  const p = selected?.data as Person | undefined
  const [accounts, existing, history] = await Promise.all([
    p ? supabase.from('fin_person_accounts').select('id,purpose,holder_name,pix_key,bank,agency,account_no,is_primary').eq('organization_id', org).eq('person_id',p.id).eq('active',true).order('is_primary',{ascending:false}) : null,
    p?.seller_id ? supabase.from('seller_bank_accounts').select('id,holder_name,pix_key,bank_name,account_number,is_primary').eq('organization_id', org).eq('seller_id',p.seller_id).is('removed_at',null) : null,
    p ? supabase.from('fin_entries').select('id,description,due_on,status').eq('organization_id', org).eq('counterpart',p.name).eq('source','manual').order('due_on',{ascending:false}).limit(10) : null,
  ])
  const hidden = p && <><input type="hidden" name="person" value={p.id} /><input type="hidden" name="version" value={p.updated_at} /></>
  const purposes = ['supplier','employee'].filter(k => p?.roles.includes(k))
  const title = (key: string) => roles[key as keyof typeof roles]
  const message = result && Object.hasOwn(feedback, result) ? feedback[result] : null
  return <section>
    <PageHeader title="Pessoas e fornecedores" description={organization.name} />
    {message && <p role="status" className="mb-3 rounded-lg bg-surface-muted p-3">{message}</p>}
    <div className="grid gap-4 lg:grid-cols-[minmax(240px,1fr)_2fr]">
      <Card className="self-start p-4">
        {edit && <Link href={path+'?person=nova'} className="font-semibold text-brand">+ Cadastrar pessoa</Link>}
        <form className="my-3 flex gap-2"><input className="field min-w-0" name="q" aria-label="Nome" placeholder="Buscar por nome" defaultValue={q} /><button>Buscar</button></form>
        {list.data?.map(row => <Link key={row.id} className="block border-t border-line py-3 text-sm hover:text-brand" href={path+'?person='+row.id}>
          <strong>{row.name}</strong><span className="block text-ink-soft">{(row.roles as string[]).map(title).join(' · ')}</span>
        </Link>)}
        {!list.data?.length && <p>Nenhuma pessoa encontrada.</p>}
        {list.data?.length === 100 && <p>Primeiros 100 resultados. Refine a busca.</p>}
      </Card>
      <div className="space-y-4">
        {!p && !creating && <Card className="p-5">{person ? 'Pessoa indisponível.' : 'Selecione uma pessoa para conferir vínculos e contas.'}</Card>}
        {(p || (creating && edit)) && <Card className="p-5">
          <h2 className="font-semibold">{p?.name ?? 'Nova pessoa'}</h2>

          <form action={save} key={p?.updated_at ?? 'new'}>
            {hidden}<input type="hidden" name="operation" value="profile" />
            <fieldset disabled={!edit} className={grid}>
              <label>Nome ou razão social<input required name="name" minLength={2} maxLength={120} className="field" defaultValue={p?.name} /></label>
              <label>CPF ou CNPJ (opcional)<input name="document" readOnly={!!p?.document} className="field" defaultValue={p?.document ?? ''} /></label>
              <div className="sm:col-span-2">
                <p className="mb-2 font-medium">Funções financeiras</p>
                <div className={line}>{['supplier','employee','client'].map(k => <label key={k}>
                  <input type="checkbox" name="roles" value={k} defaultChecked={p ? p.roles.includes(k) : k==='supplier'} /> {title(k)}
                </label>)}</div>
              </div>
              <label className="sm:col-span-2">Vendedor vinculado
                <select className="field" name="seller" defaultValue={p?.seller_id ?? ''} disabled={!!p?.seller_id}>
                  <option value="">Sem vínculo de vendedor</option>
                  {sellers.data?.filter(s => s.is_active || s.id===p?.seller_id).map(s => <option key={s.id} value={s.id}>{s.code} · {s.name}</option>)}
                </select>
                {p?.seller_id && <input type="hidden" name="seller" value={p.seller_id} />}
              </label>
              {edit && <button className={button}>Salvar cadastro</button>}
            </fieldset>
          </form>
        </Card>}
        {p && <Card className="p-5">
          <h2 className="font-semibold">Contas e favorecidos</h2>
          <p className="mt-1 text-sm text-ink-soft">A principal é a preferência de pagamento de cada função. A conferência considera também as demais contas ativas.</p>
          {accounts?.error || existing?.error ? <p role="alert">Não foi possível consultar as contas.</p> : <>
            {existing?.data?.map(a => <p key={a.id} className="mt-3 text-sm">Comissão · {a.holder_name || 'Própria'} · {a.bank_name} · final {(a.pix_key || a.account_number || '').slice(-4)} {a.is_primary && ' · Principal'}</p>)}
            {p.seller_id && <Link href={'/app/cadastros/vendedores/'+p.seller_id} className="text-sm text-brand">Ver contas de comissão no vendedor</Link>}
            {accounts?.data?.map(a => <div key={a.id} className="mt-3 border-t border-line pt-3 text-sm">
              <strong>{title(a.purpose)} · {a.holder_name || 'Própria'} {a.is_primary && ' · Principal'}</strong>
              <details><summary className="cursor-pointer">Dados da conta · final {(a.pix_key || a.account_no || '').slice(-4)}</summary>
                {a.pix_key && <p className="break-all">Pix · {a.pix_key}</p>}
                {a.bank && <p>{a.bank} · Ag. {a.agency} · Conta {a.account_no}</p>}
              </details>
              {edit && <form action={save} className={line}>{hidden}<input type="hidden" name="account" value={a.id} />
                {!a.is_primary && <button className="text-brand" name="operation" value="primary">Definir como principal</button>}
                <button className="text-ink-soft" name="operation" value="retire">Inativar conta</button>
              </form>}
            </div>)}
            {edit && purposes.length>0 && <details className="mt-4" key={p.updated_at}>
              <summary className="cursor-pointer font-semibold text-brand">+ Adicionar conta</summary>
              <form action={save} className={grid}>
                {hidden}<input type="hidden" name="operation" value="add" />
                <label>Finalidade<select className="field" name="purpose">{purposes.map(k => <option key={k} value={k}>{title(k)}</option>)}</select></label>
                <label>Chave Pix<input className="field" name="pix" maxLength={150} /></label>
                <label>Banco<input className="field" name="bank" maxLength={80} /></label>
                <label>Agência<input className="field" name="agency" maxLength={20} /></label>
                <label>Conta com dígito<input className="field" name="number" maxLength={32} /></label>
                <label className="self-end"><input type="checkbox" name="primary" /> Principal para esta finalidade</label>
                <p className="sm:col-span-2">Se o titular for outra pessoa ou empresa, preencha os dois campos abaixo.</p>
                <label>Nome do favorecido<input className="field" name="holder" maxLength={160} /></label>
                <label>CPF ou CNPJ do favorecido<input className="field" name="document" /></label>
                <button className={button}>Salvar conta</button>
              </form>
            </details>}
          </>}
        </Card>}
        {p && <Card className="p-5">
          <h2 className="font-semibold">Lançamentos com o mesmo nome</h2>
          <p className="text-sm text-ink-soft">Até 10 lançamentos manuais por vencimento. A coincidência de nome não confirma identidade.</p>
          {history?.error ? <p role="alert">Histórico indisponível.</p> : history?.data?.length ? (
            <ul className="mt-2 divide-y divide-line">{history.data.map(e => <li key={e.id} className="py-2 text-sm">
              {e.due_on.split('-').reverse().join('/')} · {e.description} · {e.status === 'settled' ? 'Baixado' : e.status === 'open' ? 'Em aberto' : 'Cancelado'}
            </li>)}</ul>
          ) : <p className="mt-2 text-sm">Nenhum lançamento com esse nome.</p>}
        </Card>}
      </div>
    </div>
  </section>
}

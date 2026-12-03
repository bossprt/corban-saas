import { Card, CardHeader, PageHeader } from '@/components/ui'
import { SubmitButton } from '@/components/SubmitButton'
import { requireAppContext } from '@/lib/appContext'
import { ROLE_LABEL } from '@/lib/team'
import { saveAssistantMember, saveAssistantOrg } from './actions'

const ERRORS: Record<string, string> = {
  permissao: 'Somente o administrador da empresa altera o assistente.',
  teto: 'O limite da empresa vai de 0 a 50.000 créditos por mês.',
  limite: 'O limite por usuário vai de 0 a 50.000 créditos por mês.',
  salvar: 'Não foi possível salvar. Nada foi alterado.',
}

type Member = { user_id: string; email: string; full_name: string | null; role: string; enabled: boolean; monthly_limit: number; used_month: number }

// AI assistant of the company (ADR-0074): the admin turns it on, sets the company's monthly cap and chooses who may use it,
// each with a monthly credit limit. 1 crédito = US$ 0,001 of AI cost.
export default async function AssistantSettingsPage({ searchParams }: { searchParams: Promise<{ ok?: string; erro?: string }> }) {
  const { membership, organization, supabase } = await requireAppContext()
  const sp = await searchParams
  if (membership.role !== 'admin') return (
    <section>
      <PageHeader title="Assistente de IA" />
      <Card role="alert" className="p-5 text-sm text-ink-soft">Somente o administrador da empresa acessa esta tela.</Card>
    </section>
  )
  const [{ data: settings }, { data: members }] = await Promise.all([
    supabase.rpc('ai_assistant_org_settings', { p_org: organization.id }),
    supabase.rpc('ai_assistant_members_list', { p_org: organization.id }),
  ])
  const s = (settings ?? { enabled: false, monthly_cap: 20000, org_used: 0 }) as { enabled: boolean; monthly_cap: number; org_used: number }
  const list = (Array.isArray(members) ? members : []) as Member[]
  return (
    <section className="space-y-4">
      <PageHeader title="Assistente de IA" description="Quem pode usar o assistente nesta empresa e quanto cada um pode gastar por mês. Nesta etapa ele só consulta." />
      {sp.ok && <Card role="status" className="p-4 text-sm text-ink">Salvo.</Card>}
      {sp.erro && <Card role="alert" className="p-4 text-sm text-ink">{ERRORS[sp.erro] ?? ERRORS.salvar}</Card>}

      <Card>
        <CardHeader title="Empresa" />
        <form action={saveAssistantOrg} className="flex flex-wrap items-end gap-4 px-5 pb-5 pt-3 text-sm">
          <label className="flex items-center gap-2"><input type="checkbox" name="enabled" defaultChecked={s.enabled} />Assistente ligado nesta empresa</label>
          <label className="flex flex-col gap-1">Limite da empresa por mês (créditos)
            <input name="monthly_cap" type="number" min={0} max={50000} step={1} defaultValue={s.monthly_cap} className="field w-36" />
          </label>
          <span className="text-ink-soft">Usado no mês: <b className="num">{s.org_used}</b></span>
          <SubmitButton pendingText="Salvando..." className="h-9 rounded-[10px] bg-brand px-4 font-medium text-white">Salvar</SubmitButton>
        </form>
      </Card>

      <Card>
        <CardHeader title="Usuários" />
        <p className="px-5 pt-1 text-xs text-ink-soft">Só a equipe da empresa (administrador, gerente e supervisor). Vendedores e corretores externos não usam o assistente. Desligado por padrão; o administrador também precisa se liberar aqui.</p>
        <ul className="mt-3">
          {list.map(m => (
            <li key={m.user_id} className="border-t border-line px-5 py-3 text-sm">
              <form action={saveAssistantMember} className="flex flex-wrap items-center gap-3">
                <input type="hidden" name="user_id" value={m.user_id} />
                <span className="min-w-56 flex-1">
                  <span className="font-semibold text-ink">{m.full_name ?? m.email}</span>
                  <span className="block text-xs text-ink-soft">{ROLE_LABEL[m.role] ?? m.role}{m.full_name ? ` · ${m.email}` : ''}</span>
                </span>
                <label className="flex items-center gap-2"><input type="checkbox" name="enabled" defaultChecked={m.enabled} />Pode usar</label>
                <label className="flex items-center gap-2">Limite/mês
                  <input name="monthly_limit" type="number" min={0} max={50000} step={1} defaultValue={m.monthly_limit} className="field w-24" aria-label={`Limite mensal de ${m.email}`} />
                </label>
                <span className="num min-w-24 text-ink-soft">Usado: {m.used_month}</span>
                <SubmitButton pendingText="Salvando..." className="h-9 rounded-[10px] border border-line px-3 font-medium text-ink-soft hover:bg-surface-muted">Salvar</SubmitButton>
              </form>
            </li>
          ))}
        </ul>
      </Card>
    </section>
  )
}

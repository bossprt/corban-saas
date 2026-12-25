import Link from 'next/link'
import { Card, CardHeader } from '@/components/ui'
import { requireAppContext } from '@/lib/appContext'
import { canManageTeam } from '@/lib/rbac'
import { can } from '@/lib/access'
import { BranchEditor } from './BranchEditor'

export async function CompanyUnits() {
  const { supabase, membership, organization, access } = await requireAppContext()
  if (!canManageTeam(membership.role)) return <Card role="alert" className="p-5">Acesso restrito à administração e gerência.</Card>
  const units = await supabase.from('organization_branches').select('id,name,code,branch_type,updated_at').eq('organization_id', membership.organization_id).eq('is_active', true).order('branch_type', { ascending: false }).order('name')
  return (
    <Card className="mt-4">
      <CardHeader title="Matriz e filiais" />
      <p className="mt-2 text-sm font-semibold text-ink">{organization.name}</p>
      {units.error ? <p role="alert">Não foi possível carregar as unidades.</p> : units.data?.length ? (
        <ul className="mt-3 divide-y divide-line">
          {units.data.map(unit => <li key={unit.id} className="flex flex-wrap items-center justify-between gap-3 py-3 text-sm">
            <div>
              <span className="font-semibold">{unit.name}</span>
              <span className="ml-2 text-ink-soft">{unit.code}</span>
              <span className="ml-2 rounded-lg bg-surface-muted px-2 py-1 text-xs">{unit.branch_type === 'matrix' ? 'Matriz' : 'Filial'}</span>
            </div>
            <div className="flex flex-wrap items-center gap-4">
              <Link className="font-semibold text-brand hover:underline" href={`/app/cadastros/vendedores?unidade=${unit.id}`}>Ver vendedores</Link>
              <Link className="font-semibold text-brand hover:underline" href={`/app/cadastros/vendedores/novo?unidade=${unit.id}`}>Novo vendedor</Link>
              {unit.branch_type === 'branch' && can(access, 'configuracoes.edit') &&
                <BranchEditor company={membership.organization_id} unit={unit} />}
            </div>
          </li>)}
        </ul>
      ) : <p>Nenhuma unidade ativa.</p>}
      {!units.error && can(access, 'configuracoes.create') && <div className="mt-3">
        <BranchEditor company={membership.organization_id} />
      </div>}
    </Card>
  )
}

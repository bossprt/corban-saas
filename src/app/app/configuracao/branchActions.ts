'use server'

import { revalidatePath } from 'next/cache'
import { requireAppContext } from '@/lib/appContext'
import { canManageTeam } from '@/lib/rbac'
import { can } from '@/lib/access'
import { branchFields } from '@/lib/branches'
import { isUuid } from '@/lib/team'

export async function saveBranch(company: string, target: { id: string; updated_at: string } | null,
  form: FormData): Promise<{ error?: string; success?: string }> {
  const { supabase, membership, user, access } = await requireAppContext()
  const org = membership.organization_id
  if (company !== org || !canManageTeam(membership.role) || !can(access, target ? 'configuracoes.edit' : 'configuracoes.create')) {
    return { error: 'Confira a empresa ativa e sua permissão para gerenciar filiais.' }
  }
  if (target && (!isUuid(target.id) || !target.updated_at)) return { error: 'Reabra a filial antes de editar.' }
  const { fields, error } = branchFields(form.get('name'), form.get('code'))
  if (!fields) return { error }
  const table = supabase.from('organization_branches')
  const write = target
    ? table.update({ ...fields, updated_by: user.id, updated_at: new Date().toISOString() })
        .eq('organization_id', org).eq('branch_type', 'branch').eq('is_active', true)
        .eq('id', target.id).eq('updated_at', target.updated_at)
    : table.insert({ ...fields, branch_type: 'branch', organization_id: org, created_by: user.id, updated_by: user.id })
  const result = await write.select('id').maybeSingle()
  if (result.error?.code === '23505') return { error: 'Esse código já está em uso nesta empresa.' }
  if (result.error) return { error: 'Não foi possível salvar a filial. Confira os dados e tente novamente.' }
  if (!result.data) return { error: 'A filial mudou ou ficou indisponível. Atualize a página antes de continuar.' }
  revalidatePath('/app/configuracao')
  revalidatePath('/app/cadastros/filiais')
  revalidatePath('/app/cadastros/vendedores', 'layout')
  return { success: target ? 'Filial atualizada.' : 'Filial cadastrada.' }
}

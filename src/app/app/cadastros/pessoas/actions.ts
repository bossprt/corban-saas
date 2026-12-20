'use server'

import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { requireAppContext } from '@/lib/appContext'
import { can } from '@/lib/access'
import { isUuid } from '@/lib/team'
import { isValidCpf } from '@/lib/cpf'
import { isValidCnpj } from '@/lib/sellers'

const path = '/app/cadastros/pessoas'

export async function savePerson(org: string, f: FormData) {
  const { supabase, membership, access } = await requireAppContext()
  if (org !== membership.organization_id || !can(access, 'financeiro.edit') || !can(access, 'financeiro.view')) redirect(path + '?result=denied')
  const field = (k: string) => String(f.get(k) ?? '').trim()
  const person = field('person')
  const back = (code: string): never => redirect(path + '?result=' + code + (isUuid(person) ? '&person=' + person : ''))
  const document = field('document').replace(/[.\s/-]/g, '')
  if (document && !(/^\d{11}$/.test(document) && isValidCpf(document)) && !(/^\d{14}$/.test(document) && isValidCnpj(document))) back('document')
  const fields = Object.fromEntries(['operation','person','version','name','seller','purpose','account','pix','bank','agency','number','holder','primary'].map(k => [k, field(k)]))
  const roles = f.getAll('roles').map(String)
  if (fields.seller) roles.push('seller')
  const { data, error } = await supabase.rpc('fin_person_save', { p_org: org, p_data: { ...fields, document, roles } })
  if (error || typeof data !== 'string' || !isUuid(data)) {
    if (error?.code === '23505') back('duplicate')
    const known = ['choose_primary','seller_document','linked_role','invalid_account','stale_person']
    return back(known.find(k => k === error?.message) ?? 'invalid')
  }
  revalidatePath(path)
  revalidatePath('/app/financeiro/empresa')
  redirect(path + '?person=' + data + '&result=ok')
}

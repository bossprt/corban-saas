'use server'

import { redirect } from 'next/navigation'
import { revalidatePath } from 'next/cache'
import { requireAppContext } from '@/lib/appContext'
import { atLeast } from '@/lib/rbac'
import { isDay } from '@/lib/contracts/listFilters'
import { classifyDbFeedback, feedbackUrl, type FeedbackCode } from '@/lib/feedback'
import { isUuid } from '@/lib/team'

// Usuários nos bancos (15/12/2026): a seller's login at a bank. Supervisor and up; the database checks the role again
// (RLS) and keeps one active login per bank. Nothing is deleted: "Desativar" keeps the row.
const PAGE = '/app/cadastros/usuarios-bancos'
const text = (f: FormData, k: string, max: number) => String(f.get(k) ?? '').replace(/\s+/g, ' ').trim().slice(0, max)
const back = (code: FeedbackCode): never => { revalidatePath(PAGE); return redirect(feedbackUrl(PAGE, code)) }

export async function saveBankLogin(f: FormData) {
  const { supabase, organization, membership } = await requireAppContext()
  if (!atLeast(membership.role, 'supervisor')) return back('erro:sem_permissao')
  const id = String(f.get('id') ?? '')
  const seller = String(f.get('seller_id') ?? '')
  const bank = String(f.get('bank_id') ?? '')
  const login = text(f, 'login', 80)
  const until = String(f.get('certificate_valid_until') ?? '')
  if (!isUuid(seller) || !isUuid(bank) || !login) return back('erro:usuario_banco_invalido')
  const row = {
    seller_id: seller, bank_id: bank, login,
    certificate_number: text(f, 'certificate_number', 60) || null,
    certificate_valid_until: isDay(until) ? until : null,
    note: text(f, 'note', 300) || null,
    is_active: String(f.get('active') ?? 'true') !== 'false',
  }
  const { error } = isUuid(id)
    ? await supabase.from('seller_bank_logins').update(row).eq('id', id).eq('organization_id', organization.id)
    : await supabase.from('seller_bank_logins').insert({ ...row, organization_id: organization.id })
  if (error) return back(error.code === '23505' ? 'erro:usuario_banco_repetido' : classifyDbFeedback(error))
  return back('ok:usuario_banco_salvo')
}

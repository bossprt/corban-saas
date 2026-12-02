'use server'

import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { requireAppContext } from '@/lib/appContext'
import { isUuid } from '@/lib/team'

// AI assistant settings (ADR-0074). Admin of the company only; the database checks it again (ai_assistant_set_*).
const PAGE = '/app/configuracao/assistente'

function int(v: FormDataEntryValue | null, fallback: number): number | null {
  const s = String(v ?? '').trim()
  if (!s) return fallback
  return /^\d{1,4}$/.test(s) ? Number(s) : null
}

export async function saveAssistantOrg(formData: FormData) {
  const { organization, membership, supabase } = await requireAppContext()
  if (membership.role !== 'admin') redirect(`${PAGE}?erro=permissao`)
  const cap = int(formData.get('monthly_cap'), 20000)
  if (cap === null || cap > 50000) redirect(`${PAGE}?erro=teto`)
  const { error } = await supabase.rpc('ai_assistant_set_org', { p_org: organization.id, p_enabled: formData.get('enabled') === 'on', p_monthly_cap: cap })
  revalidatePath('/app', 'layout')
  redirect(error ? `${PAGE}?erro=salvar` : `${PAGE}?ok=1`)
}

export async function saveAssistantMember(formData: FormData) {
  const { organization, membership, supabase } = await requireAppContext()
  if (membership.role !== 'admin') redirect(`${PAGE}?erro=permissao`)
  const userId = String(formData.get('user_id') ?? '')
  const limit = int(formData.get('monthly_limit'), 500)
  if (!isUuid(userId)) redirect(`${PAGE}?erro=salvar`)
  if (limit === null || limit > 50000) redirect(`${PAGE}?erro=limite`)
  const { error } = await supabase.rpc('ai_assistant_set_member', { p_org: organization.id, p_user: userId, p_enabled: formData.get('enabled') === 'on', p_monthly_limit: limit })
  revalidatePath('/app', 'layout')
  redirect(error ? `${PAGE}?erro=salvar` : `${PAGE}?ok=1`)
}

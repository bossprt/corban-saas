'use server'

import { revalidatePath } from 'next/cache'
import { requireAppContext } from '@/lib/appContext'
import { testValorPortal } from '@/lib/valor-portal.server'
import { createAdminClient } from '@/lib/supabaseAdmin'
import { ensureSystemAccount } from '@/lib/valor-auto.server'

export type ValorCredentialState = { ok?: boolean; message?: string }

// Admin of the company only. Saves the company's portal login (new or replaced) and tests it at once. The password goes
// from the form straight to Vault; it is never returned, logged or put in a URL.
export async function saveValorCredential(_prev: ValorCredentialState, formData: FormData): Promise<ValorCredentialState> {
  const { organization, membership, user } = await requireAppContext()
  if (membership.role !== 'admin') return { ok: false, message: 'Somente o administrador da empresa cadastra o acesso ao portal.' }
  const { data, error } = await createAdminClient().rpc('valor_portal_save_credential', {
    p_actor: user.id, p_org: organization.id, p_login: String(formData.get('login') ?? ''), p_password: String(formData.get('password') ?? ''),
  })
  if (error || typeof data !== 'string') {
    return { ok: false, message: error?.message.includes('valor_portal_invalid_credential')
      ? 'Confira o e-mail de acesso (3 a 120 caracteres) e a senha (4 a 200 caracteres).' : 'Não foi possível salvar. Nada foi alterado.' }
  }
  const r = await testValorPortal(organization.id)
  revalidatePath('/app/configuracao/valor')
  return { ok: r.ok, message: `Salvo. ${r.message}` }
}

export async function testValor() {
  const { organization, membership } = await requireAppContext()
  if (membership.role !== 'admin') return
  await testValorPortal(organization.id)
  revalidatePath('/app/configuracao/valor')
}

// The first day whose operations may be imported (empty clears it). Admin only.
export async function saveValorStartDay(formData: FormData) {
  const { organization, membership, user } = await requireAppContext()
  const day = String(formData.get('import_from') ?? '').trim()
  if (membership.role !== 'admin' || (day && !/^\d{4}-\d{2}-\d{2}$/.test(day))) return
  await createAdminClient().rpc('valor_portal_set_import_from', { p_actor: user.id, p_org: organization.id, p_day: day || null })
  revalidatePath('/app/configuracao/valor')
}

// Forgets a remembered table of the Valor contract search; the next search asks again.
export async function forgetValorLink(formData: FormData) {
  const { organization, membership } = await requireAppContext()
  const key = String(formData.get('key') ?? '')
  if (membership.role !== 'admin' || !key) return
  await createAdminClient().from('valor_links').delete().eq('organization_id', organization.id).eq('kind', 'table').eq('external_key', key)
  revalidatePath('/app/configuracao/valor')
}

// Turns the 3-hour search on or off (admin only). The first time, the company's system account "Sistema — busca
// automática" is created (no password; see src/lib/valor-auto.server.ts).
export async function setValorAuto(formData: FormData) {
  const { organization, membership, user } = await requireAppContext()
  if (membership.role !== 'admin') return
  const on = formData.get('enabled') === '1'
  if (on && !(await ensureSystemAccount(organization.id))) return
  await createAdminClient().rpc('valor_auto_set_enabled', { p_actor: user.id, p_org: organization.id, p_enabled: on })
  revalidatePath('/app/configuracao/valor')
  revalidatePath('/app/propostas')
}

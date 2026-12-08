'use server'

import { redirect } from 'next/navigation'
import { revalidatePath } from 'next/cache'
import { requireAppContext } from '@/lib/appContext'
import { can } from '@/lib/access'
import { classifyDbFeedback, feedbackUrl, type FeedbackCode } from '@/lib/feedback'
import { isUuid } from '@/lib/team'
import { setTelegramWebhook } from '@/lib/telegram.server'

// Who is who on a Pix, and how the automatic settlement works. The database checks permission and role again.
const PAGE = '/app/cadastros/recebedores-pix'
const text = (f: FormData, k: string) => String(f.get(k) ?? '').trim()
const back = (code: FeedbackCode): never => { revalidatePath(PAGE); return redirect(feedbackUrl(PAGE, code)) }
const failure = (e: { message?: string; code?: string }): FeedbackCode => {
  const m = String(e.message ?? '')
  if (m.includes('fin_payee_exists')) return 'erro:pix_recebedor_repetido'
  if (m.includes('fin_proof_private_chat_required')) return 'erro:pix_conversa_particular'
  if (m.includes('fin_proof_chat_required')) return 'erro:pix_sem_grupo'
  if (m.includes('fin_payee_invalid')) return 'erro:pix_recebedor'
  if (m.includes('fin_proof_settings_invalid')) return 'erro:pix_config'
  if (m.includes('fin_bank_account_invalid')) return 'erro:fin_conta_bancaria'
  return classifyDbFeedback(e)
}

export async function savePayee(f: FormData) {
  const { supabase, organization, access } = await requireAppContext()
  if (!can(access, 'financeiro.edit')) return back('erro:sem_permissao')
  const id = text(f, 'id')
  const { error } = await supabase.rpc('fin_save_payee_link', {
    p_org: organization.id, p_id: isUuid(id) ? id : null, p_payee_name: text(f, 'payee_name'), p_cnpj: text(f, 'cnpj'),
    p_counterpart: text(f, 'counterpart'), p_active: text(f, 'active') !== 'false',
  })
  return back(error ? failure(error) : 'ok:pix_recebedor_salvo')
}

export async function saveProofSettings(f: FormData) {
  const { supabase, organization, membership } = await requireAppContext()
  if (membership.role !== 'admin') return back('erro:sem_permissao')
  const bank = text(f, 'bank_account_id')
  if (!isUuid(bank)) return back('erro:fin_conta_bancaria')
  const mode = text(f, 'mode') === 'live' ? 'live' : 'rehearsal'
  if (mode === 'live') {
    // Turning "Valendo" on needs the answer to the question the form asks.
    const { data: current } = await supabase.from('fin_proof_settings').select('mode').eq('organization_id', organization.id).maybeSingle()
    if (current?.mode !== 'live' && text(f, 'confirmed') !== 'yes') return back('erro:pix_confirmar_valendo')
  }
  const { error } = await supabase.rpc('fin_save_proof_settings', {
    p_org: organization.id, p_bank_account: bank, p_mode: mode, p_telegram_chat_id: text(f, 'telegram_chat_id'),
  })
  return back(error ? failure(error) : 'ok:pix_config_salva')
}

// The questions on Telegram. The database checks that the person is the Administrador and that the number is a private
// chat before anything else happens; then Telegram is told where to deliver the answers, and without that they are
// turned off again. The address comes only from the server's own configuration, never from the request.
export async function setProofAsking(f: FormData) {
  const { supabase, organization, membership } = await requireAppContext()
  if (membership.role !== 'admin') return back('erro:sem_permissao')
  const on = text(f, 'on') === 'yes'
  const { error } = await supabase.rpc('fin_set_proof_asking', { p_org: organization.id, p_on: on })
  if (error) return back(failure(error))
  if (!on) return back('ok:pix_perguntas_desligadas')
  const siteUrl = (process.env.NEXT_PUBLIC_SITE_URL ?? '').trim().replace(/\/+$/, '')
  if (!siteUrl.startsWith('https://') || !(await setTelegramWebhook(siteUrl))) {
    await supabase.rpc('fin_set_proof_asking', { p_org: organization.id, p_on: false })
    return back('erro:pix_robo')
  }
  return back('ok:pix_perguntas_ligadas')
}

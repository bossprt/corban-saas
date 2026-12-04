'use server'

import { redirect } from 'next/navigation'
import { revalidatePath } from 'next/cache'
import { requireAppContext } from '@/lib/appContext'
import { can } from '@/lib/access'
import { classifyDbFeedback, feedbackUrl, type FeedbackCode } from '@/lib/feedback'
import { isUuid } from '@/lib/team'

// Pix receipts that were not settled on their own: only a signed-in person with financeiro.edit decides (the database
// checks it again, and which bill may be chosen).
const PAGE = '/app/financeiro/empresa/conferir'
const back = (code: FeedbackCode): never => { revalidatePath('/app/financeiro/empresa', 'layout'); return redirect(feedbackUrl(PAGE, code)) }
const failure = (e: { message?: string; code?: string }): FeedbackCode => {
  const m = String(e.message ?? '')
  if (m.includes('fin_proof_not_pending')) return 'erro:pix_ja_tratado'
  if (m.includes('fin_entry_')) return 'erro:pix_conta'
  if (m.includes('fin_bank_account_invalid')) return 'erro:fin_conta_bancaria'
  return classifyDbFeedback(e)
}

export async function approveProof(f: FormData) {
  const { supabase, access } = await requireAppContext()
  if (!can(access, 'financeiro.edit')) return back('erro:sem_permissao')
  const proof = String(f.get('proof_id') ?? ''), entry = String(f.get('entry_id') ?? '')
  if (!isUuid(proof)) return back('erro:pix_ja_tratado')
  if (!isUuid(entry)) return back('erro:pix_escolha_conta')
  const { error } = await supabase.rpc('fin_approve_proof', { p_proof: proof, p_entry: entry })
  return back(error ? failure(error) : 'ok:pix_baixado')
}

export async function dismissProof(f: FormData) {
  const { supabase, access } = await requireAppContext()
  if (!can(access, 'financeiro.edit')) return back('erro:sem_permissao')
  const proof = String(f.get('proof_id') ?? '')
  if (!isUuid(proof)) return back('erro:pix_ja_tratado')
  const { error } = await supabase.rpc('fin_dismiss_proof', { p_proof: proof })
  return back(error ? failure(error) : 'ok:pix_descartado')
}

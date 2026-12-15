'use server'

import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { can } from '@/lib/access'
import { requireAppContext } from '@/lib/appContext'
import { isUuid } from '@/lib/team'
import { isValidCpf } from '@/lib/cpf'
import { LIST_MAX, adeList } from '@/lib/contracts/listFilters'

export type RecalcResult = { error?: string; ok: number; failed: { id: string; label: string; reason: string }[] }

// Why a contract could not be recalculated, as the screen says it.
const REASON: [RegExp, string][] = [
  [/contract_payout_received/, 'o vendedor já recebeu a comissão deste contrato'],
  [/commission_frozen/, 'contrato recusado ou cancelado'],
  [/proposal_without_seller/, 'o contrato não tem vendedor'],
  [/seller_without_group/, 'o vendedor não tem grupo'],
  [/group_rule_missing/, 'o grupo do vendedor não tem regra de repasse'],
  [/condition_not_found/, 'a tabela não tem linha para o prazo e o valor deste contrato'],
  [/condition_ambiguous/, 'há mais de uma linha da tabela para este contrato (abra o contrato e escolha)'],
  [/calculation_base_missing/, 'a linha da tabela tem % sem base de cálculo'],
  [/payout_exceeds_received/, 'a regra do grupo paga mais do que a empresa recebe'],
  [/not_authorized/, 'sem permissão para este contrato'],
]
const MAX_RECALC = 300

// Recalculates the chosen contracts one by one, through the same database call as "Recalcular" on the contract page
// (owner request 06/10/2026): the current table line, seller and group. Each contract stands alone: one that cannot be
// recalculated is listed with its reason and the others go on. The previous calculation stays as history.
export async function recalcContracts(formData: FormData): Promise<RecalcResult> {
  const { supabase, access } = await requireAppContext()
  if (!can(access, 'propostas.edit') && !can(access, 'financeiro.edit')) return { error: 'Sem permissão para recalcular comissões.', ok: 0, failed: [] }
  const ids = [...new Set(formData.getAll('ids').map(String))].filter(isUuid)
  if (!ids.length) return { error: 'Marque pelo menos um contrato.', ok: 0, failed: [] }
  if (ids.length > MAX_RECALC) return { error: `Marque no máximo ${MAX_RECALC} contratos por vez.`, ok: 0, failed: [] }

  const { data: rows } = await supabase.from('proposals_v2').select('id,external_proposal_id,customer_snapshot').in('id', ids)
  const labelOf = new Map(((rows ?? []) as { id: string; external_proposal_id: string | null; customer_snapshot: { full_name?: string } | null }[])
    .map(r => [r.id, `${r.customer_snapshot?.full_name ?? 'Cliente'}${r.external_proposal_id ? ` · nº ${r.external_proposal_id}` : ''}`]))
  const result: RecalcResult = { ok: 0, failed: [] }
  for (const id of ids) {
    const { error } = await supabase.rpc('calculate_contract_commission', { p_proposal_id: id, p_condition_id: null })
    if (!error) { result.ok++; continue }
    const m = error.message ?? ''
    result.failed.push({ id, label: labelOf.get(id) ?? 'Contrato', reason: REASON.find(([re]) => re.test(m))?.[1] ?? 'não foi possível recalcular' })
  }
  revalidatePath('/app/contratos')
  return result
}

// Busca por lista (15/12/2026): ADEs and CPFs pasted one per line. A CPF never goes in the address, so the CPFs are
// looked up here (RLS: only clients this user sees) and the list opens by client id; the address carries only how many
// CPFs were not found. An entry of the ADE box that is a valid CPF is treated as a CPF for the same reason.
export async function searchContractList(formData: FormData) {
  const { supabase } = await requireAppContext()
  const cpfs: string[] = []
  const addCpf = (v: string) => { if (isValidCpf(v) && !cpfs.includes(v) && cpfs.length < LIST_MAX) cpfs.push(v) }
  for (const part of String(formData.get('cpfs') ?? '').split(/[\n,;]+/)) addCpf(part.replace(/\D/g, ''))
  const ades = adeList(String(formData.get('ades') ?? '')).filter(v => { if (isValidCpf(v)) { addCpf(v); return false } return true })
  let ids: string[] = []
  let missing = 0
  if (cpfs.length) {
    const { data } = await supabase.from('clients').select('id,cpf').in('cpf', cpfs).is('deleted_at', null)
    ids = [...new Set((data ?? []).map(c => c.id as string))]
    const found = new Set((data ?? []).map(c => c.cpf as string))
    missing = cpfs.filter(c => !found.has(c)).length
  }
  const q = new URLSearchParams()
  if (ades.length) q.set('ades', ades.join(','))
  if (ids.length) q.set('clientes', ids.join(','))
  if (missing) q.set('cpf_nf', String(missing))
  if (cpfs.length && !ids.length) q.set('clientes', '00000000-0000-0000-0000-000000000000')
  const n = String(formData.get('n') ?? '')
  if (/^\d{1,3}$/.test(n)) q.set('n', n)
  redirect(`/app/contratos?${q.toString()}`)
}

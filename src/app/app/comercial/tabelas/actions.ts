'use server'

import { redirect } from 'next/navigation'
import { revalidatePath } from 'next/cache'
import { requireAppContext } from '@/lib/appContext'
import { atLeast } from '@/lib/rbac'
import { classifyDbFeedback, feedbackUrl, type FeedbackCode } from '@/lib/feedback'
import { parseValueInput } from '@/lib/commission/tableValues'
import { normalizePct } from '@/lib/commission/groupRule'
import { isUuid } from '@/lib/team'
import { parseMoneyInput } from '@/lib/money-input'

const LIST = '/app/comercial/tabelas'
const text = (f: FormData, k: string) => String(f.get(k) ?? '').trim()
const tablePage = (id: string, version?: string) => `${LIST}/${id}${version ? `?v=${version}` : ''}`
const manager = async () => { const ctx = await requireAppContext(); return atLeast(ctx.membership.role, 'manager') ? ctx : null }
const go = (path: string, code: FeedbackCode): never => { revalidatePath(LIST); return redirect(feedbackUrl(path, code)) }

// 👁 Rename a table (only the name; bank, agreement and origin define the table and do not change).
export async function renameTable(f: FormData) {
  const id = text(f, 'table_id'), name = text(f, 'name')
  if (!isUuid(id)) return go(LIST, 'erro:requisicao_invalida')
  const ctx = await manager(); if (!ctx) return go(tablePage(id), 'erro:sem_permissao')
  if (name.length < 2 || name.length > 160) return go(tablePage(id), 'erro:tabela_nome')
  const { error } = await ctx.supabase.from('product_tables').update({ name, updated_at: new Date().toISOString() }).eq('id', id)
  return go(tablePage(id), error ? classifyDbFeedback(error) : 'ok:tabela_renomeada')
}

// Part C3: whether the table's contracts are digital or physical (the default each new contract takes).
export async function setTableFormalization(f: FormData) {
  const id = text(f, 'table_id'), value = text(f, 'formalization')
  if (!isUuid(id) || !['digital', 'physical'].includes(value)) return go(LIST, 'erro:requisicao_invalida')
  const ctx = await manager(); if (!ctx) return go(tablePage(id), 'erro:sem_permissao')
  const { error } = await ctx.supabase.rpc('set_table_formalization', { p_table: id, p_formalization: value })
  return go(`${tablePage(id)}#nome`, error ? classifyDbFeedback(error) : 'ok:tabela_formalizacao')
}

// The bank's code of the table (09/10/2026): links the bank's factors (Fator Price) to it; empty = taken from the name.
export async function setTableBankCode(f: FormData) {
  const id = text(f, 'table_id'), code = text(f, 'bank_table_code')
  if (!isUuid(id)) return go(LIST, 'erro:requisicao_invalida')
  if (code && !/^[0-9A-Za-z._-]{1,30}$/.test(code)) return go(`${tablePage(id)}#nome`, 'erro:tabela_codigo_banco')
  const ctx = await manager(); if (!ctx) return go(tablePage(id), 'erro:sem_permissao')
  const { error } = await ctx.supabase.from('product_tables').update({ bank_table_code: code || null }).eq('id', id)
  return go(`${tablePage(id)}#nome`, error ? classifyDbFeedback(error) : 'ok:tabela_codigo_banco')
}

// $ Start a new "vigência" as a copy of the chosen one (or open the draft that already exists).
export async function cloneVersion(f: FormData) {
  const id = text(f, 'table_id'), version = text(f, 'version_id')
  if (!isUuid(id) || !isUuid(version)) return go(LIST, 'erro:requisicao_invalida')
  const ctx = await manager(); if (!ctx) return go(tablePage(id), 'erro:sem_permissao')
  const { data, error } = await ctx.supabase.rpc('clone_table_version', { p_version: version })
  if (error) return go(tablePage(id, version), classifyDbFeedback(error))
  return go(tablePage(id, data as string), 'ok:vigencia_rascunho')
}

export async function publishVersion(f: FormData) {
  const id = text(f, 'table_id'), version = text(f, 'version_id')
  if (!isUuid(id) || !isUuid(version)) return go(LIST, 'erro:requisicao_invalida')
  // Start of the vigência (YYYY-MM-DD from the date field). Empty = starts today, as before.
  const start = text(f, 'effective_from')
  if (start && !/^\d{4}-\d{2}-\d{2}$/.test(start)) return go(tablePage(id, version), 'erro:vigencia_data')
  const ctx = await manager(); if (!ctx) return go(tablePage(id, version), 'erro:sem_permissao')
  const { error } = start
    ? await ctx.supabase.rpc('publish_product_table_version', { p_version_id: version, p_effective_from: start })
    : await ctx.supabase.rpc('publish_product_table_version', { p_version_id: version })
  if (error) {
    const msg = error.message ?? ''
    const code: FeedbackCode = /rate_or_coefficient_required/.test(msg) ? 'erro:vigencia_sem_taxa'
      : /effective_from_out_of_range|invalid input syntax for type date|date\/time field value out of range/.test(msg) ? 'erro:vigencia_data'
      : /future_published_version_exists/.test(msg) ? 'erro:vigencia_data_anterior'
      : classifyDbFeedback(error)
    return go(tablePage(id, version), code)
  }
  return go(tablePage(id, version), 'ok:vigencia_publicada')
}

// Publish every draft listed on the search screen with one start date (owner decision 27/10/2026), all or nothing:
// the database runs the same checks as publishing one table, for each of them.
export async function publishDrafts(f: FormData) {
  const back = text(f, 'back')
  const list = back.startsWith(`${LIST}?`) || back === LIST ? back : LIST
  const ids = [...new Set(f.getAll('version_id').map(v => String(v)))]
  if (!ids.length) return go(list, 'erro:vigencia_lote_vazio')
  if (ids.length > 500) return go(list, 'erro:vigencia_lote_grande')
  if (!ids.every(isUuid)) return go(list, 'erro:requisicao_invalida')
  const start = text(f, 'effective_from')
  if (!/^\d{4}-\d{2}-\d{2}$/.test(start)) return go(list, 'erro:vigencia_data')
  const ctx = await manager(); if (!ctx) return go(list, 'erro:sem_permissao')
  const { error } = await ctx.supabase.rpc('publish_product_table_versions', { p_version_ids: ids, p_effective_from: start })
  if (error) {
    const msg = error.message ?? ''
    const code: FeedbackCode = /rate_or_coefficient_required/.test(msg) ? 'erro:vigencia_sem_taxa'
      : /effective_from_out_of_range|effective_from_required/.test(msg) ? 'erro:vigencia_data'
      : /future_published_version_exists/.test(msg) ? 'erro:vigencia_data_anterior'
      : /too_many_versions/.test(msg) ? 'erro:vigencia_lote_grande'
      : classifyDbFeedback(error)
    return go(list, code)
  }
  return go(list, 'ok:vigencias_publicadas')
}

// Deactivate or reactivate tables (owner request 13/11/2026). An inactive table is not offered to new proposals or
// simulations; its versions, lines and every proposal or contract already made with it stay exactly as they are.
export async function setTablesStatus(f: FormData) {
  const back = text(f, 'back')
  const list = back.startsWith(`${LIST}?`) || back === LIST || /^\/app\/comercial\/tabelas\/[0-9a-f-]{36}$/i.test(back) ? back : LIST
  const status = text(f, 'status')
  if (status !== 'active' && status !== 'archived') return go(list, 'erro:requisicao_invalida')
  const ids = [...new Set(f.getAll('table_id').map(v => String(v)))]
  if (!ids.length) return go(list, 'erro:tabelas_nenhuma_marcada')
  if (ids.length > 500) return go(list, 'erro:tabelas_lote_grande')
  if (!ids.every(isUuid)) return go(list, 'erro:requisicao_invalida')
  const ctx = await manager(); if (!ctx) return go(list, 'erro:sem_permissao')
  // RLS keeps this to the company's own tables; a table of another company is simply not updated.
  const { data, error } = await ctx.supabase.from('product_tables').update({ status, updated_at: new Date().toISOString() }).in('id', ids).select('id')
  if (error) return go(list, classifyDbFeedback(error))
  if (!data?.length) return go(list, 'erro:requisicao_invalida')
  return go(list, status === 'archived' ? 'ok:tabelas_desativadas' : 'ok:tabelas_reativadas')
}

// + Add one commission line to a draft (owner 16/12/2026): a table made by hand starts empty. Type, term range, optional
// amount range, the company's à vista with its base, and the tax; bonus, deferred and groups go on "Alterar comissão".
export async function addLine(f: FormData) {
  const id = text(f, 'table_id'), version = text(f, 'version_id'), type = text(f, 'contract_type_id'), upfront = text(f, 'upfront_id')
  if (!isUuid(id) || !isUuid(version)) return go(LIST, 'erro:requisicao_invalida')
  const back = `${tablePage(id, version)}#comissao`
  const ctx = await manager(); if (!ctx) return go(back, 'erro:sem_permissao')
  if (!isUuid(type)) return go(back, 'erro:linha_sem_tipo')
  const tMin = Number(text(f, 'term_min')), tMax = Number(text(f, 'term_max') || text(f, 'term_min'))
  if (!Number.isInteger(tMin) || !Number.isInteger(tMax) || tMin < 1 || tMax > 600 || tMin > tMax) return go(back, 'erro:linha_prazo_invalido')
  const aMin = parseMoneyInput(text(f, 'amount_min')), aMax = parseMoneyInput(text(f, 'amount_max'))
  if (aMin === 'invalid' || aMax === 'invalid' || (aMin === null) !== (aMax === null) || (aMin !== null && aMax !== null && Number(aMin) > Number(aMax))) return go(back, 'erro:linha_faixa_valor_invalida')
  const base = text(f, 'calculation_base') || null
  const taxRaw = text(f, 'tax_pct').replace(/%$/, '').trim()
  const tax = taxRaw === '' ? '' : normalizePct(taxRaw)
  if (tax === null) return go(back, 'erro:linha_imposto_invalido')
  const parsed = parseValueInput(text(f, 'upfront'))
  if (parsed === null) return go(back, 'erro:linha_valor_invalido')
  const components = parsed !== 'empty' && Number(parsed.value) > 0 && isUuid(upfront)
    ? [{ component_type_id: upfront, value_kind: parsed.kind, received_value: parsed.value, calculation_base: base, source: 'manual' }] : []
  if (!base && components.some(c => c.value_kind === 'percentage')) return go(back, 'erro:linha_sem_base')
  const { error } = await ctx.supabase.rpc('add_commercial_condition', {
    p_version: version, p_contract_type: type, p_term_min: tMin, p_term_max: tMax, p_amount_min: aMin, p_amount_max: aMax, p_components: components, p_tax_pct: tax,
  })
  if (error) {
    const m = error.message ?? ''
    return go(back, error.code === '23P01' || /no_overlapping/.test(m) ? 'erro:linha_sobreposta'
      : /version_not_draft/.test(m) ? 'erro:vigencia_publicada_imutavel'
      : /invalid_term_range/.test(m) ? 'erro:linha_prazo_invalido'
      : /invalid_amount_range/.test(m) ? 'erro:linha_faixa_valor_invalida'
      : /invalid_components|invalid_tax_pct/.test(m) ? 'erro:linha_valor_invalido'
      : classifyDbFeedback(error))
  }
  return go(back, 'ok:linha_incluida')
}

// $ Save what the company receives and what each group gets on one draft line (one database call, all or nothing).
export async function saveLineValues(f: FormData) {
  const id = text(f, 'table_id'), version = text(f, 'version_id'), condition = text(f, 'condition_id')
  if (!isUuid(id) || !isUuid(version) || !isUuid(condition)) return go(LIST, 'erro:requisicao_invalida')
  const back = `${LIST}/${id}/linha/${condition}`
  const ctx = await manager(); if (!ctx) return go(back, 'erro:sem_permissao')
  const base = text(f, 'calculation_base') || null
  const taxRaw = text(f, 'tax_pct').replace(/%$/, '').trim()
  const tax = taxRaw === '' ? '' : normalizePct(taxRaw)
  if (tax === null) return go(back, 'erro:linha_imposto_invalido')
  const components: { component_type_id: string; value_kind: string; received_value: string; calculation_base: string | null; source: string }[] = []
  const groupValues: { group_id: string; component_type_id: string; value_kind: string; value: string; source: string }[] = []
  for (const [key, raw] of f.entries()) {
    const m = /^(c|g)_([0-9a-f-]{36})(?:_([0-9a-f-]{36}))?$/.exec(key)
    if (!m) continue
    const parsed = parseValueInput(String(raw))
    if (parsed === null) return go(back, 'erro:linha_valor_invalido')
    if (parsed === 'empty' || Number(parsed.value) === 0) continue
    if (m[1] === 'c') components.push({ component_type_id: m[2], value_kind: parsed.kind, received_value: parsed.value, calculation_base: base, source: 'manual' })
    else if (m[3]) groupValues.push({ group_id: m[2], component_type_id: m[3], value_kind: parsed.kind, value: parsed.value, source: 'manual' })
  }
  // A % without its base would be refused by the calculation: ask for it here.
  if (!base && components.some(c => c.value_kind === 'percentage')) return go(back, 'erro:linha_sem_base')
  const { error } = await ctx.supabase.rpc('save_condition_values', { p_condition: condition, p_components: components, p_group_values: groupValues, p_tax_pct: tax })
  if (error) {
    const m = error.message ?? ''
    return go(back, /version_not_draft/.test(m) ? 'erro:vigencia_publicada_imutavel' : /invalid_group_value|invalid_components|invalid_tax_pct/.test(m) ? 'erro:linha_valor_invalido' : classifyDbFeedback(error))
  }
  return go(tablePage(id, version), 'ok:linha_salva')
}

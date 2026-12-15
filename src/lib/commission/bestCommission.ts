import { fetchAll } from '../fetchAll'
import { groupPayout, type GroupRuleItem } from './tableValues'

// "Melhor comissão" (owner, 15/12/2026, after the 2tech screen of the same name): every table line in force on a
// date, for a convênio or a bank, with what a seller group gets and what the company gets, the best first.
// Values are decimal text summed exactly (never floating point); fixed R$ values are summed apart from percentages.

export type BestFilters = { data: string; convenio: string; banco: string; tipo: string; tabela: string; prazo: string; valor: string; formalizacao: string; grupo: string; ordem: string }

export function readBestFilters(get: (k: string) => string, today: string): BestFilters {
  const date = /^\d{4}-\d{2}-\d{2}$/.test(get('data')) ? get('data') : today
  const term = /^\d{1,3}$/.test(get('prazo').trim()) ? String(Number(get('prazo').trim())) : ''
  const amount = parseAmount(get('valor'))
  return {
    data: date, convenio: get('convenio'), banco: get('banco'), tipo: get('tipo'), tabela: get('tabela').trim().slice(0, 80), prazo: term,
    valor: amount ?? '', formalizacao: ['digital', 'physical'].includes(get('formalizacao')) ? get('formalizacao') : '', grupo: get('grupo'),
    ordem: get('ordem') === 'avista' ? 'avista' : 'total',
  }
}

// "1.234,56" or "1234.56" -> "1234.56"; empty or invalid -> null.
export function parseAmount(raw: string): string | null {
  let s = raw.trim().replace(/^r\$\s*/i, '').replace(/\s+/g, '')
  if (!s) return null
  if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.')
  return /^\d{1,12}(\.\d{1,2})?$/.test(s) ? s.replace(/^0+(?=\d)/, '') : null
}

const SCALE = 8
const ZERO = BigInt(0)
export function toUnits(v: string | number): bigint {
  const s = String(v).trim()
  const neg = s.startsWith('-')
  const [i, d = ''] = (neg ? s.slice(1) : s).split('.')
  const n = BigInt(`${i || '0'}${(d + '0'.repeat(SCALE)).slice(0, SCALE)}`)
  return neg ? -n : n
}
export function fromUnits(n: bigint): string {
  const neg = n < ZERO
  const digits = (neg ? -n : n).toString().padStart(SCALE + 1, '0')
  const int = digits.slice(0, -SCALE), dec = digits.slice(-SCALE).replace(/0+$/, '')
  return `${neg ? '-' : ''}${int}${dec ? `.${dec}` : ''}`
}

export type Party = { upfrontPct: bigint; totalPct: bigint; fixed: bigint }
export type Value = { value_kind: string; value: string | number }

// Sums one party's values on a line: the "À Vista" component apart, every % component in the total, R$ apart.
export function sumParty(values: { typeId: string; v: Value | undefined }[], upfrontTypeId: string | undefined): Party {
  const p: Party = { upfrontPct: ZERO, totalPct: ZERO, fixed: ZERO }
  for (const { typeId, v } of values) {
    if (!v) continue
    const n = toUnits(v.value)
    if (v.value_kind === 'fixed_brl') { p.fixed += n; continue }
    p.totalPct += n
    if (typeId === upfrontTypeId) p.upfrontPct += n
  }
  return p
}

export type Version = { id: string; product_table_id: string; version: number; status: string; effective_from: string | null; effective_until: string | null }

// The vigência in force at the end of `date` (São Paulo): published or already replaced, started on or before that day
// and not ended by then; the highest version wins when two overlap.
export function versionsInForce(versions: Version[], date: string): Map<string, Version> {
  const end = Date.parse(`${date}T23:59:59.999-03:00`)
  const out = new Map<string, Version>()
  for (const v of versions) {
    if (v.status !== 'published' && v.status !== 'superseded') continue
    if (!v.effective_from || Date.parse(v.effective_from) > end) continue
    if (v.effective_until && Date.parse(v.effective_until) <= end) continue
    const cur = out.get(v.product_table_id)
    if (!cur || v.version > cur.version) out.set(v.product_table_id, v)
  }
  return out
}

export type Line = { id: string; product_table_version_id: string; contract_type_id: string; term: number | null; term_min: number | null; term_max: number | null; amount_min: string | null; amount_max: string | null }

export function lineMatches(l: Line, f: Pick<BestFilters, 'tipo' | 'prazo' | 'valor'>): boolean {
  if (f.tipo && l.contract_type_id !== f.tipo) return false
  if (f.prazo) {
    const t = Number(f.prazo), min = l.term_min ?? l.term, max = l.term_max ?? l.term
    if (min != null && max != null && (t < min || t > max)) return false
  }
  if (f.valor) {
    const a = toUnits(f.valor)
    if (l.amount_min != null && a < toUnits(l.amount_min)) return false
    if (l.amount_max != null && a > toUnits(l.amount_max)) return false
  }
  return true
}

export type BestRow = {
  lineId: string; tableId: string; tableName: string; tableCode: string | null; bank: string; agreement: string; provider: string | null
  typeId: string; termMin: number | null; termMax: number | null; amountMin: string | null; amountMax: string | null
  base: string | null; effectiveFrom: string | null; effectiveUntil: string | null; formalization: string
  group: Party; company: Party
}

export function sortBest(rows: BestRow[], order: string): BestRow[] {
  const key = (r: BestRow) => order === 'avista' ? r.group.upfrontPct : r.group.totalPct
  return [...rows].sort((a, b) => {
    const d = key(b) - key(a)
    if (d !== ZERO) return d > ZERO ? 1 : -1
    const f = b.group.fixed - a.group.fixed
    if (f !== ZERO) return f > ZERO ? 1 : -1
    return `${a.bank} ${a.tableName}`.localeCompare(`${b.bank} ${b.tableName}`, 'pt-BR') || (a.termMin ?? 0) - (b.termMin ?? 0)
  })
}

type Named = { id: string; name: string }
type Route = { id: string; org_bank_id: string; org_agreement_id: string; org_provider_id: string | null }
type Table = { id: string; route_id: string; code: string | null; name: string; status: string; formalization: string }
type Comp = { condition_id: string; component_type_id: string; value_kind: string; received_value: string; calculation_base: string | null }
type GroupValue = { condition_id: string; group_id: string; component_type_id: string; value_kind: string; value: string }
const CHUNK = 60
export const BEST_LIMIT = 2000

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- the scoped Supabase client is untyped in this codebase
export async function loadBestOptions(supabase: { from: (table: string) => any }) {
  const [banks, agreements, types, groups, rules] = await Promise.all([
    supabase.from('organization_banks').select('id,name').eq('is_active', true).order('name'),
    supabase.from('organization_agreements').select('id,name').eq('is_active', true).order('name'),
    supabase.from('contract_types').select('id,name').order('sort_order').order('name'),
    supabase.from('commission_groups').select('id,name,is_active').eq('is_active', true).order('sort_order').order('name'),
    supabase.from('commission_group_rules').select('id,group_id,version,own_production').order('version', { ascending: false }),
  ])
  const own = new Map<string, boolean>(), currentRule = new Map<string, string>()
  for (const r of (rules.data ?? []) as { id: string; group_id: string; own_production: boolean }[]) if (!own.has(r.group_id)) { own.set(r.group_id, r.own_production); currentRule.set(r.group_id, r.id) }
  return {
    banks: (banks.data ?? []) as Named[], agreements: (agreements.data ?? []) as Named[], types: (types.data ?? []) as Named[],
    groups: ((groups.data ?? []) as Named[]).filter(g => !own.get(g.id)), currentRule,
  }
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- the scoped Supabase client is untyped in this codebase
export async function searchBest(supabase: { from: (table: string) => any }, f: BestFilters, currentRule: Map<string, string>): Promise<{ rows: BestRow[]; truncated: boolean }> {
  if (!f.convenio && !f.banco) return { rows: [], truncated: false }
  let rq = supabase.from('organization_product_routes').select('id,org_bank_id,org_agreement_id,org_provider_id').not('org_bank_id', 'is', null)
  if (f.convenio) rq = rq.eq('org_agreement_id', f.convenio)
  if (f.banco) rq = rq.eq('org_bank_id', f.banco)
  const [{ data: routeRows }, { data: bankRows }, { data: agrRows }, { data: provRows }, { data: compTypes }] = await Promise.all([
    rq,
    supabase.from('organization_banks').select('id,name'),
    supabase.from('organization_agreements').select('id,name'),
    supabase.from('organization_providers').select('id,name'),
    supabase.from('commission_component_types').select('id,tech_key').eq('is_active', true),
  ])
  const routes = new Map(((routeRows ?? []) as Route[]).map(r => [r.id, r]))
  if (!routes.size) return { rows: [], truncated: false }
  const tableQuery = () => {
    let q = supabase.from('product_tables').select('id,route_id,code,name,status,formalization').eq('status', 'active').in('route_id', [...routes.keys()])
    if (f.formalizacao) q = q.eq('formalization', f.formalizacao)
    if (f.tabela) q = q.ilike('name', `%${f.tabela.replace(/[%_\\]/g, m => `\\${m}`)}%`)
    return q
  }
  const tables = await fetchAll<Table>((a, b) => tableQuery().order('id').range(a, b))
  if (!tables.length) return { rows: [], truncated: false }

  const versions: Version[] = []
  for (let i = 0; i < tables.length; i += CHUNK) {
    const ids = tables.slice(i, i + CHUNK).map(t => t.id)
    versions.push(...await fetchAll<Version>((a, b) => supabase.from('product_table_versions').select('id,product_table_id,version,status,effective_from,effective_until')
      .in('product_table_id', ids).in('status', ['published', 'superseded']).order('id').range(a, b)))
  }
  const inForce = versionsInForce(versions, f.data)
  const versionIds = [...inForce.values()].map(v => v.id)
  const lines: Line[] = [], comp: Comp[] = [], gv: GroupValue[] = []
  for (let i = 0; i < versionIds.length; i += CHUNK) {
    const ids = versionIds.slice(i, i + CHUNK)
    const [l, c, g] = await Promise.all([
      fetchAll<Line>((a, b) => supabase.from('commercial_conditions').select('id,product_table_version_id,contract_type_id,term,term_min,term_max,amount_min,amount_max')
        .in('product_table_version_id', ids).order('id').range(a, b)),
      fetchAll<Comp>((a, b) => supabase.from('commercial_condition_components')
        .select('condition_id,component_type_id,value_kind,received_value,calculation_base,commercial_conditions!inner(product_table_version_id)').in('commercial_conditions.product_table_version_id', ids).order('id').range(a, b)),
      f.grupo ? fetchAll<GroupValue>((a, b) => supabase.from('commercial_condition_group_values')
        .select('condition_id,group_id,component_type_id,value_kind,value,commercial_conditions!inner(product_table_version_id)').in('commercial_conditions.product_table_version_id', ids)
        .order('condition_id').order('group_id').order('component_type_id').range(a, b)) : Promise.resolve([] as GroupValue[]),
    ])
    lines.push(...l.filter(x => lineMatches(x, f))); comp.push(...c); gv.push(...g)
  }

  const rule = f.grupo ? currentRule.get(f.grupo) : undefined
  const { data: items } = rule
    ? await supabase.from('commission_group_rule_items').select('rule_id,component_type_id,reference_kind,reference_group_id,distributed_pct').eq('rule_id', rule)
    : { data: [] }
  const itemOf = new Map<string, GroupRuleItem>(((items ?? []) as (GroupRuleItem & { component_type_id: string })[]).map(it => [it.component_type_id, it]))
  const companyOf = new Map<string, Comp[]>()
  for (const c of comp) companyOf.set(c.condition_id, [...(companyOf.get(c.condition_id) ?? []), c])
  const groupOf = new Map(gv.map(g => [`${g.condition_id}:${g.group_id}:${g.component_type_id}`, g]))
  const typeIds = ((compTypes ?? []) as { id: string; tech_key: string }[])
  const upfront = typeIds.find(t => t.tech_key === 'upfront')?.id
  const name = (rows: unknown, id: string | null) => id ? ((rows ?? []) as Named[]).find(x => x.id === id)?.name ?? '' : null
  const tableOf = new Map(tables.map(t => [t.id, t]))
  const versionOf = new Map([...inForce.values()].map(v => [v.id, v]))

  const rows: BestRow[] = lines.map(l => {
    const v = versionOf.get(l.product_table_version_id)!, t = tableOf.get(v.product_table_id)!, r = routes.get(t.route_id)!
    const cs = companyOf.get(l.id) ?? []
    const company = sumParty(cs.map(c => ({ typeId: c.component_type_id, v: { value_kind: c.value_kind, value: c.received_value } })), upfront)
    const group = f.grupo ? sumParty(typeIds.map(tt => {
      const c = cs.find(x => x.component_type_id === tt.id)
      return { typeId: tt.id, v: groupPayout(rule ? itemOf.get(tt.id) : undefined, !!rule, c && { value_kind: c.value_kind, value: c.received_value },
        gid => groupOf.get(`${l.id}:${gid}:${tt.id}`), f.grupo) }
    }), upfront) : company
    return {
      lineId: l.id, tableId: t.id, tableName: t.name, tableCode: t.code, bank: name(bankRows, r.org_bank_id) ?? '', agreement: name(agrRows, r.org_agreement_id) ?? '',
      provider: name(provRows, r.org_provider_id), typeId: l.contract_type_id, termMin: l.term_min ?? l.term, termMax: l.term_max ?? l.term,
      amountMin: l.amount_min, amountMax: l.amount_max, base: cs.find(c => c.calculation_base)?.calculation_base ?? null,
      effectiveFrom: v.effective_from, effectiveUntil: v.effective_until, formalization: t.formalization, group, company,
    }
  })
  const sorted = sortBest(rows, f.ordem)
  return { rows: sorted.slice(0, BEST_LIMIT), truncated: sorted.length > BEST_LIMIT }
}

import type { LlmTool } from '../llm/provider'
import type { Link } from './sanitize'

// Read-only tools of the AI assistant, stage 1 (ADR-0074, tool matrix). Every handler:
// - runs with the logged user's Supabase client, so RLS, tenant isolation and role scope apply unchanged;
// - passes the company id from the server context (`ctx.org`), never from the model; schemas have no org or record ids;
// - returns only allow-listed fields (no CPF, phone, e-mail, address, notes or free text other than the client name);
// - returns money as strings and totals computed by the database; a cut list says so ("parcial").

// Minimal shape of the client the handlers need (the scoped Supabase client satisfies it).
export type ToolDb = {
  rpc: (fn: string, args: Record<string, unknown>) => PromiseLike<{ data: unknown; error: { message: string } | null }>
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- Supabase query builder chain, used only with literal table names
  from: (table: string) => any
}
export type ToolCtx = { db: ToolDb; org: string }
export type ToolResult = { data: Record<string, unknown>; links: Link[] }

const SITUATIONS: Record<string, string> = {
  draft: 'Rascunho', documents_pending: 'Documentos pendentes', ready_for_digitization: 'Pronto para digitar',
  digitization_queue: 'Fila de digitação', digitizing: 'Digitando', submitted: 'Enviado ao banco',
  pending_external: 'Pendência no banco', approved: 'Aprovado', paid: 'Pago', rejected: 'Recusado', cancelled: 'Cancelado',
}

const DATE = /^\d{4}-\d{2}-\d{2}$/
const ROW_LIMIT = 30

export const ASSISTANT_TOOLS: LlmTool[] = [
  {
    name: 'buscar_contratos',
    description: 'Lista contratos da empresa que o usuário pode ver, com total e somas calculados pelo banco de dados. Use para perguntas sobre contratos, produção, valores liberados, situação ou um cliente pelo nome.',
    strict: true,
    input_schema: {
      type: 'object', additionalProperties: false, required: [],
      properties: {
        situacao: { type: 'string', enum: Object.keys(SITUATIONS), description: 'Situação do contrato.' },
        banco: { type: 'string', description: 'Nome do banco, como cadastrado (ex.: Daycoval).' },
        criado_de: { type: 'string', description: 'Data inicial de cadastro, AAAA-MM-DD.' },
        criado_ate: { type: 'string', description: 'Data final de cadastro, AAAA-MM-DD.' },
        pago_de: { type: 'string', description: 'Data inicial de pagamento ao cliente, AAAA-MM-DD.' },
        pago_ate: { type: 'string', description: 'Data final de pagamento ao cliente, AAAA-MM-DD.' },
        texto: { type: 'string', description: 'Parte do nome do cliente ou número do contrato (ADE).' },
      },
    },
  },
  {
    name: 'a_receber_dos_bancos',
    description: 'Comissão que a empresa ainda vai receber dos bancos e promotoras por contratos já pagos ao cliente: total, quantidade e divisão por origem. Exige permissão financeira.',
    strict: true,
    input_schema: { type: 'object', additionalProperties: false, required: [], properties: {} },
  },
  {
    name: 'contratos_parados',
    description: 'Contratos em andamento parados na mesma etapa da esteira há pelo menos N dias.',
    strict: true,
    input_schema: {
      type: 'object', additionalProperties: false, required: ['dias_minimos'],
      properties: { dias_minimos: { type: 'integer', description: 'Mínimo de dias parado na etapa (1 a 90).' } },
    },
  },
  {
    name: 'resumo_financeiro',
    description: 'Resumo financeiro da empresa num período, os mesmos números da Visão geral: contratos pagos ao cliente no período, produção, comissão prevista desses contratos, comissão recebida dos bancos no período (pela data em que caiu na conta, já descontados os estornos) e, por banco, a comissão prevista e o que falta receber. Use para "quanto recebemos de comissão", "quanto entrou", "produção do mês". Exige permissão financeira. Período de até 400 dias.',
    strict: true,
    input_schema: {
      type: 'object', additionalProperties: false, required: ['de', 'ate'],
      properties: {
        de: { type: 'string', description: 'Data inicial, AAAA-MM-DD.' },
        ate: { type: 'string', description: 'Data final, AAAA-MM-DD.' },
      },
    },
  },
  {
    name: 'minha_comissao',
    description: 'Comissão do próprio usuário como vendedor no mês atual: meta, a receber, liberado para pagamento, recebido no mês e últimos contratos. Só o mês corrente.',
    strict: true,
    input_schema: { type: 'object', additionalProperties: false, required: [], properties: {} },
  },
]

function str(v: unknown, max = 120): string | undefined {
  return typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : undefined
}

// Money from the database comes as decimal strings; converted to cents without floating point.
export function toCents(v: unknown): bigint {
  const m = /^(-)?(\d+)(?:\.(\d{1,2})\d*)?$/.exec(String(v ?? '0').trim())
  if (!m) return BigInt(0)
  const c = BigInt(m[2]) * BigInt(100) + BigInt((m[3] ?? '').padEnd(2, '0'))
  return m[1] ? -c : c
}

function permissionError(message: string): boolean {
  return /not_authorized|forbidden|permission/i.test(message)
}

async function buscarContratos(ctx: ToolCtx, input: Record<string, unknown>): Promise<ToolResult> {
  const filters: Record<string, string> = {}
  const situacao = str(input.situacao)
  if (situacao && SITUATIONS[situacao]) {
    filters.situacao = situacao
    if (situacao === 'cancelled' || situacao === 'rejected') filters.encerradas = '1'
  }
  for (const [k, f] of [['criado_de', 'de'], ['criado_ate', 'ate'], ['pago_de', 'pago_de'], ['pago_ate', 'pago_ate']] as const) {
    const v = str(input[k], 10)
    if (v && DATE.test(v)) filters[f] = v
  }
  const texto = str(input.texto, 80)
  if (texto) filters.q = texto

  const { data: banks } = await ctx.db.from('organization_banks').select('id, name').eq('organization_id', ctx.org)
  const bankNames = new Map<string, string>(((banks ?? []) as { id: string; name: string }[]).map(b => [b.id, b.name]))
  const banco = str(input.banco, 80)
  if (banco) {
    const hit = [...bankNames].find(([, n]) => n.toLowerCase() === banco.toLowerCase())
      ?? [...bankNames].find(([, n]) => n.toLowerCase().includes(banco.toLowerCase()))
    if (!hit) return { data: { erro: 'banco_nao_encontrado', bancos: [...bankNames.values()].slice(0, 30) }, links: [] }
    filters.banco = hit[0]
  }

  const { data, error } = await ctx.db.rpc('contract_list', { p_org: ctx.org, p_filters: filters, p_limit: ROW_LIMIT, p_page: 1 })
  if (error) return { data: { erro: permissionError(error.message) ? 'sem_permissao' : 'falha_consulta' }, links: [] }
  const res = (data ?? {}) as { total?: number; sums?: Record<string, string>; rows?: Record<string, unknown>[] }
  const rows = (res.rows ?? []).map(r => ({
    contrato: r.external_proposal_id ?? null,
    cliente: r.full_name ?? null,
    situacao: SITUATIONS[String(r.situation)] ?? r.situation ?? null,
    valor_liberado: r.released_amount ?? null,
    valor_bruto: r.requested_amount ?? null,
    prazo: r.term ?? null,
    banco: r.bank_id ? bankNames.get(String(r.bank_id)) ?? null : null,
    tabela: r.table_name ?? null,
    cadastrado_em: typeof r.created_at === 'string' ? r.created_at.slice(0, 10) : null,
    pago_ao_cliente_em: r.paid_to_client_on ?? null,
    id_link: r.id,
  }))
  const total = Number(res.total ?? 0)
  const sums = res.sums ?? {}
  const links: Link[] = rows.slice(0, 5).map(r => ({ label: `Contrato ${r.contrato ?? r.cliente ?? ''}`.trim(), path: `/app/propostas/${r.id_link}` }))
  links.push({ label: 'Abrir Contratos', path: '/app/contratos' })
  return {
    data: {
      total_contratos: total,
      soma_valor_liberado: sums.released ?? '0',
      soma_valor_bruto: sums.requested ?? '0',
      lista_parcial: total > rows.length,
      mostrando: rows.length,
      contratos: rows.map(r => { const { id_link, ...rest } = r; void id_link; return rest }),
    },
    links,
  }
}

async function aReceber(ctx: ToolCtx): Promise<ToolResult> {
  const { data, error } = await ctx.db.rpc('commission_receivable', { p_org: ctx.org, p_source: null, p_min_days: 0, p_limit: 200, p_offset: 0 })
  if (error) return { data: { erro: permissionError(error.message) ? 'sem_permissao' : 'falha_consulta' }, links: [] }
  const rows = (Array.isArray(data) ? data : []) as { reference: string | null; client: string | null; source_name: string | null; expected_amount: string; total_count: number; total_expected: string }[]
  const total = rows.length ? Number(rows[0].total_count) : 0
  const bySource = new Map<string, { contratos: number; cents: bigint }>()
  for (const r of rows) {
    const k = r.source_name ?? 'Sem origem'
    const cur = bySource.get(k) ?? { contratos: 0, cents: BigInt(0) }
    cur.contratos += 1
    cur.cents += toCents(r.expected_amount)
    bySource.set(k, cur)
  }
  const fmt = (c: bigint) => `${c < BigInt(0) ? '-' : ''}${(c < BigInt(0) ? -c : c) / BigInt(100)}.${String((c < BigInt(0) ? -c : c) % BigInt(100)).padStart(2, '0')}`
  return {
    data: {
      total_contratos: total,
      total_a_receber: rows.length ? rows[0].total_expected : '0.00',
      divisao_por_origem_parcial: total > rows.length,
      por_origem: [...bySource].map(([origem, v]) => ({ origem, contratos: v.contratos, valor: fmt(v.cents) })),
      maiores_entre_os_primeiros_200: total > rows.length,
      maiores: [...rows].sort((a, b) => { const d = toCents(b.expected_amount) - toCents(a.expected_amount); return d > BigInt(0) ? 1 : d < BigInt(0) ? -1 : 0 }).slice(0, 10)
        .map(r => ({ contrato: r.reference, cliente: r.client, origem: r.source_name, valor: r.expected_amount })),
    },
    links: [{ label: 'Abrir A receber', path: '/app/financeiro/a-receber' }],
  }
}

async function parados(ctx: ToolCtx, input: Record<string, unknown>): Promise<ToolResult> {
  const dias = Math.min(90, Math.max(1, Math.trunc(Number(input.dias_minimos) || 5)))
  const cutoff = new Date(Date.now() - dias * 86_400_000).toISOString()
  const open = ['digitization_queue', 'digitizing', 'submitted', 'pending_external', 'approved']
  const { data: cases, error, count } = await ctx.db.from('operational_cases')
    .select('proposal_id, current_stage_id, entered_stage_at', { count: 'exact' })
    .eq('organization_id', ctx.org).in('canonical_state', open).lt('entered_stage_at', cutoff)
    .order('entered_stage_at', { ascending: true }).limit(ROW_LIMIT)
  if (error) return { data: { erro: permissionError(error.message) ? 'sem_permissao' : 'falha_consulta' }, links: [] }
  const list = (cases ?? []) as { proposal_id: string; current_stage_id: string; entered_stage_at: string }[]
  const ids = list.map(c => c.proposal_id)
  const stageIds = [...new Set(list.map(c => c.current_stage_id))]
  const [{ data: props }, { data: stages }] = await Promise.all([
    ids.length ? ctx.db.from('proposals_v2').select('id, external_proposal_id, customer_snapshot').eq('organization_id', ctx.org).in('id', ids) : Promise.resolve({ data: [] }),
    stageIds.length ? ctx.db.from('operational_stages').select('id, name').eq('organization_id', ctx.org).in('id', stageIds) : Promise.resolve({ data: [] }),
  ])
  const pmap = new Map(((props ?? []) as { id: string; external_proposal_id: string | null; customer_snapshot: { full_name?: string } | null }[]).map(p => [p.id, p]))
  const smap = new Map(((stages ?? []) as { id: string; name: string }[]).map(s => [s.id, s.name]))
  const now = Date.now()
  const rows = list.filter(c => pmap.has(c.proposal_id)).map(c => {
    const p = pmap.get(c.proposal_id)!
    return {
      contrato: p.external_proposal_id, cliente: p.customer_snapshot?.full_name ?? null,
      etapa: smap.get(c.current_stage_id) ?? null, dias_na_etapa: Math.floor((now - Date.parse(c.entered_stage_at)) / 86_400_000), id_link: c.proposal_id,
    }
  })
  const total = count ?? rows.length
  return {
    data: { dias_minimos: dias, total_parados: total, lista_parcial: total > rows.length, contratos: rows.map(r => { const { id_link, ...rest } = r; void id_link; return rest }) },
    links: [...rows.slice(0, 5).map(r => ({ label: `Contrato ${r.contrato ?? r.cliente ?? ''}`.trim(), path: `/app/propostas/${r.id_link}` })), { label: 'Abrir Esteira', path: '/app/propostas' }],
  }
}

function validDate(v: unknown): string | null {
  const s = str(v, 10)
  if (!s || !DATE.test(s)) return null
  const d = new Date(`${s}T00:00:00Z`)
  return Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== s ? null : s
}

// Same source as the Visão geral (owner_dashboard): numbers match the screen. Requires financeiro.view (checked by the RPC).
async function resumoFinanceiro(ctx: ToolCtx, input: Record<string, unknown>): Promise<ToolResult> {
  const de = validDate(input.de), ate = validDate(input.ate)
  if (!de || !ate || ate < de) return { data: { erro: 'periodo_invalido', explicacao: 'Informe datas AAAA-MM-DD, com a final depois da inicial.' }, links: [] }
  if ((Date.parse(ate) - Date.parse(de)) / 86_400_000 > 400) return { data: { erro: 'periodo_longo', explicacao: 'O período vai até 400 dias.' }, links: [] }
  const { data, error } = await ctx.db.rpc('owner_dashboard', { p_org: ctx.org, p_from: de, p_to: ate, p_prev_from: null, p_prev_to: null })
  if (error) return { data: { erro: permissionError(error.message) ? 'sem_permissao' : 'falha_consulta' }, links: [] }
  const d = (data ?? {}) as { finance_visible?: false; current?: Record<string, unknown>; banks?: Record<string, unknown>[] }
  if (d.finance_visible === false) return { data: { erro: 'sem_permissao' }, links: [] }
  const c = d.current ?? {}
  const money = (v: unknown) => (v === null || v === undefined ? '0' : String(v))
  return {
    data: {
      periodo: { de, ate },
      contratos_pagos_ao_cliente: Number(c.contracts ?? 0),
      producao: money(c.production),
      comissao_prevista_dos_contratos_do_periodo: money(c.expected),
      comissao_recebida_no_periodo: money(c.received),
      observacao: 'A comissão recebida conta o que caiu na conta no período, de qualquer contrato; a prevista é só dos contratos pagos ao cliente no período.',
      bancos_no_periodo: Array.isArray(d.banks) ? d.banks.length : 0,
      lista_de_bancos_parcial: Array.isArray(d.banks) && d.banks.length > 20,
      por_banco: (Array.isArray(d.banks) ? d.banks : []).slice(0, 20).map(b => ({
        banco: b.name ?? null, contratos: Number(b.contracts ?? 0), producao: money(b.production),
        comissao_prevista: money(b.expected), falta_receber: money(b.missing),
      })),
    },
    links: [{ label: 'Abrir Visão geral', path: '/app' }],
  }
}

async function minhaComissao(ctx: ToolCtx): Promise<ToolResult> {
  const { data, error } = await ctx.db.rpc('seller_dashboard', { p_org: ctx.org })
  if (error) return { data: { erro: permissionError(error.message) ? 'sem_permissao' : 'falha_consulta' }, links: [] }
  const d = (data ?? {}) as { seller?: boolean; goal?: { target?: unknown; paid?: unknown; count?: number }; expected?: unknown; released?: unknown; received_month?: unknown; pending?: unknown[]; recent?: Record<string, unknown>[] }
  if (!d.seller) return { data: { erro: 'usuario_sem_vendedor', explicacao: 'Seu usuário não está ligado a um vendedor.' }, links: [] }
  const money = (v: unknown) => (v === null || v === undefined ? '0' : String(v))
  return {
    data: {
      mes: 'atual',
      meta: { alvo: money(d.goal?.target), pago: money(d.goal?.paid), contratos: d.goal?.count ?? 0 },
      a_receber: money(d.expected),
      liberado_para_pagamento: money(d.released),
      recebido_no_mes: money(d.received_month),
      pendencias: Array.isArray(d.pending) ? d.pending.length : 0,
      ultimos_contratos: (Array.isArray(d.recent) ? d.recent : []).slice(0, 10).map((r: Record<string, unknown>) => ({
        contrato: r.ade ?? null, cliente: r.client ?? null, valor: money(r.amount), situacao: SITUATIONS[String(r.status)] ?? r.status ?? null,
        comissao: r.payable === null || r.payable === undefined ? null : String(r.payable), pago_em: r.paid_on ?? null,
      })),
    },
    links: [{ label: 'Abrir Meu painel', path: '/app/portal' }],
  }
}

export async function runTool(name: string, input: unknown, ctx: ToolCtx): Promise<ToolResult> {
  const args = input && typeof input === 'object' && !Array.isArray(input) ? input as Record<string, unknown> : {}
  switch (name) {
    case 'buscar_contratos': return buscarContratos(ctx, args)
    case 'a_receber_dos_bancos': return aReceber(ctx)
    case 'contratos_parados': return parados(ctx, args)
    case 'resumo_financeiro': return resumoFinanceiro(ctx, args)
    case 'minha_comissao': return minhaComissao(ctx)
    default: return { data: { erro: 'ferramenta_desconhecida' }, links: [] }
  }
}

// Tool results go back to the model as data, capped in size.
export const MAX_TOOL_RESULT_CHARS = 8000
export function toolResultText(r: ToolResult): string {
  const text = JSON.stringify(r.data)
  return text.length <= MAX_TOOL_RESULT_CHARS ? text : JSON.stringify({ ...r.data, contratos: undefined, maiores: undefined, aviso: 'resultado_cortado' }).slice(0, MAX_TOOL_RESULT_CHARS)
}

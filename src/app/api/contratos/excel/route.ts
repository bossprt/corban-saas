import type { NextRequest } from 'next/server'
import ExcelJS from 'exceljs'
import { requireAppContext } from '@/lib/appContext'
import { can } from '@/lib/access'
import { atLeast } from '@/lib/rbac'
import { todaySP } from '@/lib/dates'
import { formatCpf } from '@/lib/cpf'
import { add, fromDecimalString, sub, toDecimalString, type Rational } from '@/lib/commission/money'
import { situationFilter, situationLabel, type Situation } from '@/lib/contractStatus'
import { contractFilters, rpcFilters } from '@/lib/contracts/listFilters'

export const dynamic = 'force-dynamic'

const EXCEL_MAX = 5000
type Row = {
  external_proposal_id: string | null; full_name: string | null; cpf: string | null; created_at: string; paid_to_client_on: string | null
  situation: Situation | null; case_id: string | null; current_stage_id: string | null; bank_id: string | null; agreement_id: string | null
  table_name: string | null; contract_type_id: string | null; term: number | null; requested_amount: string | null; released_amount: string | null
  seller_id: string | null; commission_group_id: string | null; formalization: string | null; physical_received_at: string | null; physical_bank_at: string | null
  has_calc: boolean; received: string | null; company: string | null; originator: string | null; has_po: boolean; rule_amount: string | null; payable: string | null
  overridden: boolean; repasse: string
}
const ZERO = fromDecimalString('0')
const dec = (v: string | null | undefined) => (v ? fromDecimalString(v) : ZERO)
// Money goes to the sheet as a number with 2 decimals, so it sums in Excel (as the Repasse export does).
const cash = (v: Rational | string | null | undefined) => v === null || v === undefined ? null : Number(toDecimalString(typeof v === 'string' ? dec(v) : v, 2))
const day = (iso: string | null) => iso ? new Date(iso.length === 10 ? `${iso}T12:00:00Z` : iso).toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' }) : ''
const REPASSE: Record<string, string> = { pago: 'Pago ao vendedor', creditado: 'A pagar ao vendedor', aguardando: 'Não pago ao vendedor', sem_repasse: 'Sem repasse' }

// Excel of Contratos: every contract of the current filters (not only the page on screen), read through the caller's
// RLS by the same contract_list. Company values only for finance; "Alterado" only for the Administrador.
export async function GET(req: NextRequest) {
  const { supabase, access, membership } = await requireAppContext()
  const finance = can(access, 'financeiro.view')
  const owner = atLeast(membership.role, 'admin')
  const get = (k: string) => req.nextUrl.searchParams.get(k) ?? ''
  const f = contractFilters(get, situationFilter(get('situacao')))

  const [{ data, error }, { data: banks }, { data: agreements }, { data: sellers }, { data: groups }, { data: stages }, { data: types }] = await Promise.all([
    supabase.rpc('contract_list', { p_org: membership.organization_id, p_filters: rpcFilters(f, { excel: '1' }), p_limit: EXCEL_MAX, p_page: 1 }),
    supabase.from('organization_banks').select('id,name'),
    supabase.from('organization_agreements').select('id,name'),
    supabase.from('commercial_sellers').select('id,name'),
    supabase.from('commission_groups').select('id,name'),
    supabase.from('operational_stages').select('id,name'),
    supabase.from('contract_types').select('id,name'),
  ])
  if (error) return new Response('Não foi possível gerar o Excel agora. Tente de novo em instantes.', { status: 500 })
  const result = (data ?? { total: 0, rows: [] }) as { total: number; rows: Row[] }
  const name = (list: { id: string; name: string }[] | null) => { const m = new Map((list ?? []).map(x => [x.id, x.name])); return (id: string | null) => (id ? m.get(id) ?? '' : '') }
  const bank = name(banks), agreement = name(agreements), seller = name(sellers), group = name(groups), stage = name(stages), type = name(types)

  const wb = new ExcelJS.Workbook()
  const ws = wb.addWorksheet('Contratos')
  const head = ['Nº do contrato (ADE)', 'Cliente', 'CPF', 'Cadastro', 'Pago ao cliente', 'Situação', 'Banco', 'Convênio', 'Tabela', 'Tipo de contrato', 'Prazo',
    'Valor bruto', 'Valor líquido', 'Vendedor', 'Grupo', 'Formalização',
    ...(finance ? ['Empresa recebe', 'Vendedor recebe', 'Margem', 'Repasse'] : []), ...(finance && owner ? ['Repasse alterado'] : [])]
  ws.addRow(head)
  ws.getRow(1).font = { bold: true }
  for (const r of result.rows ?? []) {
    const sellerGets = r.has_po ? dec(r.payable) : dec(r.originator)
    const margin = r.has_po ? add(dec(r.company), sub(dec(r.rule_amount), dec(r.payable))) : dec(r.company)
    ws.addRow([r.external_proposal_id ?? '', r.full_name ?? '', formatCpf(r.cpf), day(r.created_at), day(r.paid_to_client_on),
      situationLabel(r.situation, { stageName: r.case_id && r.current_stage_id ? stage(r.current_stage_id) : null }),
      bank(r.bank_id), agreement(r.agreement_id), r.table_name ?? '', type(r.contract_type_id), r.term ?? '',
      cash(r.requested_amount), cash(r.released_amount), seller(r.seller_id), group(r.commission_group_id),
      r.formalization === 'physical' ? (r.physical_bank_at ? 'Física · no banco' : r.physical_received_at ? 'Física · recebido' : 'Física · pendente') : r.formalization === 'digital' ? 'Digital' : '',
      ...(finance ? (r.has_calc ? [cash(r.received), cash(sellerGets), cash(margin), REPASSE[r.repasse] ?? ''] : [null, null, null, 'Comissão não calculada']) : []),
      ...(finance && owner ? [r.overridden ? 'Sim' : ''] : [])])
  }
  ws.columns = head.map(h => ({ width: Math.min(40, Math.max(12, h.length + 2)) }))
  for (const h of ['Valor bruto', 'Valor líquido', 'Empresa recebe', 'Vendedor recebe', 'Margem']) {
    const i = head.indexOf(h)
    if (i >= 0) ws.getColumn(i + 1).numFmt = '#,##0.00'
  }
  if ((result.total ?? 0) > EXCEL_MAX) ws.addRow([`Mostrando ${EXCEL_MAX} de ${result.total} contratos. Use mais filtros para ver o restante.`])
  const buf = await wb.xlsx.writeBuffer()
  return new Response(buf as ArrayBuffer, {
    headers: {
      'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'Content-Disposition': `attachment; filename="contratos-${todaySP()}.xlsx"`,
      'Cache-Control': 'no-store',
    },
  })
}

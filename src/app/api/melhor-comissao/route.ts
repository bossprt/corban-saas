import type { NextRequest } from 'next/server'
import ExcelJS from 'exceljs'
import { requireAppContext } from '@/lib/appContext'
import { atLeast, canViewCommission } from '@/lib/rbac'
import { todaySP } from '@/lib/dates'
import { decimalBr, rangeText, termText } from '@/lib/commission/tableValues'
import { baseLabel } from '@/lib/commission/tableSheet'
import { fromUnits, loadBestOptions, readBestFilters, searchBest } from '@/lib/commission/bestCommission'

export const dynamic = 'force-dynamic'

const num = (n: bigint) => decimalBr(fromUnits(n))
const money = (n: bigint) => n ? decimalBr(fromUnits(n), true) : ''
const dateBr = (iso: string | null) => iso ? new Date(iso).toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' }) : ''

// Excel of the "Melhor comissão" search: the same lines, the same order.
export async function GET(req: NextRequest) {
  const { supabase, membership } = await requireAppContext()
  if (!atLeast(membership.role, 'supervisor') || !canViewCommission(membership.role)) return new Response('Sem permissão', { status: 403 })
  const opts = await loadBestOptions(supabase)
  const f = readBestFilters(k => req.nextUrl.searchParams.get(k) ?? '', todaySP())
  if (!f.grupo || !opts.groups.some(g => g.id === f.grupo)) f.grupo = opts.groups[0]?.id ?? ''
  if (!f.convenio && !f.banco) return new Response('Escolha o convênio ou o banco.', { status: 400 })
  const { rows } = await searchBest(supabase, f, opts.currentRule)
  const typeName = new Map(opts.types.map(t => [t.id, t.name]))
  const group = opts.groups.find(g => g.id === f.grupo)?.name ?? 'Grupo'

  const wb = new ExcelJS.Workbook()
  const ws = wb.addWorksheet('Melhor comissão')
  const head = ['Banco', 'Convênio', 'Promotora parceira', 'Tabela', 'Código', 'Formalização', 'Tipo de contrato', 'Prazo', 'Valor',
    `${group} à vista (%)`, `${group} total (%)`, `${group} fixo (R$)`, 'Empresa à vista (%)', 'Empresa total (%)', 'Empresa fixo (R$)', 'Margem (%)', 'Base de cálculo', 'Vigência inicial', 'Vigência final']
  ws.addRow(head)
  ws.getRow(1).font = { bold: true }
  for (const r of rows) ws.addRow([r.bank, r.agreement, r.provider ?? '', r.tableName, r.tableCode ?? '', r.formalization === 'physical' ? 'Física' : 'Digital',
    typeName.get(r.typeId) ?? '', termText(r.termMin, r.termMax), r.amountMin === null && r.amountMax === null ? '' : rangeText(r.amountMin, r.amountMax),
    num(r.group.upfrontPct), num(r.group.totalPct), money(r.group.fixed), num(r.company.upfrontPct), num(r.company.totalPct), money(r.company.fixed),
    num(r.company.totalPct - r.group.totalPct), baseLabel(r.base), dateBr(r.effectiveFrom), dateBr(r.effectiveUntil)])
  ws.columns = head.map(h => ({ width: Math.min(40, Math.max(12, h.length + 2)) }))
  const buf = await wb.xlsx.writeBuffer()
  return new Response(buf as ArrayBuffer, {
    headers: {
      'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'Content-Disposition': `attachment; filename="melhor-comissao-${f.data}.xlsx"`,
      'Cache-Control': 'no-store',
    },
  })
}

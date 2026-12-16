import type { NextRequest } from 'next/server'
import ExcelJS from 'exceljs'
import { requireAppContext } from '@/lib/appContext'
import { atLeast } from '@/lib/rbac'
import { todaySP } from '@/lib/dates'
import { isUuid } from '@/lib/team'
import { certificateText, normalizeLogin } from '@/lib/sellerBankLogins'

export const dynamic = 'force-dynamic'

const fold = (v: string) => v.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim()
const dateBr = (iso: string | null) => (iso ? iso.split('-').reverse().join('/') : '')

// Excel of Usuários nos bancos, with the screen's filters. The filters come by POST: a login may be a CPF, and a CPF
// never goes in the address. Supervisor and up (RLS applies too).
export async function POST(req: NextRequest) {
  const { supabase, organization, membership } = await requireAppContext()
  if (!atLeast(membership.role, 'supervisor')) return new Response('Sem permissão', { status: 403 })
  const form = await req.formData()
  const get = (k: string) => String(form.get(k) ?? '').trim()
  const login = normalizeLogin(get('login')).slice(0, 80), digits = get('login').replace(/\D/g, '')
  const banco = isUuid(get('banco')) ? get('banco') : '', vendedor = isUuid(get('vendedor')) ? get('vendedor') : ''
  const obs = fold(get('obs')).slice(0, 100), situacao = ['ativos', 'desativados', 'todos'].includes(get('situacao')) ? get('situacao') : 'ativos'

  const [{ data: rows, error }, { data: banks }, { data: sellers }] = await Promise.all([
    supabase.from('seller_bank_logins').select('seller_id,bank_id,login,certificate_number,certificate_valid_until,note,is_active').eq('organization_id', organization.id),
    supabase.from('organization_banks').select('id,name'),
    supabase.from('commercial_sellers').select('id,name,code'),
  ])
  if (error) return new Response('Não foi possível gerar o Excel agora. Tente de novo em instantes.', { status: 500 })
  const bankOf = new Map((banks ?? []).map(b => [b.id, b.name as string]))
  const sellerOf = new Map((sellers ?? []).map(s => [s.id, `${s.code ? `${String(s.code).padStart(3, '0')} · ` : ''}${s.name}`]))
  const today = todaySP()
  const list = (rows ?? []).filter(r => (!login || fold(r.login).includes(login) || (!!digits && r.login.replace(/\D/g, '').includes(digits)))
    && (!banco || r.bank_id === banco) && (!vendedor || r.seller_id === vendedor) && (!obs || fold(r.note ?? '').includes(obs))
    && (situacao === 'todos' || (situacao === 'ativos') === r.is_active))
    .sort((a, b) => (sellerOf.get(a.seller_id) ?? '').localeCompare(sellerOf.get(b.seller_id) ?? '', 'pt-BR') || a.login.localeCompare(b.login))

  const wb = new ExcelJS.Workbook()
  const ws = wb.addWorksheet('Usuários nos bancos')
  const head = ['Vendedor', 'Banco', 'Usuário no banco', 'Nº do certificado', 'Validade do certificado', 'Aviso', 'Observação', 'Situação']
  ws.addRow(head)
  ws.getRow(1).font = { bold: true }
  for (const r of list) ws.addRow([sellerOf.get(r.seller_id) ?? '', bankOf.get(r.bank_id) ?? '', r.login, r.certificate_number ?? '', dateBr(r.certificate_valid_until),
    r.is_active ? certificateText(r.certificate_valid_until, today) : '', r.note ?? '', r.is_active ? 'Ativo' : 'Desativado'])
  ws.columns = head.map(h => ({ width: Math.max(14, h.length + 4) }))
  const buf = await wb.xlsx.writeBuffer()
  return new Response(buf as ArrayBuffer, {
    headers: {
      'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'Content-Disposition': `attachment; filename="usuarios-nos-bancos-${today}.xlsx"`,
      'Cache-Control': 'no-store',
    },
  })
}

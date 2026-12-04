import { normalize } from './contract-layout'
import type { BevicredMeta } from './bevicred-production'

// Banco Valor production read from the Titan portal (valorfinanciamentos.titan.ceoslab.app), as contract lines
// (owner, 04/12/2026). The portal has no export, so the server reads its JSON API with the company's portal login.
// The portal "Código externo da operação" is the bank's number, the one the Valor commission report carries, so it is
// the contract's ADE (digits only; the screen shows it with a "#"). An operation without it is not synced with the bank
// yet and waits for a later search. The portal does not name the seller (every operation is created by the company's
// portal user): contracts come without a seller and the team picks it in Corban. The product + "variante" (the Valor
// table, as "6-11X") is the key the owner's table choice is remembered by.

// The fields the import reads from GET /api/operations/{id} (shape seen on 04/12/2026).
export type ValorOperation = {
  id?: number | null; externalOperationCode?: string | null; acceptanceDate?: string | null; markedAsPaidAt?: string | null
  installmentQuantity?: number | null; requestedValue?: number | string | null; disbursementAmount?: number | string | null
  installmentValueWithIOF?: number | string | null; refinancedValue?: number | string | null
  operationStatus?: { text?: string | null; code?: string | null } | null
  product?: { name?: string | null } | null; productVariant?: { name?: string | null } | null
  customer?: {
    registrationNumber?: string | null
    person?: { fullName?: string | null; documentNumber?: string | null; mobilePhoneNumber?: string | null; email?: string | null
      birthdate?: string | null; mothersFullName?: string | null; fathersFullName?: string | null } | null
  } | null
  companyLegalName?: string | null
}

const text = (v: unknown) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim() : '')

// Money as decimal text, never float math: JSON numbers with two decimals print back exactly ("1979.9" -> "1979.90").
export function moneyText(v: unknown): string {
  const s = typeof v === 'number' ? (Number.isFinite(v) ? String(v) : '') : text(v)
  const m = /^(-?\d+)(?:\.(\d{1,2}))?$/.exec(s)
  if (!m || /^-/.test(s)) return ''
  const cents = (m[2] ?? '').padEnd(2, '0')
  return /^0+$/.test(m[1]) && cents === '00' ? '' : `${m[1].replace(/^0+(?=\d)/, '')}.${cents}`
}

// "900101" (the portal may show "#900101"; spaces and leading zeros are not part of the number).
export const valorAde = (v: unknown) => text(v).replace(/^#/, '').replace(/\s+/g, '').replace(/^0+(?=\d)/, '')

// The calendar day in São Paulo of a portal instant ("2026-07-25T02:59:59Z" is 24/07 in Brazil).
export function dayInSaoPaulo(iso: string): string {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ''
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit' }).format(d)
}

// Portal status -> the stage name the contract import understands. Proposed on 04/12/2026 from the portal's 38
// statuses; null leaves the operation out (the portal's own test status).
const PAID = ['pago']
const APPROVED = ['a pagar', 'aguardando pagamento', 'aprovado', 'apr. comite', 'assinado', 'averbacao', 'cad. aprov. valor bank', 'sucesso valor card']
const PENDING = ['pendente', 'pend. comite', 'pendente averbacao', 'documentacao', 'erro averbacao', 'erro envio assinatura',
  'erro no pagamento', 'erro valor card', 'aguardando agente', 'aguard optante']
const REJECTED = ['recusado', 'reprovado', 'rec. comite', 'cad. rep. valor bank']
const CANCELLED = ['cancelada', 'cancelada paga', 'cancelado barramento']
export function valorStage(status: string): string | null {
  const s = normalize(status).replace(/\s+/g, ' ')
  if (s === 'teste') return null
  if (PAID.includes(s)) return 'Paga'
  if (APPROVED.includes(s)) return 'Aprovada'
  if (PENDING.includes(s)) return 'Pendência'
  if (REJECTED.includes(s)) return 'Recusada'
  if (CANCELLED.includes(s)) return 'Cancelada'
  return 'Em análise no banco'
}

export type ValorMeta = BevicredMeta & { portalId: string }

const HEADER = ['CPF', 'Nome', 'Tabela', 'Prazo', 'Valor solicitado', 'Valor liberado', 'Valor da parcela', 'Nº contrato/ADE', 'Tipo',
  'Etapa', 'Pago ao cliente em', 'Data de nascimento', 'Nome da mãe', 'Nome do pai', 'Celular', 'E-mail', 'Matrícula', 'Órgão']

// The operations as a sheet the contract import reads (Corban template headers) and the meta of each line in the same
// order. Operations without the bank's number or with the test status are counted apart, not turned into lines.
export function valorSheet(ops: ValorOperation[], institution: string): { rows: string[][]; meta: ValorMeta[]; waiting: number; ignored: number } {
  const rows: string[][] = [HEADER]
  const meta: ValorMeta[] = []
  let waiting = 0, ignored = 0
  const seen = new Set<string>()
  for (const op of ops) {
    const status = text(op.operationStatus?.text)
    const stage = valorStage(status)
    if (stage === null) { ignored++; continue }
    const ade = valorAde(op.externalOperationCode)
    if (!ade) { waiting++; continue }
    if (seen.has(ade)) continue
    seen.add(ade)
    const p = op.customer?.person
    const registration = text(op.customer?.registrationNumber)
    const product = text(op.product?.name)
    const variant = text(op.productVariant?.name)
    const operation = [product, variant].filter(Boolean).join(' · ')
    const paidOn = stage === 'Paga' && op.markedAsPaidAt ? dayInSaoPaulo(op.markedAsPaidAt) : ''
    rows.push([
      text(p?.documentNumber), text(p?.fullName), '', op.installmentQuantity ? String(op.installmentQuantity) : '',
      moneyText(op.requestedValue), moneyText(op.disbursementAmount), moneyText(op.installmentValueWithIOF), ade,
      moneyText(op.refinancedValue) ? 'Refin' : '', stage, paidOn, text(p?.birthdate), text(p?.mothersFullName),
      text(p?.fathersFullName), text(p?.mobilePhoneNumber), text(p?.email).toLowerCase(), registration,
      registration ? text(op.companyLegalName) : '',
    ])
    meta.push({
      credential: 'Portal Valor', institution, operation, operationKey: normalize(operation), tableName: '',
      partnerCode: '', partnerName: '', status: status || 'sem status', portalId: op.id ? String(op.id) : '',
    })
  }
  return { rows, meta, waiting, ignored }
}

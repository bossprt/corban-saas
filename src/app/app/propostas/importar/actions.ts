'use server'

import { revalidatePath } from 'next/cache'
import { requireAppContext } from '@/lib/appContext'
import { canImportContracts } from '@/lib/access'
import { CONTRACT_LAYOUTS } from '@/lib/imports/contract-layout'
import { resolveContracts, writeContracts, type ImportResult } from '@/lib/imports/contract-import.server'
import { withValorLease } from '@/lib/valor-auto.server'

export type { ImportResult, PreviewLine } from '@/lib/imports/contract-import.server'

const NO_IMPORT = 'Seu perfil não importa contratos. Peça ao administrador.'

export async function previewContracts(formData: FormData): Promise<ImportResult> {
  const ctx = await requireAppContext()
  if (!canImportContracts(ctx.access)) return { error: NO_IMPORT, fileIssues: [], ignored: [], tooMany: false, lines: [] }
  return (await resolveContracts(ctx, formData)).result
}

// Writes the confirmed lines (see writeContracts). The Valor portal import takes the company's lease first, shared with
// the 3-hour job, so the two never write the same contracts at the same time.
export async function importContracts(formData: FormData): Promise<ImportResult> {
  const ctx = await requireAppContext()
  if (!canImportContracts(ctx.access)) return { error: NO_IMPORT, fileIssues: [], ignored: [], tooMany: false, lines: [] }
  const valor = CONTRACT_LAYOUTS.find(l => l.key === String(formData.get('layout') ?? ''))?.api === 'valor'
  const out = valor
    ? await withValorLease(ctx.organization.id, 'manual', alive => writeContracts(ctx, formData, { alive }))
    : await writeContracts(ctx, formData)
  if (out === 'busy') return { error: 'A busca automática da Valor está rodando agora. Tente de novo em alguns minutos.', fileIssues: [], ignored: [], tooMany: false, lines: [] }
  revalidatePath('/app/propostas')
  const result: ImportResult = { ...out }
  delete (result as { waiting?: number }).waiting
  delete (result as { stopped?: boolean }).stopped
  return out.stopped ? { ...result, notices: [...(result.notices ?? []), 'A importação parou no meio: confira e busque de novo.'] } : result
}

'use server'

import { revalidatePath } from 'next/cache'
import { requireAppContext } from '@/lib/appContext'

// One use per key: leads (CRM, site), contracts (a bank or partner system such as NASP) or the Pix receipts reader.
const SCOPES = ['leads.write', 'contracts.write', 'proofs.write', 'contracts.read']

export type CreateKeyState = { key?: string; error?: string }

// Returns the new key to the page state (shown once); it never goes into a URL, a redirect or a log.
export async function createApiKey(_prev: CreateKeyState, formData: FormData): Promise<CreateKeyState> {
  const { supabase, organization, membership } = await requireAppContext()
  if (membership.role !== 'admin') return { error: 'Somente o administrador cria chaves.' }
  const name = String(formData.get('name') ?? '').trim()
  if (name.length < 2 || name.length > 60) return { error: 'Dê um nome à chave (2 a 60 caracteres), por exemplo DeskcommCRM.' }
  const scope = String(formData.get('scope') ?? 'leads.write')
  if (!SCOPES.includes(scope)) return { error: 'Escolha o uso da chave.' }
  const { data, error } = await supabase.rpc('create_api_key', { p_org: organization.id, p_name: name, p_scopes: [scope] })
  if (error) return { error: 'Não foi possível criar a chave. Nada foi alterado.' }
  const row = (Array.isArray(data) ? data[0] : data) as { api_key?: string } | null
  revalidatePath('/app/configuracao/api')
  return row?.api_key ? { key: row.api_key } : { error: 'Não foi possível criar a chave.' }
}

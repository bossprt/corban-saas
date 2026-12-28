import { lookupContracts } from '@/lib/contracts/lookup-api'
import { createAdminClient } from '@/lib/supabaseAdmin'

// Public API v1, read only: PROSESP contracts of one CPF (first user: Mel). See lib/contracts/lookup-api.
export const dynamic = 'force-dynamic'

export async function POST(request: Request) {
  return lookupContracts(request, { rpc: (fn, args) => createAdminClient().rpc(fn, args) })
}

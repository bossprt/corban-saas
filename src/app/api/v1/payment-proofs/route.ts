import { ingestProofs } from '@/lib/finance/proof-api'
import { proofDeps } from '@/lib/finance/proof-deps.server'

// Public API v1: receipts of Pix sent, from the company's own e-mail reader. See lib/finance/proof-api.
export const dynamic = 'force-dynamic'

export async function POST(request: Request) {
  return ingestProofs(request, proofDeps(request))
}

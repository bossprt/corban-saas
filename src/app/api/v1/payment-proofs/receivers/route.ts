import { listReceivers } from '@/lib/finance/proof-api'
import { proofDeps } from '@/lib/finance/proof-deps.server'

// Public API v1: scrambled fingerprints of the registered receivers, so the e-mail reader sends only their Pix.
export const dynamic = 'force-dynamic'

export async function GET(request: Request) {
  return listReceivers(request, proofDeps(request))
}

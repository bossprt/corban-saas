import 'server-only'
import { createAdminClient } from '@/lib/supabaseAdmin'
import { askTelegram, sendTelegram } from '@/lib/telegram.server'
import type { ProofDeps } from './proof-api'

export const proofDeps = (request: Request): ProofDeps => ({
  rpc: (fn, args) => createAdminClient().rpc(fn, args),
  notify: sendTelegram,
  ask: askTelegram,
  // The configured address wins; the request's own host only ever reaches the owner's chat.
  siteUrl: (process.env.NEXT_PUBLIC_SITE_URL || new URL(request.url).origin).replace(/\/+$/, ''),
})

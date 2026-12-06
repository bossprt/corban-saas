import { createHash, timingSafeEqual } from 'node:crypto'
import { NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabaseAdmin'
import { runValorAuto, type AutoOutcome } from '@/lib/valor-auto.server'

// Busca automática no portal da Valor, every 3 hours (vercel.json). Called only by Vercel Cron with
// "Authorization: Bearer <CRON_SECRET>"; anything else gets 401, and a missing secret refuses everything. One company at
// a time, each checked again inside runValorAuto; a company left out by the time budget is visited on the next run.
// Vercel may skip or repeat a call: every run is safe to repeat (same contract number is never created twice, a move
// happens only from the stage the search saw, and one company runs one search at a time).
export const dynamic = 'force-dynamic'
export const maxDuration = 300

const BUDGET_MS = 240_000

function authorized(header: string | null): boolean {
  const secret = process.env.CRON_SECRET?.trim()
  if (!secret || secret.length < 16 || !header) return false
  const a = createHash('sha256').update(header).digest()
  const b = createHash('sha256').update(`Bearer ${secret}`).digest()
  return timingSafeEqual(a, b)
}

export async function GET(request: Request) {
  if (!authorized(request.headers.get('authorization'))) return NextResponse.json({ error: 'unauthorized' }, { status: 401 })
  const started = Date.now()
  const { data, error } = await createAdminClient().rpc('valor_auto_due_companies')
  if (error) return NextResponse.json({ error: 'unavailable' }, { status: 503 })
  const orgs = (Array.isArray(data) ? data : []).filter((x): x is string => typeof x === 'string')
  const outcomes: AutoOutcome[] = []
  let left = 0
  for (const org of orgs) {
    if (Date.now() - started > BUDGET_MS) { left++; continue }
    outcomes.push(await runValorAuto(org).catch((): AutoOutcome => ({ org, status: 'failed', reason: 'unexpected' })))
  }
  // Only counts in the answer and the logs: no names, numbers or personal data.
  const summary = { companies: orgs.length, done: outcomes.filter(o => o.status === 'done').length,
    failed: outcomes.filter(o => o.status === 'failed').length, busy: outcomes.filter(o => o.status === 'busy').length,
    skipped: outcomes.filter(o => o.status === 'skipped').length, left }
  console.log('valor-auto', JSON.stringify(summary))
  return NextResponse.json(summary)
}

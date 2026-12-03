import { NextResponse } from 'next/server'
import { requireAppContext } from '@/lib/appContext'
import { createAdminClient } from '@/lib/supabaseAdmin'
import { anthropicConfigured, createAnthropicProvider } from '@/lib/llm/anthropic'
import { ASSISTANT_MODEL } from '@/lib/assistant/pricing'
import { BadRequest, MAX_BODY_BYTES, parseHistory } from '@/lib/assistant/sanitize'
import { runQuestion, type Meter } from '@/lib/assistant/run'
import type { ToolDb } from '@/lib/assistant/tools'

// AI assistant, stage 1 (ADR-0074): read-only answers about the active company.
// Identity and company come from the server-verified session; the browser's org id must match the active one.
export const maxDuration = 60

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/

function json(status: number, body: Record<string, unknown>) {
  return NextResponse.json(body, { status, headers: { 'Cache-Control': 'no-store' } })
}

function sameOrigin(req: Request): boolean {
  const site = req.headers.get('sec-fetch-site')
  if (site && site !== 'same-origin') return false
  const origin = req.headers.get('origin')
  if (!origin) return site === 'same-origin'
  try { return new URL(origin).host === new URL(req.url).host || origin === process.env.NEXT_PUBLIC_SITE_URL?.replace(/\/+$/, '') } catch { return false }
}

export async function POST(req: Request) {
  if (!sameOrigin(req)) return json(403, { error: 'origem_invalida' })
  const raw = await req.text()
  if (raw.length > MAX_BODY_BYTES) return json(413, { error: 'mensagem_longa' })
  let body: { question_id?: unknown; org_id?: unknown; history?: unknown }
  try { body = JSON.parse(raw) } catch { return json(400, { error: 'requisicao_invalida' }) }

  const ctx = await requireAppContext()
  if (typeof body.org_id !== 'string' || body.org_id !== ctx.organization.id) return json(409, { error: 'empresa_trocada' })
  if (typeof body.question_id !== 'string' || !UUID.test(body.question_id)) return json(400, { error: 'requisicao_invalida' })
  let history
  try { history = parseHistory(body.history) } catch (e) { return json(400, { error: e instanceof BadRequest ? e.message : 'requisicao_invalida' }) }
  if (!anthropicConfigured()) return json(503, { error: 'ai_unavailable' })

  const org = ctx.organization.id
  const user = ctx.user.id
  const admin = createAdminClient()
  const call = async (fn: string, args: Record<string, unknown>) => {
    const { data, error } = await admin.rpc(fn, args)
    if (error) throw new Error(error.message)
    return data
  }
  const meter: Meter = {
    begin: async q => (await call('ai_assistant_begin', { p_org: org, p_user: user, p_question: q })) as { created: boolean; status: string },
    check: async q => {
      const r = await call('ai_assistant_check', { p_org: org, p_user: user, p_question: q })
      return typeof r === 'string' && r ? r : null
    },
    reserve: async (q, attempt, model, priceVersion, credits) => String(await call('ai_assistant_reserve', {
      p_org: org, p_user: user, p_question: q, p_attempt: attempt, p_model: model, p_price_version: priceVersion, p_credits: credits,
    })),
    settle: async (op, status, s) => { await call('ai_assistant_settle', {
      p_op: op, p_status: status, p_input: s.input, p_cache_read: s.cacheRead, p_cache_write: s.cacheWrite, p_output: s.output,
      p_cost_micro: s.costMicro.toString(), p_credits: s.credits,
    }) },
    opStatus: async op => (await call('ai_assistant_op_status', { p_op: op })) as { outcome: string | null } | null,
    close: async (q, status) => { await call('ai_assistant_close_question', { p_question: q, p_status: status }) },
  }

  const result = await runQuestion({
    provider: createAnthropicProvider(ASSISTANT_MODEL),
    meter,
    toolCtx: { db: ctx.supabase as unknown as ToolDb, org },
    question: body.question_id,
    history,
  })

  const { data: status } = await ctx.supabase.rpc('ai_assistant_my_status', { p_org: org })
  const st = status && typeof status === 'object' ? status as { used_month?: number | null; limit?: number | null } : null
  const usage = st ? { used_month: st.used_month ?? null, limit: st.limit ?? null } : {}
  switch (result.kind) {
    case 'answer': return json(200, { reply: result.reply, links: result.links, ...usage })
    case 'duplicate': return json(409, { error: 'pergunta_repetida', status: result.status, ...usage })
    case 'refused': return json(result.reason === 'ai_rate_limited' || result.reason === 'ai_call_in_flight' ? 429 : 403, { error: result.reason, ...usage })
    default: return json(503, { error: 'ai_unavailable', reply: result.reply ?? null, links: result.links, ...usage })
  }
}

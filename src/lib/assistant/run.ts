import { ProviderNotSent, ProviderOutcomeUnknown, type LLMProvider, type LlmMessage } from '../llm/provider'
import { ASSISTANT_SYSTEM_PROMPT } from './prompt'
import { MAX_OUTPUT_TOKENS, PRICE_TABLE_VERSION, ceilingCredits, costMicroUsd, creditsFor } from './pricing'
import { cleanReply, safeLinks, type Link, type Turn } from './sanitize'
import { ASSISTANT_TOOLS, runTool, toolResultText, type ToolCtx } from './tools'

// The question loop (ADR-0074). Metering goes through `meter` (server-only RPCs with the service role); tools run with the
// user's own client inside `toolCtx`. At most MAX_CALLS paid calls per question; one reservation before each call.

export const MAX_CALLS = 5

export type Settle = { input: number; cacheRead: number; cacheWrite: number; output: number; costMicro: bigint; credits: number }

export interface Meter {
  begin(question: string): Promise<{ created: boolean; status: string }>
  // Re-check access before each provider call (count_tokens included): null when allowed, otherwise the reason.
  check(question: string): Promise<string | null>
  reserve(question: string, attempt: number, model: string, priceVersion: string, credits: number): Promise<string>
  settle(op: string, status: 'settled' | 'unknown', s: Settle): Promise<void>
  opStatus(op: string): Promise<{ outcome: string | null } | null>
  close(question: string, status: 'done' | 'stopped'): Promise<void>
}

export type RunResult =
  | { kind: 'answer'; reply: string; links: Link[] }
  | { kind: 'refused'; reason: string }
  | { kind: 'duplicate'; status: string }
  | { kind: 'unavailable'; reply?: string; links: Link[] }

// Refusal reasons from the database, safe to show.
const KNOWN_REASONS = ['ai_not_member', 'ai_not_staff', 'ai_org_disabled', 'ai_not_enabled', 'ai_limit_reached', 'ai_org_cap_reached', 'ai_rate_limited', 'ai_call_in_flight', 'ai_question_closed', 'ai_question_conflict']
export function reasonOf(e: unknown): string | null {
  const msg = e instanceof Error ? e.message : String(e ?? '')
  return KNOWN_REASONS.find(r => msg.includes(r)) ?? null
}

async function settleKnown(meter: Meter, op: string, s: Settle): Promise<boolean> {
  for (let i = 0; i < 3; i++) {
    try { await meter.settle(op, 'settled', s); return true } catch {
      try { const st = await meter.opStatus(op); if (st?.outcome === 'settled') return true } catch { /* keep trying */ }
    }
  }
  return false // left reserved: it stays counted and goes to reconciliation
}

// Today's date (America/Sao_Paulo) as DD/MM/AAAA, given to the model so "este mês" or "hoje" mean the right days.
export function todaySaoPaulo(now = new Date()): string {
  const p = new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit', year: 'numeric' }).formatToParts(now)
  const v = (t: string) => p.find(x => x.type === t)?.value ?? ''
  return `${v('day')}/${v('month')}/${v('year')}`
}

export async function runQuestion(opts: { provider: LLMProvider; meter: Meter; toolCtx: ToolCtx; question: string; history: Turn[]; today?: string }): Promise<RunResult> {
  const { provider, meter, toolCtx, question } = opts
  try {
    const b = await meter.begin(question)
    if (!b.created) return { kind: 'duplicate', status: b.status }
  } catch (e) {
    return { kind: 'refused', reason: reasonOf(e) ?? 'ai_unavailable' }
  }

  // The date goes in the last user turn (not in the system prompt, which stays byte-stable for caching).
  const today = opts.today ?? todaySaoPaulo()
  const messages: LlmMessage[] = opts.history.map((t, i) => ({
    role: t.role,
    content: i === opts.history.length - 1 && t.role === 'user' ? `[Hoje é ${today}, horário de Brasília.]\n${t.content}` : t.content,
  }))
  const links: Link[] = []
  let lastText = ''
  let closeStatus: 'done' | 'stopped' = 'stopped'
  try {
    for (let attempt = 1; attempt <= MAX_CALLS; attempt++) {
      const req = { system: ASSISTANT_SYSTEM_PROMPT, tools: ASSISTANT_TOOLS, messages, maxOutputTokens: MAX_OUTPUT_TOKENS }
      let denied: string | null
      try { denied = await meter.check(question) } catch { return { kind: 'unavailable', reply: lastText || undefined, links: safeLinks(links) } }
      if (denied) {
        const reason = reasonOf(denied) ?? 'ai_unavailable'
        if (attempt > 1) return { kind: 'answer', reply: lastText || 'Parei antes de terminar: ' + reason, links: safeLinks(links) }
        return { kind: 'refused', reason }
      }

      let counted: number
      try { counted = await provider.countInputTokens(req) } catch { return { kind: 'unavailable', reply: lastText || undefined, links: safeLinks(links) } }

      let op: string
      try {
        op = await meter.reserve(question, attempt, provider.model, PRICE_TABLE_VERSION, ceilingCredits(counted))
      } catch (e) {
        const reason = reasonOf(e)
        if (attempt > 1 && reason) return { kind: 'answer', reply: lastText || 'Parei antes de terminar: ' + reason, links: safeLinks(links) }
        return reason ? { kind: 'refused', reason } : { kind: 'unavailable', links: [] }
      }

      let turn
      try {
        turn = await provider.send(req)
      } catch (e) {
        const zero: Settle = { input: 0, cacheRead: 0, cacheWrite: 0, output: 0, costMicro: BigInt(0), credits: 0 }
        if (e instanceof ProviderNotSent) await settleKnown(meter, op, zero)
        else if (e instanceof ProviderOutcomeUnknown) { try { await meter.settle(op, 'unknown', zero) } catch { /* stays open = counted */ } }
        else { try { await meter.settle(op, 'unknown', zero) } catch { /* stays open */ } }
        return { kind: 'unavailable', reply: lastText || undefined, links: safeLinks(links) }
      }

      const costMicro = costMicroUsd(turn.usage)
      const settled = await settleKnown(meter, op, { ...turn.usage, costMicro, credits: creditsFor(costMicro) })
      if (!settled) return { kind: 'unavailable', reply: (turn.text ? cleanReply(turn.text) : lastText) || undefined, links: safeLinks(links) }

      if (turn.text) lastText = cleanReply(turn.text)
      if (turn.stop === 'refusal') { closeStatus = 'done'; return { kind: 'answer', reply: 'Não posso ajudar com esse pedido.', links: [] } }
      if (turn.stop !== 'tool_use' || turn.toolCalls.length === 0) {
        closeStatus = 'done'
        return { kind: 'answer', reply: lastText || 'Não encontrei uma resposta.', links: safeLinks(links) }
      }

      messages.push({ role: 'assistant', content: turn.assistantContent })
      const results = []
      for (const call of turn.toolCalls) {
        try {
          const r = await runTool(call.name, call.input, toolCtx)
          links.push(...r.links)
          results.push({ id: call.id, content: toolResultText(r) })
        } catch {
          results.push({ id: call.id, content: JSON.stringify({ erro: 'falha_consulta' }), isError: true })
        }
      }
      messages.push(provider.toolResults(results))
    }
    closeStatus = 'done'
    return { kind: 'answer', reply: lastText || 'A pergunta precisou de passos demais. Tente algo mais específico.', links: safeLinks(links) }
  } finally {
    try { await meter.close(question, closeStatus) } catch { /* closed later by begin (2 min) */ }
  }
}

import 'server-only'
import Anthropic from '@anthropic-ai/sdk'
import { ProviderNotSent, ProviderOutcomeUnknown, type LLMProvider, type LlmMessage, type LlmRequest, type LlmTurn } from './provider'

// Anthropic adapter (ADR-0007/ADR-0074). No SDK retries: a call whose answer is lost must not be sent again.
// No server-side refusal fallback: a fallback model has other prices and would break the reserved budget; a refusal
// becomes a plain "não posso ajudar com isso" answer.
// ANTHROPIC_BASE_URL is honored only outside production (fake provider in tests).

export function anthropicConfigured(): boolean {
  return !!process.env.ANTHROPIC_API_KEY
}

export function createAnthropicProvider(model: string): LLMProvider {
  const baseURL = process.env.NODE_ENV !== 'production' && process.env.ANTHROPIC_BASE_URL_DEV ? process.env.ANTHROPIC_BASE_URL_DEV : undefined
  const client = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY, maxRetries: 0, timeout: 45_000, ...(baseURL ? { baseURL } : {}) })

  function params(req: LlmRequest) {
    const tools = req.tools.map((t, i) => ({
      name: t.name, description: t.description, input_schema: t.input_schema as Anthropic.Tool.InputSchema,
      ...(t.strict ? { strict: true } : {}),
      ...(i === req.tools.length - 1 ? { cache_control: { type: 'ephemeral' as const } } : {}),
    }))
    return {
      model,
      system: [{ type: 'text' as const, text: req.system, cache_control: { type: 'ephemeral' as const } }],
      tools: tools as Anthropic.Tool[],
      messages: req.messages as Anthropic.MessageParam[],
    }
  }

  return {
    model,
    async countInputTokens(req) {
      try {
        const r = await client.messages.countTokens(params(req))
        return r.input_tokens
      } catch {
        throw new ProviderNotSent('count_failed')
      }
    },
    async send(req, signal) {
      let res: Anthropic.Message
      try {
        res = await client.messages.create({
          ...params(req),
          max_tokens: req.maxOutputTokens,
          thinking: { type: 'adaptive' },
          output_config: { effort: 'medium' },
          tool_choice: { type: 'auto' },
        }, { signal })
      } catch (e) {
        // 4xx (bad request, auth, rate limit) are refused before running: no charge. Anything else may have run.
        if (e instanceof Anthropic.APIError && typeof e.status === 'number' && e.status >= 400 && e.status < 500) throw new ProviderNotSent(`http_${e.status}`)
        throw new ProviderOutcomeUnknown('outcome_unknown')
      }
      const u = res.usage
      const toolCalls = res.content.filter((b): b is Anthropic.ToolUseBlock => b.type === 'tool_use').map(b => ({ id: b.id, name: b.name, input: b.input }))
      const text = res.content.filter((b): b is Anthropic.TextBlock => b.type === 'text').map(b => b.text).join('\n').trim()
      const stop: LlmTurn['stop'] = res.stop_reason === 'end_turn' ? 'end' : res.stop_reason === 'tool_use' ? 'tool_use'
        : res.stop_reason === 'max_tokens' ? 'max_tokens' : res.stop_reason === 'refusal' ? 'refusal' : 'other'
      return {
        model: res.model,
        stop,
        text,
        toolCalls,
        assistantContent: res.content as unknown[],
        usage: { input: u.input_tokens ?? 0, output: u.output_tokens ?? 0, cacheRead: u.cache_read_input_tokens ?? 0, cacheWrite: u.cache_creation_input_tokens ?? 0 },
      }
    },
    toolResults(results): LlmMessage {
      return {
        role: 'user',
        content: results.map(r => ({ type: 'tool_result', tool_use_id: r.id, content: r.content, ...(r.isError ? { is_error: true } : {}) })),
      }
    },
  }
}

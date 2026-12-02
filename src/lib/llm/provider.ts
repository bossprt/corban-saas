// ADR-0007: the app talks to AI providers only through this interface. Stage 1 of the assistant has one adapter
// (Anthropic, src/lib/llm/anthropic.ts).

export type LlmTool = { name: string; description: string; input_schema: Record<string, unknown>; strict?: boolean }

// Content blocks are kept opaque: the loop appends the provider's own blocks back unchanged (required for thinking blocks).
export type LlmMessage = { role: 'user' | 'assistant'; content: string | unknown[] }

export type LlmUsage = { input: number; output: number; cacheRead: number; cacheWrite: number }

export type LlmToolCall = { id: string; name: string; input: unknown }

export type LlmTurn = {
  model: string
  stop: 'end' | 'tool_use' | 'max_tokens' | 'refusal' | 'other'
  text: string
  toolCalls: LlmToolCall[]
  assistantContent: unknown[]
  usage: LlmUsage
}

export type LlmRequest = { system: string; tools: LlmTool[]; messages: LlmMessage[]; maxOutputTokens: number }

export interface LLMProvider {
  readonly model: string
  countInputTokens(req: LlmRequest): Promise<number>
  // One paid call; never retried internally (a lost response must not be sent twice).
  send(req: LlmRequest, signal?: AbortSignal): Promise<LlmTurn>
  toolResults(results: { id: string; content: string; isError?: boolean }[]): LlmMessage
}

// Thrown when the request may have reached the provider but no usable answer came back (cost unknown).
export class ProviderOutcomeUnknown extends Error {}
// Thrown when the request certainly did not reach the provider (no cost).
export class ProviderNotSent extends Error {}

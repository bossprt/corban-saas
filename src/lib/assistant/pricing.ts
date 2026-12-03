// Price table of the AI assistant (ADR-0074). Integer math only: prices are micro-USD per 1M tokens, cost is micro-USD
// (bigint), credits are whole numbers, every rounding goes up. 1 credit = US$ 0.001 = 1,000 micro-USD.
// Source: Anthropic pricing for claude-haiku-5-5, checked on 02/12/2026. Two rate cards chosen by prompt length
// (input + cache read + cache write): up to 100K tokens input $0.10/M, output $0.50/M; above 100K, 5x ($0.50/M, $2.50/M).
// Cache read = 0.1 x input, cache write (5 min) = 1.25 x input. Change the version whenever a price changes; every
// operation stores the version it used.

export const ASSISTANT_MODEL = 'claude-haiku-5-5'
export const PRICE_TABLE_VERSION = 'haiku-5-5@2026-12-02'
export const MAX_OUTPUT_TOKENS = 2000

const SHORT_PROMPT_LIMIT = 100_000

const PER_MILLION_SHORT = {
  input: BigInt(100000),
  output: BigInt(500000),
  cacheRead: BigInt(10000),
  cacheWrite: BigInt(125000),
} as const

const PER_MILLION_LONG = {
  input: BigInt(500000),
  output: BigInt(2500000),
  cacheRead: BigInt(50000),
  cacheWrite: BigInt(625000),
} as const

export type TokenUsage = { input: number; output: number; cacheRead: number; cacheWrite: number }

const MICRO_PER_CREDIT = BigInt(1000)
const MILLION = BigInt(1000000)

function whole(n: number): bigint {
  if (!Number.isFinite(n) || n < 0) throw new Error('invalid_token_count')
  return BigInt(Math.ceil(n))
}

function ceilDiv(a: bigint, b: bigint): bigint {
  return a === BigInt(0) ? BigInt(0) : (a + b - BigInt(1)) / b
}

function rates(promptTokens: bigint) {
  return promptTokens > BigInt(SHORT_PROMPT_LIMIT) ? PER_MILLION_LONG : PER_MILLION_SHORT
}

export function costMicroUsd(u: TokenUsage): bigint {
  const input = whole(u.input), output = whole(u.output), cacheRead = whole(u.cacheRead), cacheWrite = whole(u.cacheWrite)
  const p = rates(input + cacheRead + cacheWrite)
  const sum = input * p.input + output * p.output + cacheRead * p.cacheRead + cacheWrite * p.cacheWrite
  return ceilDiv(sum, MILLION)
}

export function creditsFor(costMicro: bigint): number {
  if (costMicro < BigInt(0)) throw new Error('invalid_cost')
  return Number(ceilDiv(costMicro, MICRO_PER_CREDIT))
}

// Budget reserved before one call: counted input with a 10% + 256 token margin, priced at the most expensive input
// category (cache write) of the rate card that margin falls in, plus the full output allowance. The model accepts at most
// 1M input tokens, so one reservation stays far below the 5,000-credit bound per call (~700 credits at 1M).
export function ceilingCredits(countedInputTokens: number, maxOutputTokens = MAX_OUTPUT_TOKENS): number {
  const input = ceilDiv(whole(countedInputTokens) * BigInt(11), BigInt(10)) + BigInt(256)
  const p = rates(input)
  const cost = ceilDiv(input * p.cacheWrite + whole(maxOutputTokens) * p.output, MILLION)
  return Math.max(1, creditsFor(cost))
}

// Price table of the AI assistant (ADR-0074). Integer math only: prices are micro-USD per 1M tokens, cost is micro-USD
// (bigint), credits are whole numbers, every rounding goes up. 1 credit = US$ 0.01 = 10,000 micro-USD.
// Source: Anthropic pricing for claude-opus-5-5 (input $4/M, output $20/M, cache read $0.20/M, cache write 5 min = 1.25 x input),
// checked on 02/12/2026. Change the version whenever a price changes; every operation stores the version it used.

export const ASSISTANT_MODEL = 'claude-opus-5-5'
export const PRICE_TABLE_VERSION = 'opus-5-5@2026-12-02'
export const MAX_OUTPUT_TOKENS = 2000

const PER_MILLION = {
  input: BigInt(4000000),
  output: BigInt(20000000),
  cacheRead: BigInt(200000),
  cacheWrite: BigInt(5000000),
} as const

export type TokenUsage = { input: number; output: number; cacheRead: number; cacheWrite: number }

const MICRO_PER_CREDIT = BigInt(10000)
const MILLION = BigInt(1000000)

function whole(n: number): bigint {
  if (!Number.isFinite(n) || n < 0) throw new Error('invalid_token_count')
  return BigInt(Math.ceil(n))
}

function ceilDiv(a: bigint, b: bigint): bigint {
  return a === BigInt(0) ? BigInt(0) : (a + b - BigInt(1)) / b
}

export function costMicroUsd(u: TokenUsage): bigint {
  const sum = whole(u.input) * PER_MILLION.input + whole(u.output) * PER_MILLION.output
    + whole(u.cacheRead) * PER_MILLION.cacheRead + whole(u.cacheWrite) * PER_MILLION.cacheWrite
  return ceilDiv(sum, MILLION)
}

export function creditsFor(costMicro: bigint): number {
  if (costMicro < BigInt(0)) throw new Error('invalid_cost')
  return Number(ceilDiv(costMicro, MICRO_PER_CREDIT))
}

// Budget reserved before one call: counted input with a 10% + 256 token margin, priced at the most expensive input
// category (cache write), plus the full output allowance.
export function ceilingCredits(countedInputTokens: number, maxOutputTokens = MAX_OUTPUT_TOKENS): number {
  const input = Math.ceil(whole(countedInputTokens) === BigInt(0) ? 256 : Number(whole(countedInputTokens)) * 1.1 + 256)
  const cost = ceilDiv(BigInt(input) * PER_MILLION.cacheWrite + whole(maxOutputTokens) * PER_MILLION.output, MILLION)
  return Math.max(1, creditsFor(cost))
}

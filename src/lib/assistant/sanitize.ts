// Untrusted input of the AI assistant (ADR-0074): the history comes from the browser, so only plain text turns of the
// user and the assistant are accepted, within size limits, and personal-data shapes are masked before anything goes to
// the provider. Masking is a mitigation, not anonymization: client names and free text still reach the provider.

export type Turn = { role: 'user' | 'assistant'; content: string }

export const MAX_TURNS = 20
export const MAX_USER_CHARS = 4000
export const MAX_ASSISTANT_CHARS = 8000
export const MAX_BODY_BYTES = 32 * 1024

export class BadRequest extends Error {}

export function parseHistory(raw: unknown): Turn[] {
  if (!Array.isArray(raw) || raw.length === 0 || raw.length > MAX_TURNS) throw new BadRequest('historico_invalido')
  const turns: Turn[] = []
  for (const t of raw) {
    if (!t || typeof t !== 'object') throw new BadRequest('historico_invalido')
    const keys = Object.keys(t)
    const { role, content } = t as Record<string, unknown>
    if (keys.some(k => k !== 'role' && k !== 'content')) throw new BadRequest('historico_invalido')
    if ((role !== 'user' && role !== 'assistant') || typeof content !== 'string') throw new BadRequest('historico_invalido')
    const text = content.trim()
    if (!text) throw new BadRequest('historico_invalido')
    if (text.length > (role === 'user' ? MAX_USER_CHARS : MAX_ASSISTANT_CHARS)) throw new BadRequest('mensagem_longa')
    turns.push({ role, content: maskPersonalData(text) })
  }
  if (turns[0].role !== 'user' || turns[turns.length - 1].role !== 'user') throw new BadRequest('historico_invalido')
  for (let i = 1; i < turns.length; i++) if (turns[i].role === turns[i - 1].role) throw new BadRequest('historico_invalido')
  return turns
}

// CPF (11 digits), CNPJ (14) and phone shapes (10-13 digits), with or without dots, dashes, slashes, spaces or parentheses.
const DIGIT_RUN = /(?:\(?\+?\d[\d\s.\-\/()]{8,22}\d)/g

export function maskPersonalData(text: string): string {
  return text.replace(DIGIT_RUN, run => {
    const digits = run.replace(/\D/g, '')
    if (digits.length === 11) return '[CPF ou telefone ocultado]'
    if (digits.length === 14) return '[CNPJ ocultado]'
    if (digits.length >= 10 && digits.length <= 13) return '[telefone ocultado]'
    if (digits.length > 14) return '[números ocultados]'
    return run
  })
}

// Links shown to the user come only from tool handlers, as {label, path}; a path must match one of these app routes.
const ALLOWED_PATHS = [
  /^\/app\/propostas\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/,
  /^\/app\/contratos(\?[a-z_]+=[A-Za-z0-9_\-]{1,60}(&[a-z_]+=[A-Za-z0-9_\-]{1,60}){0,5})?$/,
  /^\/app\/financeiro\/a-receber$/,
  /^\/app\/propostas$/,
  /^\/app\/portal$/,
  /^\/app$/,
]

export type Link = { label: string; path: string }

export function safeLinks(links: Link[]): Link[] {
  const seen = new Set<string>()
  const out: Link[] = []
  for (const l of links) {
    if (!l || typeof l.path !== 'string' || typeof l.label !== 'string') continue
    if (!ALLOWED_PATHS.some(re => re.test(l.path)) || seen.has(l.path)) continue
    seen.add(l.path)
    out.push({ label: l.label.slice(0, 60), path: l.path })
    if (out.length >= 8) break
  }
  return out
}

// Model text is shown as plain text and must not carry addresses: any URL-like piece is removed.
const URLISH = /\b(?:https?:\/\/|www\.)[^\s]+|\b[a-z0-9-]+(?:\.[a-z0-9-]+)*\.[a-z][a-z0-9-]{1,23}\b(?:\/[^\s]*)?|(?<![\d.,])(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)(?:\.(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)){3}(?![\d]|[.,]\d)(?::\d{1,5})?(?:\/[^\s]*)?/gi

export function stripUrls(text: string): string {
  return text.replace(URLISH, '[link removido]')
}

// The panel shows plain text: drop Markdown marks the model may still use (bold, italics with _, code ticks, headings),
// keeping "- " list lines as they read fine.
export function stripMarkdown(text: string): string {
  return text
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/__([^_]+)__/g, '$1')
    .replace(/\*\*/g, '')
    .replace(/`+/g, '')
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/^\s*\*\s+/gm, '- ')
}

// Model text as shown to the user: no links/addresses, no Markdown marks.
export function cleanReply(text: string): string {
  return stripMarkdown(stripUrls(text))
}

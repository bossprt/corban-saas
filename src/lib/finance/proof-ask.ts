// Pix receipts: the questions asked on Telegram and what comes back. The database decides everything
// (public.api_answer_proof and api_undo_personal); here are the words, the buttons and the checks of who is talking. The database client and
// the senders come from the caller, so the whole behaviour is testable without a server. Nothing is logged.
import { createHash, timingSafeEqual } from 'node:crypto'
import { brl } from './labels'

export type Button = { text: string; data: string }
export type Outgoing = { text: string; buttons?: Button[][]; forceReply?: boolean }
type Bill = { description: string; amount: string; due_on: string }
export type Question = { proof_id: string; step: 'company' | 'bill'; payee: string; amount: string; paid_on: string; bills: Bill[] | null }
export type Answer = {
  result: string; proof_id?: string; bills?: Bill[]; accounts?: string[]; other_open?: boolean
  entry?: { description: string; amount: string; on: string }
  rehearsal?: boolean; before_start?: boolean; description?: string; account?: string; amount?: string; on?: string; registered?: string | null
}

const BEFORE_START = 'Esse Pix é de antes de ligar o “Valendo”: não lancei nada. Se precisar, registre no Corban.'
const day = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`
const money = (v: string | undefined) => brl(String(v ?? ''))

// What goes in a button (Telegram allows 64 bytes): one letter, the receipt and, for a list, the position.
const ACTIONS = { y: 'company', n: 'personal', b: 'bill', x: 'none', a: 'account', o: 'other', s: 'dup_same', d: 'dup_other', u: 'undo' } as const
const WITH_INDEX = new Set(['b', 'a'])

export function parseTap(data: string): { action: string; proof: string; index: number | null } | null {
  const m = /^([ynbxaosdu]):([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})(?::([0-9]))?$/.exec(data)
  if (!m || WITH_INDEX.has(m[1]) !== (m[3] !== undefined)) return null
  return { action: ACTIONS[m[1] as keyof typeof ACTIONS], proof: m[2], index: m[3] === undefined ? null : Number(m[3]) }
}

const billButtons = (proof: string, bills: Bill[]): Button[][] => [
  ...bills.map((b, i) => [{ text: `${b.description.slice(0, 40)} · ${money(b.amount)} · vence ${day(b.due_on)}`, data: `b:${proof}:${i}` }]),
  [{ text: 'Nenhuma dessas', data: `x:${proof}` }],
]

export function questionMessage(q: Question): Outgoing {
  const head = `Pix de ${money(q.amount)} para ${q.payee} em ${day(q.paid_on)}.`
  if (q.step === 'bill') return { text: `${head}\nQual conta é esta?`, buttons: billButtons(q.proof_id, q.bills ?? []) }
  return { text: `${head}\nÉ da empresa?`, buttons: [[{ text: 'É da empresa', data: `y:${q.proof_id}` }, { text: 'É pessoal', data: `n:${q.proof_id}` }]] }
}

export function answerMessage(a: Answer): Outgoing {
  const id = a.proof_id ?? ''
  const registered = a.registered ? `Cadastrei ${a.registered}` : null
  switch (a.result) {
    case 'bill':
      return { text: 'Qual conta é esta?', buttons: billButtons(id, a.bills ?? []) }
    case 'account':
      return {
        text: `Em que categoria eu lanço este pagamento?${a.other_open ? '\n(Há uma conta aberta com outro valor desse fornecedor. Se for ela, resolva no Corban, em A conferir.)' : ''}`,
        buttons: [...(a.accounts ?? []).map((name, i) => [{ text: name, data: `a:${id}:${i}` }]), [{ text: 'Outra (escrever)', data: `o:${id}` }]],
      }
    case 'text':
      return { text: 'Escreva em poucas palavras o que é essa despesa.', forceReply: true }
    case 'text_invalid':
      return { text: 'Não entendi. Escreva o que é essa despesa com pelo menos 3 letras.', forceReply: true }
    case 'dup':
      return {
        text: `Já existe um pagamento de ${money(a.entry?.amount)} lançado: “${a.entry?.description}” em ${day(a.entry?.on ?? '')}.\nÉ este mesmo Pix?`,
        buttons: [[{ text: 'É o mesmo', data: `s:${id}` }, { text: 'É outro', data: `d:${id}` }]],
      }
    case 'settled': {
      const line = `${a.description} · ${money(a.amount)}`
      if (a.before_start) return { text: BEFORE_START }
      if (a.rehearsal) return { text: `ENSAIO: ${registered ? `cadastrei ${a.registered}` : 'anotei'}. Valendo, eu daria baixa:\n${line} · ${day(a.on ?? '')}.` }
      return { text: `✅ ${registered ? `${registered} e dei baixa` : 'Dei baixa'}:\n${line} · paga em ${day(a.on ?? '')}.` }
    }
    case 'created': {
      const line = `${a.account} · ${a.description} · ${money(a.amount)} · ${day(a.on ?? '')}.`
      if (a.before_start) return { text: BEFORE_START }
      if (a.rehearsal) return { text: `ENSAIO: nada foi lançado. Valendo, eu lançaria como paga:\n${line}` }
      return { text: `✅ ${registered ? `${registered} e lancei como paga` : 'Lancei como paga'}:\n${line}` }
    }
    case 'personal':
      return { text: 'Deixei de lado. Nada foi lançado.', ...(id ? { buttons: [[{ text: 'Desfazer', data: `u:${id}` }]] } : {}) }
    case 'undone':
      return { text: 'Desfeito. Olho esse Pix de novo na próxima leitura dos e-mails (são três por dia). Se não chegar pergunta nem aviso, resolva no Corban.' }
    case 'undo_old':
      return { text: 'Esse Pix é antigo demais para eu ler de novo. Se for da empresa, registre no Corban.' }
    case 'kept':
      return { text: 'Certo, não lancei nada novo.' }
    case 'which':
      return { text: 'Há perguntas de mais de uma empresa nesta conversa. Use “Responder” na mensagem da pergunta certa.' }
    case 'stale':
      return { text: 'Essa mensagem é antiga. Responda na mais recente.' }
    case 'gone':
      return { text: 'Essa pergunta já foi encerrada.' }
    case 'blocked':
      return { text: 'A empresa está com o sistema bloqueado. Nada foi lançado.' }
    default:
      return { text: 'Não consegui registrar. Resolva no Corban, em Financeiro › A conferir.' }
  }
}

// Telegram repeats this value on every call to the webhook. Derived from the bot token: no second secret to keep.
export function webhookSecret(token: string | undefined): string | null {
  const t = token?.trim()
  return t ? createHash('sha256').update(`corban-telegram-webhook:${t}`).digest('hex') : null
}

const same = (a: string, b: string) => a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b))

export type WebhookDeps = {
  secret: string | null
  rpc: (fn: string, args: Record<string, unknown>) => PromiseLike<{ data: unknown; error: unknown }>
  send: (chatId: string, out: Outgoing) => Promise<number | null>
  ackTap: (callbackId: string) => Promise<void>
  clearButtons: (chatId: string, messageId: number) => Promise<void>
}

type Chat = { id?: unknown; type?: unknown }
type Update = {
  callback_query?: { id?: unknown; data?: unknown; from?: { id?: unknown }; message?: { message_id?: unknown; chat?: Chat } }
  message?: { text?: unknown; from?: { id?: unknown }; chat?: Chat; reply_to_message?: { message_id?: unknown } }
}

// Only a person writing in their own private chat with the bot is heard.
const ownChat = (chat: Chat | undefined, from: { id?: unknown } | undefined) =>
  chat?.type === 'private' && typeof chat.id === 'number' && chat.id === from?.id ? String(chat.id) : null

const STEPS = new Set(['bill', 'account', 'dup', 'text', 'text_invalid'])
const RETRY: Outgoing = { text: 'Não consegui agora. Toque de novo daqui a pouco.' }

// Telegram repeats whatever is not answered with 200, so after the secret everything is.
const ok = () => new Response(null, { status: 200 })

export async function handleTelegramUpdate(request: Request, deps: WebhookDeps): Promise<Response> {
  if (!deps.secret) return new Response(null, { status: 404 })
  if (!same(request.headers.get('x-telegram-bot-api-secret-token') ?? '', deps.secret)) return new Response(null, { status: 401 })
  let update: Update
  try {
    const raw = await request.text()
    if (raw.length > 32_000) return ok()
    update = JSON.parse(raw) as Update
  } catch {
    return ok()
  }

  const quietly = async (work: () => Promise<unknown>) => { try { await work() } catch { /* the answer still stands */ } }
  const tap = update?.callback_query
  const message = update?.message
  let chatId: string | null
  let args: Record<string, unknown>
  let fn = 'api_answer_proof'
  let tappedProof: string | null = null
  if (tap) {
    chatId = ownChat(tap.message?.chat, tap.from)
    const parsed = typeof tap.data === 'string' ? parseTap(tap.data) : null
    if (!chatId || !parsed) return ok()
    const tapped = tap.message?.message_id
    tappedProof = parsed.proof
    args = { p_chat: chatId, p_proof: parsed.proof, p_action: parsed.action, p_index: parsed.index, p_text: null, p_reply_to: typeof tapped === 'number' ? tapped : null }
    if (parsed.action === 'undo') {
      fn = 'api_undo_personal'
      args = { p_chat: chatId, p_proof: parsed.proof }
    }
    await quietly(() => deps.ackTap(String(tap.id)))
  } else {
    chatId = ownChat(message?.chat, message?.from)
    const text = typeof message?.text === 'string' ? message.text.trim() : ''
    if (!chatId || !text || text.startsWith('/')) return ok()
    const replyTo = message?.reply_to_message?.message_id
    args = { p_chat: chatId, p_proof: null, p_action: 'text', p_index: null, p_text: text.slice(0, 200), p_reply_to: typeof replyTo === 'number' ? replyTo : null }
  }

  let answer: Answer | null = null
  try {
    const { data, error } = await deps.rpc(fn, args)
    if (!error && data && typeof data === 'object') answer = data as Answer
  } catch { /* told below */ }
  const chat = chatId
  if (!answer) {
    await quietly(() => deps.send(chat, RETRY))
    return ok()
  }
  const buttonsOf = tap?.message?.message_id
  // What could not be recorded leaves the question open: its buttons stay, to be tapped again.
  if (typeof buttonsOf === 'number' && answer.result !== 'failed' && answer.result !== 'blocked') await quietly(() => deps.clearButtons(chat, buttonsOf))
  // Words nobody asked for are left alone.
  if (!tap && answer.result === 'gone') return ok()
  // The database keeps nothing of a personal Pix and says only that: the button to undo needs the receipt tapped.
  const next = answer.result === 'personal' && tappedProof ? { ...answer, proof_id: tappedProof } : answer
  await quietly(async () => {
    const sentId = await deps.send(chat, answerMessage(next))
    if (sentId && next.proof_id && STEPS.has(next.result)) {
      await deps.rpc('api_note_proof_question', { p_chat: chat, p_proof: next.proof_id, p_message_id: sentId })
    }
  })
  return ok()
}

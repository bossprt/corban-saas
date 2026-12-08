import type { Outgoing } from './proof-ask'

// Sends one plain-text Telegram message and says whether Telegram accepted it. Never throws and logs nothing: the text
// names who was paid, and the address carries the bot token. Without a token or a chat nothing is sent (false).
export async function sendTelegramWith(token: string | undefined, chatId: string, text: string, fetcher: typeof fetch = fetch): Promise<boolean> {
  if (!token || !chatId) return false
  try {
    const res = await fetcher(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ chat_id: chatId, text, disable_web_page_preview: true }),
      signal: AbortSignal.timeout(5000),
    })
    return res.ok
  } catch {
    return false
  }
}

async function call(token: string, method: string, body: Record<string, unknown>, fetcher: typeof fetch): Promise<Response | null> {
  try {
    return await fetcher(`https://api.telegram.org/bot${token}/${method}`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(5000),
    })
  } catch {
    return null
  }
}

// A message with buttons or asking for a reply. Gives back its number, needed to recognise a typed answer.
export async function sendTelegramMessageWith(token: string | undefined, chatId: string, out: Outgoing, fetcher: typeof fetch = fetch): Promise<number | null> {
  if (!token || !chatId) return null
  const markup = out.buttons ? { inline_keyboard: out.buttons.map(row => row.map(b => ({ text: b.text, callback_data: b.data }))) }
    : out.forceReply ? { force_reply: true } : undefined
  const res = await call(token, 'sendMessage', { chat_id: chatId, text: out.text, disable_web_page_preview: true, ...(markup ? { reply_markup: markup } : {}) }, fetcher)
  if (!res?.ok) return null
  const data = await res.json().catch(() => null) as { result?: { message_id?: unknown } } | null
  return typeof data?.result?.message_id === 'number' ? data.result.message_id : null
}

// Stops the button from spinning, and removes the buttons of a question already answered.
export async function ackTapWith(token: string | undefined, callbackId: string, fetcher: typeof fetch = fetch): Promise<void> {
  if (token) await call(token, 'answerCallbackQuery', { callback_query_id: callbackId }, fetcher)
}
export async function clearButtonsWith(token: string | undefined, chatId: string, messageId: number, fetcher: typeof fetch = fetch): Promise<void> {
  if (token) await call(token, 'editMessageReplyMarkup', { chat_id: chatId, message_id: messageId, reply_markup: { inline_keyboard: [] } }, fetcher)
}

// Tells Telegram where to deliver the answers. It replaces whatever the bot used before: the bot must be Corban's own.
// Answers still waiting to be delivered are kept: another company's may be among them.
export async function setTelegramWebhookWith(token: string | undefined, url: string, secret: string, fetcher: typeof fetch = fetch): Promise<boolean> {
  if (!token) return false
  const res = await call(token, 'setWebhook', { url, secret_token: secret, allowed_updates: ['message', 'callback_query'], drop_pending_updates: false }, fetcher)
  return !!res?.ok
}

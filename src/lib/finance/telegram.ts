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

import 'server-only'
import { ackTapWith, clearButtonsWith, sendTelegramMessageWith, sendTelegramWith, setTelegramWebhookWith } from './finance/telegram'
import { webhookSecret, type Outgoing } from './finance/proof-ask'

// TELEGRAM_BOT_TOKEN is set by the owner in the server environment. Without it nothing is sent.
const token = () => process.env.TELEGRAM_BOT_TOKEN?.trim()

export const sendTelegram = (chatId: string, text: string) => sendTelegramWith(token(), chatId, text)
export const askTelegram = (chatId: string, out: Outgoing) => sendTelegramMessageWith(token(), chatId, out)
export const ackTelegramTap = (callbackId: string) => ackTapWith(token(), callbackId)
export const clearTelegramButtons = (chatId: string, messageId: number) => clearButtonsWith(token(), chatId, messageId)
export const telegramWebhookSecret = () => webhookSecret(token())

export async function setTelegramWebhook(siteUrl: string): Promise<boolean> {
  const secret = telegramWebhookSecret()
  return !!secret && setTelegramWebhookWith(token(), `${siteUrl}/api/v1/telegram/webhook`, secret)
}

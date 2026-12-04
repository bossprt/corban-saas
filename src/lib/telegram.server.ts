import 'server-only'
import { sendTelegramWith } from './finance/telegram'

// TELEGRAM_BOT_TOKEN is set by the owner in the server environment. Without it nothing is sent.
export const sendTelegram = (chatId: string, text: string) => sendTelegramWith(process.env.TELEGRAM_BOT_TOKEN?.trim(), chatId, text)

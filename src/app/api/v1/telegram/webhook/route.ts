import { createAdminClient } from '@/lib/supabaseAdmin'
import { handleTelegramUpdate } from '@/lib/finance/proof-ask'
import { ackTelegramTap, askTelegram, clearTelegramButtons, telegramWebhookSecret } from '@/lib/telegram.server'

// Where Telegram delivers the owner's answers about Pix receipts. See lib/finance/proof-ask.
export const dynamic = 'force-dynamic'

export async function POST(request: Request) {
  return handleTelegramUpdate(request, {
    secret: telegramWebhookSecret(),
    rpc: (fn, args) => createAdminClient().rpc(fn, args),
    send: askTelegram,
    ackTap: ackTelegramTap,
    clearButtons: clearTelegramButtons,
  })
}

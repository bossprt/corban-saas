import { emailWhen } from '@/lib/finance/proof-screen'

// Pix receipts: the last Telegram notice did not arrive. Without this line, silence would look like "nothing happened".
export function NoticeFailed({ at }: { at: string | null | undefined }) {
  if (!at) return null
  return (
    <p role="alert" className="mb-3 rounded-[10px] border border-[#F7C1C1] bg-[#FCEBEB] px-4 py-3 text-sm text-[#991B1B]">
      O último aviso no Telegram <b>não chegou</b> ({emailWhen(at)}). Confira o número do Telegram e se o robô pode escrever para ele; até lá, confira os pagamentos por aqui.
    </p>
  )
}

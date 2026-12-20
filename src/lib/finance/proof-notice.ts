// Pix receipts (baixa automática): the words of the Telegram notice and of the "A conferir" screen. No I/O.
import { brl } from './labels'

export type NoticeItem = { outcome: 'settle' | 'doubt' | 'no_entry'; reason: string | null; payee: string; amount: string; paid_on: string }
export type ProofMode = 'rehearsal' | 'live'

// Every doubt reason public.fin_payment_proofs can hold: short for the message, a full sentence for the screen.
const PURPOSES: Record<string, string> = {
  pix_review: 'Confira a folha e o fechamento antes de registrar. Nenhuma nova baixa.',
  pix_commission: 'Comissão compatível com repasse pago. Não lançar novamente.',
  pix_salary_case: 'Salário confirmado para este Pix. Conferir o registro da parcela.',
  pix_benefit_case: 'Vale confirmado para este Pix. Conferir o registro.',
  pix_bonus_case: 'Bônus confirmado para este Pix. Conferir o registro.',
  pix_thirteenth_case: 'Possível 13º salário. Conferir a parcela na folha.',
  pix_salary_hint: 'Possível salário ou parcela. Conferir a competência na folha.',
  pix_benefit_hint: 'Possível vale semanal de transporte e refeição.',
  pix_salary_paid: 'Salário compatível com saída já registrada.',
  pix_benefit_paid: 'Vale compatível com saída já registrada.',
  pix_bonus_paid: 'Bônus compatível com saída já registrada.',
  pix_thirteenth_paid: '13º compatível com saída já registrada.',
}

export const PROOF_REASON_SHORT: Record<string, string> = {
  possible_payment: 'pagamento parecido já registrado, confira o comprovante',
  payment_conflict: 'há mais de uma possibilidade ou divergência bancária',
  ...PURPOSES,
  future_date: 'a data do Pix está no futuro',
  ambiguous_payee: 'o nome está ligado a mais de um fornecedor',
  duplicate_pix: 'chegou outro Pix igual (mesmo recebedor, valor e dia)',
  returned: 'o Pix foi devolvido',
  paid_payout_candidate: 'repasse pago compatível, não lançar novamente',
  payout_conflict: 'conferir repasse antes de lançar',
  registered_recipient: 'favorecido cadastrado, conferir finalidade',
  already_settled: 'parece que essa conta já foi baixada',
  multiple: 'há mais de uma conta aberta com esse valor',
  due_later: 'a conta desse valor só vence mais para a frente',
  amount_mismatch: 'o valor é diferente da conta aberta',
  settle_failed: 'não foi possível dar a baixa',
  returned_after_settle: 'o Pix voltou depois da baixa: desfaça a baixa',
  unknown_payee: 'recebedor ainda não cadastrado',
  no_entry: 'não há conta aberta',
}
export const PROOF_REASON_SCREEN: Record<string, string> = {
  future_date: 'A data do Pix está no futuro.',
  ambiguous_payee: 'Esse nome está ligado a mais de um fornecedor. Confira em Recebedores do Pix.',
  possible_payment: 'Há um pagamento semelhante no financeiro. Confira o favorecido antes de qualquer novo lançamento.',
  payment_conflict: 'Confira a conta bancária, os pagamentos e outros comprovantes. Nenhuma baixa foi feita por este Pix.',
  ...PURPOSES,
  duplicate_pix: 'Chegou outro Pix igual (mesmo recebedor, valor e dia). Confira no banco se foram dois pagamentos.',
  returned: 'Esse Pix foi devolvido: o dinheiro voltou, então não dá para dar baixa.',
  paid_payout_candidate: 'Há um repasse pago compatível. Confira no fechamento sem criar outra baixa.',
  payout_conflict: 'Repasse com divergência ou mais de uma possibilidade. Confira o fechamento e possíveis estornos.',
  registered_recipient: 'Favorecido cadastrado. Confirme a finalidade antes de vincular uma despesa.',
  already_settled: 'Parece que essa conta já foi baixada. Confira antes de dar outra baixa.',
  multiple: 'Há mais de uma conta aberta com esse mesmo valor. Qual delas foi paga?',
  due_later: 'A conta desse valor só vence mais para a frente. É essa mesmo?',
  amount_mismatch: 'O valor do Pix é diferente da conta aberta (pode ser juros ou pagamento de só uma parte).',
  settle_failed: 'Não foi possível dar a baixa. Confira a conta em Lançamentos.',
  returned_after_settle: 'Esse Pix voltou depois da baixa. A conta consta como paga, mas o dinheiro não chegou: desfaça a baixa em Lançamentos.',
  unknown_payee: 'Recebedor ainda não cadastrado. Se for da empresa, cadastre em Recebedores do Pix para dar a baixa aqui; se for pessoal, descarte.',
  no_entry: 'Não há conta aberta desse fornecedor.',
}

// Telegram refuses a message over 4096 characters.
const ROOM = 3800
const day = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`

function line(i: NoticeItem, mode: ProofMode) {
  const what = `${brl(String(i.amount))} · ${i.payee} · ${day(i.paid_on)}`
  if (i.outcome === 'settle') return `✅ ${mode === 'rehearsal' ? 'Daria baixa' : 'Baixado'}: ${what}`
  if (i.outcome === 'no_entry') return `❔ Sem conta lançada: ${what}`
  return `⚠️ Em dúvida: ${what}\n     ${PROOF_REASON_SHORT[i.reason ?? ''] ?? 'confira no sistema'}`
}

export function proofNoticeText(notice: { items: NoticeItem[] }, mode: ProofMode, link: string): string | null {
  if (!notice.items.length) return null
  const lines: string[] = []
  let size = 0
  for (const item of notice.items) {
    const next = line(item, mode)
    if (size + next.length + 1 > ROOM) break
    lines.push(next)
    size += next.length + 1
  }
  const left = notice.items.length - lines.length
  const title = mode === 'rehearsal' ? 'ENSAIO — nada foi gravado' : 'Baixa automática'
  return [title, '', ...lines, ...(left ? [`... e mais ${left}.`] : []), '', `Ver no sistema: ${link}`].join('\n')
}

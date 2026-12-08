'use client'

import { useState } from 'react'
import { ConfirmSubmit } from '@/components/ConfirmSubmit'
import { SubmitButton } from '@/components/SubmitButton'
import { saveProofSettings } from './actions'

const button = 'h-10 rounded-[10px] bg-brand px-5 text-sm font-semibold text-white hover:bg-brand-strong'
const MODES = [
  { value: 'rehearsal', label: 'Ensaio', hint: 'só avisa no Telegram o que faria · não grava nada' },
  { value: 'live', label: 'Valendo', hint: 'dá a baixa sozinho · pede confirmação antes de ligar' },
]

export function SettingsForm({ saved, bankId, chatId, banks }: { saved: 'rehearsal' | 'live'; bankId: string; chatId: string; banks: { id: string; label: string }[] }) {
  const [mode, setMode] = useState(saved)
  const turningOn = mode === 'live' && saved !== 'live'
  return (
    <form action={saveProofSettings} className="space-y-4 p-5">
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="text-[13px] font-medium text-ink-soft">Conta bancária onde dar a baixa
          <select name="bank_account_id" required defaultValue={bankId} className="field mt-1.5 w-full">
            <option value="">Escolha</option>
            {banks.map(b => <option key={b.id} value={b.id}>{b.label}</option>)}
          </select>
        </label>
        <label className="text-[13px] font-medium text-ink-soft">Número do Telegram
          <input name="telegram_chat_id" defaultValue={chatId} required={mode === 'live'} inputMode="numeric" pattern="-?[0-9]{5,20}" maxLength={21} className="field mt-1.5 w-full" />
          <span className="mt-1 block text-xs font-normal text-muted">Os avisos vão para este número (o de um grupo começa com -). Obrigatório no Valendo.</span>
        </label>
      </div>
      <fieldset className="space-y-1.5">
        <legend className="sr-only">Como funciona</legend>
        {MODES.map(m => (
          <label key={m.value} className="flex cursor-pointer flex-wrap items-center gap-2.5 rounded-[10px] border border-line px-3 py-2 text-sm has-[:checked]:border-brand has-[:checked]:bg-brand-soft">
            <input type="radio" name="mode" value={m.value} checked={mode === m.value} onChange={() => setMode(m.value as 'rehearsal' | 'live')} className="accent-[var(--brand)]" />
            <span className="font-semibold text-ink">{m.label}</span><span className="ml-auto text-[13px] text-muted">{m.hint}</span>
          </label>
        ))}
      </fieldset>
      {turningOn
        ? <><input type="hidden" name="confirmed" value="yes" /><ConfirmSubmit confirm="Ligar o Valendo? A partir de hoje o sistema passa a dar baixa sozinho nas contas a pagar. Pix de antes de hoje não são baixados." pendingText="Salvando..." className={button}>Salvar e ligar</ConfirmSubmit></>
        : <SubmitButton className={button} pendingText="Salvando...">Salvar</SubmitButton>}
    </form>
  )
}

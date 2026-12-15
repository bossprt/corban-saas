'use client'

import { useState } from 'react'
import { generatePassword, PASSWORD_MAX, PASSWORD_MIN } from '@/lib/team'

// Password typed by the admin for someone else (team access): shown on request so it can be checked before passing it on.
// "Gerar senha" fills both fields with a password that always meets the login rules and shows it to copy.
// Never stored in the page; the form posts it once to the server, which hands it to Supabase Auth.
export function PasswordPair({ idPrefix, label = 'Senha' }: { idPrefix: string; label?: string }) {
  const [show, setShow] = useState(false)
  const [value, setValue] = useState('')
  const [confirm, setConfirm] = useState('')
  const [generated, setGenerated] = useState<string | null>(null)
  const [copied, setCopied] = useState(false)
  const type = show ? 'text' : 'password'
  const generate = () => {
    const pw = generatePassword()
    setValue(pw); setConfirm(pw); setGenerated(pw); setShow(true); setCopied(false)
  }
  const copy = async () => {
    if (!generated) return
    try { await navigator.clipboard.writeText(generated); setCopied(true) } catch { setCopied(false) }
  }
  return (
    <>
      <label className="text-xs text-muted" htmlFor={`${idPrefix}-password`}>{label}
        <input id={`${idPrefix}-password`} name="password" type={type} required minLength={PASSWORD_MIN} maxLength={PASSWORD_MAX} autoComplete="new-password" placeholder={`mín. ${PASSWORD_MIN} caracteres`} title={`Mínimo ${PASSWORD_MIN} caracteres, com maiúscula, minúscula, número e símbolo; evite senhas comuns`}
          value={value} onChange={e => { setValue(e.target.value); setGenerated(null) }} className="field mt-1 block w-52 font-mono" />
      </label>
      <label className="text-xs text-muted" htmlFor={`${idPrefix}-confirm`}>Repita a senha
        <input id={`${idPrefix}-confirm`} name="password_confirm" type={type} required minLength={PASSWORD_MIN} maxLength={PASSWORD_MAX} autoComplete="new-password"
          value={confirm} onChange={e => { setConfirm(e.target.value); setGenerated(null) }} className="field mt-1 block w-52 font-mono" />
      </label>
      <button type="button" onClick={generate} className="h-10 rounded-[10px] border border-line-strong bg-surface px-3 text-sm text-ink hover:bg-surface-muted">Gerar senha</button>
      <label className="flex h-10 items-center gap-1.5 text-xs text-muted">
        <input type="checkbox" checked={show} onChange={e => setShow(e.target.checked)} className="accent-[var(--brand)]" />Mostrar senha
      </label>
      {generated && (
        <p role="status" className="flex w-full flex-wrap items-center gap-2 text-xs text-muted">
          Senha gerada: <span className="rounded-[8px] bg-surface-muted px-2 py-1 font-mono text-sm text-ink">{generated}</span>
          <button type="button" onClick={copy} className="h-8 rounded-[8px] border border-line-strong bg-surface px-2.5 text-xs text-ink hover:bg-surface-muted">{copied ? 'Copiada' : 'Copiar'}</button>
          <span>Passe para a pessoa antes de sair desta tela.</span>
        </p>
      )}
    </>
  )
}

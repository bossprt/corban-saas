'use client'

import Link from 'next/link'
import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Lock, Send, Sparkles, X } from 'lucide-react'

// AI assistant side panel, stage 1 (ADR-0074). Read-only answers; the conversation lives only in this tab and is tied to
// the user and company it was opened in. Model text is shown as plain text; links only as buttons from the server.

type Msg = { role: 'user' | 'assistant'; content: string; links?: { label: string; path: string }[]; error?: boolean }

const REASONS: Record<string, string> = {
  ai_limit_reached: 'Você usou todo o seu limite de créditos deste mês. Fale com o administrador.',
  ai_org_cap_reached: 'A empresa usou todo o limite de créditos deste mês.',
  ai_not_enabled: 'Seu usuário não está liberado para usar o assistente.',
  ai_org_disabled: 'O assistente está desligado nesta empresa.',
  ai_not_member: 'Seu acesso a esta empresa não está ativo.',
  ai_not_staff: 'O assistente é só para a equipe da empresa (administrador, gerente e supervisor).',
  ai_rate_limited: 'Muitas perguntas em pouco tempo. Espere um minuto.',
  ai_call_in_flight: 'Ainda estou terminando a pergunta anterior (ou conferindo uma que falhou). Tente de novo em instantes.',
  ai_unavailable: 'O assistente está indisponível agora. Tente mais tarde.',
  empresa_trocada: 'Você trocou de empresa. A conversa foi apagada.',
  mensagem_longa: 'A mensagem ficou longa demais.',
  pergunta_repetida: 'Essa pergunta já foi enviada.',
}

export function AssistantPanel(props: { orgId: string; userId: string; suggestions: string[]; usedMonth: number | null; limit: number | null }) {
  const [open, setOpen] = useState(false)
  const [msgs, setMsgs] = useState<Msg[]>([])
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const [usage, setUsage] = useState({ used: props.usedMonth, limit: props.limit })
  const owner = useRef(`${props.userId}:${props.orgId}`)
  const generation = useRef(0) // changes on every user/company switch; answers of an older generation are dropped
  const end = useRef<HTMLDivElement>(null)

  // Another user or company in the same tab: the conversation is dropped.
  useEffect(() => {
    const key = `${props.userId}:${props.orgId}`
    if (owner.current !== key) { owner.current = key; generation.current += 1; setMsgs([]); setText('') }
  }, [props.userId, props.orgId])
  useEffect(() => { end.current?.scrollIntoView({ block: 'end' }) }, [msgs, busy])

  async function ask(question: string) {
    const q = question.trim()
    if (!q || busy) return
    // Only answered pairs go back as history: a question whose answer failed is dropped with the error.
    const pairs: { role: 'user' | 'assistant'; content: string }[] = []
    for (let i = 0; i + 1 < msgs.length; i++) {
      if (msgs[i].role === 'user' && msgs[i + 1].role === 'assistant' && !msgs[i + 1].error) {
        pairs.push({ role: 'user', content: msgs[i].content }, { role: 'assistant', content: msgs[i + 1].content })
      }
    }
    const history = [...pairs, { role: 'user' as const, content: q }].slice(-19)
    while (history.length && history[0].role !== 'user') history.shift()
    const startedFor = generation.current
    setMsgs(m => [...m, { role: 'user', content: q }])
    setText('')
    setBusy(true)
    try {
      const res = await fetch('/api/assistente', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ question_id: crypto.randomUUID(), org_id: props.orgId, history }),
      })
      const data = await res.json().catch(() => ({}))
      if (generation.current !== startedFor) return // user or company changed meanwhile: the answer is dropped
      if (typeof data.used_month === 'number') setUsage({ used: data.used_month, limit: typeof data.limit === 'number' ? data.limit : usage.limit })
      if (res.status === 409 && data.error === 'empresa_trocada') { setMsgs([{ role: 'assistant', content: REASONS.empresa_trocada, error: true }]); return }
      if (res.ok && typeof data.reply === 'string') {
        setMsgs(m => [...m, { role: 'assistant', content: data.reply, links: Array.isArray(data.links) ? data.links : [] }])
      } else {
        const partial = typeof data.reply === 'string' && data.reply ? `${data.reply}\n\n` : ''
        setMsgs(m => [...m, { role: 'assistant', content: partial + (REASONS[data.error] ?? REASONS.ai_unavailable), error: true }])
      }
    } catch {
      if (generation.current === startedFor) setMsgs(m => [...m, { role: 'assistant', content: REASONS.ai_unavailable, error: true }])
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <button type="button" onClick={() => setOpen(o => !o)} className="ml-auto inline-flex items-center gap-1.5 rounded-lg bg-brand px-3 py-1.5 text-sm font-medium text-white hover:opacity-90" aria-expanded={open}>
        <Sparkles size={16} aria-hidden />Assistente
      </button>
      {/* Rendered on <body> so no parent stacking context (header) puts the mobile bottom bar over the input. */}
      {open && typeof document !== 'undefined' && createPortal(
        <aside className="fixed inset-y-0 right-0 z-50 flex w-full max-w-[380px] flex-col border-l border-line bg-surface pb-[env(safe-area-inset-bottom)] shadow-lg" aria-label="Assistente Corban">
          <div className="flex items-center justify-between border-b border-line px-4 py-3">
            <div className="flex items-center gap-2 font-semibold"><Sparkles size={16} className="text-accent" aria-hidden />Assistente Corban</div>
            <div className="flex items-center gap-3 text-xs text-muted">
              {usage.used !== null && usage.limit !== null && <span>{usage.used} de {usage.limit} créditos no mês</span>}
              <button type="button" onClick={() => setOpen(false)} aria-label="Fechar assistente" className="text-ink-soft hover:text-ink"><X size={18} /></button>
            </div>
          </div>
          <div className="flex-1 space-y-3 overflow-y-auto px-4 py-4 text-sm">
            {msgs.length === 0 && <p className="text-muted">Pergunte sobre os contratos, a comissão e o que falta receber. Não digite CPF ou dados pessoais.</p>}
            {msgs.map((m, i) => (
              <div key={i} className={m.role === 'user' ? 'ml-auto max-w-[85%] rounded-lg bg-brand/10 px-3 py-2 text-ink' : `rounded-lg px-3 py-2 ${m.error ? 'bg-amber-50 text-amber-900' : 'bg-canvas text-ink'}`}>
                <div className="whitespace-pre-wrap break-words">{m.content}</div>
                {m.links && m.links.length > 0 && (
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {m.links.map(l => <Link key={l.path} href={l.path} className="rounded-md border border-line px-2 py-1 text-xs text-brand hover:bg-surface">{l.label}</Link>)}
                  </div>
                )}
              </div>
            ))}
            {busy && <div className="text-muted">Consultando…</div>}
            <div ref={end} />
          </div>
          <div className="border-t border-line px-4 py-3">
            <div className="mb-2 flex items-start gap-1.5 rounded-md bg-amber-50 px-2 py-1.5 text-xs text-amber-900"><Lock size={13} className="mt-0.5 shrink-0" aria-hidden />Nesta etapa eu só consulto. Para cadastrar, use as telas.</div>
            {msgs.length === 0 && (
              <div className="mb-2 flex flex-wrap gap-1.5">
                {props.suggestions.map(s => <button key={s} type="button" onClick={() => ask(s)} className="rounded-md border border-line px-2 py-1 text-xs text-ink-soft hover:text-ink">{s}</button>)}
              </div>
            )}
            <form method="post" onSubmit={e => { e.preventDefault(); ask(text) }} className="flex gap-2">
              <input value={text} onChange={e => setText(e.target.value)} maxLength={4000} placeholder="Quanto falta receber este mês?" className="field flex-1" aria-label="Pergunta para o assistente" />
              <button type="submit" disabled={busy || !text.trim()} className="rounded-lg bg-accent px-3 text-white disabled:opacity-50" aria-label="Enviar pergunta"><Send size={16} /></button>
            </form>
          </div>
        </aside>,
        document.body,
      )}
    </>
  )
}

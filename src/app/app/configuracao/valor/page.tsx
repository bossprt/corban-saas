import { Badge, ButtonLink, Card, CardHeader, PageHeader } from '@/components/ui'
import { SubmitButton } from '@/components/SubmitButton'
import { requireAppContext } from '@/lib/appContext'
import { getValorPortalCredential, listValorLinks } from '@/lib/valor-portal.server'
import { getValorAutoStatus } from '@/lib/valor-auto.server'
import { isStale, runCountsText, STALE_HOURS, whenText } from '@/lib/valor-auto-text'
import { ValorCredentialForm } from './CredentialForm'
import { ValorAccessToggle } from './AccessToggle'
import { forgetValorLink, saveValorStartDay, setValorAuto, testValor } from './actions'

const when = (iso: string) => new Date(iso).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo', dateStyle: 'short', timeStyle: 'short' })

// Banco Valor portal login of the company (04/12/2026): the administrator registers the e-mail and password the company
// uses on valorfinanciamentos.titan.ceoslab.app, kept encrypted in Vault. The password is never shown again; the e-mail
// only masked. Propostas > Importar contratos > Banco Valor (portal) uses it to read the company's operations.
export default async function ValorPortalPage() {
  const { membership, organization } = await requireAppContext()
  if (membership.role !== 'admin') return (
    <section>
      <PageHeader title="Banco Valor" />
      <Card role="alert" className="p-5 text-sm text-ink-soft">Somente o administrador da empresa acessa o login do portal da Valor.</Card>
    </section>
  )
  const [credential, links, auto] = await Promise.all([getValorPortalCredential(organization.id), listValorLinks(organization.id), getValorAutoStatus(organization.id)])
  const last = auto?.last ?? null
  // The portal refused the login: the fix ("Trocar acesso") gets the spotlight.
  const attention = !!credential && (!!auto?.paused || credential.last_test_ok === false)
  return (
    <section className="space-y-4">
      <PageHeader title="Banco Valor" description="Acesso desta empresa ao portal da Valor, para buscar os contratos. A senha fica guardada criptografada e nunca aparece de novo." />
      {credential && auto?.paused && (
        <div role="alert" className="flex flex-wrap items-center gap-3 rounded-[14px] border border-[#991B1B]/30 bg-[#FDE2E1] px-5 py-3">
          <div className="min-w-56 flex-1">
            <p className="text-sm font-semibold text-[#991B1B]">Buscas na Valor paradas</p>
            <p className="mt-0.5 text-xs text-[#991B1B]">O portal recusou o e-mail ou a senha. Salve o acesso de novo para voltar a buscar.</p>
          </div>
          <ButtonLink href="#trocar-acesso">Trocar acesso</ButtonLink>
        </div>
      )}
      <Card>
        <CardHeader title="Acesso ao portal" />
        {!credential ? (
          <div className="mt-3 border-t border-line px-5 py-4">
            <p className="mb-3 text-sm text-ink-soft">Nenhum acesso cadastrado.</p>
            <ValorCredentialForm />
            <p className="mt-3 text-xs text-muted">Ao salvar, o Corban entra no portal e lê a lista de operações para testar. Nada é gravado no portal, nos contratos ou no financeiro.</p>
          </div>
        ) : (
          <ValorAccessToggle attention={attention} row={<>
            <span className="num min-w-48 font-semibold text-ink">{credential.login_hint}</span>
            <span className="flex-1">
              {credential.last_test_at === null ? <Badge tone="pending">Não testado</Badge>
                : <Badge tone={credential.last_test_ok ? 'received' : 'diverged'}>{credential.last_test_ok ? 'Conectado' : 'Falhou'} em {when(credential.last_test_at)}</Badge>}
              {credential.last_test_message && <span className="mt-1 block text-xs text-ink-soft">{credential.last_test_message}</span>}
            </span>
            <form action={testValor}>
              <SubmitButton pendingText="Testando..." className="h-10 rounded-[10px] border border-line bg-surface px-4 text-sm font-medium text-ink hover:bg-surface-muted">Testar</SubmitButton>
            </form>
          </>} />
        )}
        {credential && (
          <form action={saveValorStartDay} className="flex flex-wrap items-end gap-3 border-t border-line px-5 py-3">
            <label className="block text-[13px] font-medium text-ink-soft">Importar operações criadas a partir de
              <input name="import_from" type="date" defaultValue={credential.import_from ?? ''} min="2020-01-01" className="field mt-1.5 block w-48" />
            </label>
            <SubmitButton pendingText="Salvando..." className="h-10 rounded-[10px] border border-line bg-surface px-4 text-sm font-medium text-ink hover:bg-surface-muted">Salvar data</SubmitButton>
            <p className="w-full text-xs text-muted">{credential.import_from
              ? `Operações criadas no portal antes de ${credential.import_from.split('-').reverse().join('/')} nunca entram.`
              : 'Sem data: vale só o período escolhido na busca. Deixe vazio e salve para tirar a data.'}</p>
          </form>
        )}
      </Card>
      {credential && auto && (
        <Card>
          <CardHeader title="Busca automática" action={<Badge tone={auto.paused ? 'diverged' : auto.enabled ? 'received' : 'neutral'}>{auto.paused ? 'Pausada' : auto.enabled ? 'Ligada' : 'Desligada'}</Badge>} />
          <div className="flex flex-wrap items-center gap-3 border-t border-line px-5 py-3 text-sm">
            <div className="min-w-64 flex-1">
              <p className="font-semibold text-ink">Buscar na Valor sozinho a cada 3 horas</p>
              <p className="mt-1 text-xs text-ink-soft">Contratos novos com tabela já ligada entram na Esteira sem vendedor (ou com o vendedor da proposta associada). Contratos que já estão no Corban mudam de etapa como no portal, inclusive Paga. Nunca paga nem libera comissão: o crédito do vendedor continua esperando a comissão do banco conferida. No histórico aparece &quot;Sistema — busca automática&quot;.</p>
            </div>
            <form action={setValorAuto}>
              <input type="hidden" name="enabled" value={auto.enabled ? '0' : '1'} />
              <SubmitButton pendingText="Salvando..." className={auto.enabled
                ? 'h-9 rounded-[10px] border border-line px-3 font-medium text-ink-soft hover:bg-surface-muted'
                : 'h-9 rounded-[10px] bg-brand px-3 font-semibold text-white hover:bg-brand-strong'}>{auto.enabled ? 'Desligar' : 'Ligar'}</SubmitButton>
            </form>
          </div>
          <div className="flex flex-wrap items-center gap-3 border-t border-line px-5 py-3 text-sm">
            <div className="flex-1">
              {last ? <>
                <p><span className="font-semibold text-ink">Última busca:</span> {whenText(last.started_at)} · {last.origin === 'auto' ? 'automática' : 'feita por uma pessoa'}</p>
                <p className="mt-1 text-xs text-ink-soft">{last.status === 'done' ? runCountsText(last) : last.message ?? 'Não terminou.'}</p>
                {/* What the portal said besides the lines (partial errors, operations without the bank number). */}
                {last.status === 'done' && last.message && last.message !== 'Concluída.' && <p className="mt-1 text-xs text-ink-soft">{last.message}</p>}
                {auto.enabled && !auto.paused && isStale(last) && (
                  <p role="alert" className="mt-1 text-xs font-semibold text-diverged">A busca automática não roda há mais de {STALE_HOURS} horas. Avise o suporte.</p>
                )}
              </> : <p className="text-ink-soft">Nenhuma busca ainda.</p>}
            </div>
            {last && <Badge tone={last.status === 'done' ? 'received' : 'diverged'}>{last.status === 'done' ? 'Concluída' : last.status === 'abandoned' ? 'Interrompida' : 'Falhou'}</Badge>}
          </div>
          {auto.paused && (
            <div role="alert" className="border-t border-line bg-diverged/5 px-5 py-3 text-sm">
              <p className="font-semibold text-diverged">Buscas pausadas</p>
              <p className="mt-1 text-xs text-ink-soft">O portal recusou o e-mail ou a senha duas vezes. As buscas (automática e manual) ficam paradas até você salvar o acesso de novo no botão Trocar acesso, lá em cima, para o portal não bloquear o usuário da empresa.</p>
            </div>
          )}
        </Card>
      )}
      <Card>
        <CardHeader title="Tabelas da Valor ligadas" />
        <p className="px-5 pt-2 text-[13px] text-ink-soft">A tabela escolhida em Propostas &gt; Importar contratos &gt; Banco Valor (portal) para cada produto e tabela do portal vale para as próximas buscas. Esqueça uma escolha errada e a próxima busca pergunta de novo.</p>
        {links.length === 0 ? <p className="px-5 pb-5 pt-3 text-sm text-ink-soft">Nenhuma tabela ligada ainda.</p> : (
          <ul className="mt-3">
            {links.map(l => (
              <li key={l.external_key} className="flex flex-wrap items-center gap-3 border-t border-line px-5 py-2.5 text-sm">
                <span className="min-w-48 flex-1 text-ink-soft">{l.external_label}</span>
                <span className="min-w-48 flex-1 font-medium text-ink">→ {l.target}</span>
                <form action={forgetValorLink}>
                  <input type="hidden" name="key" value={l.external_key} />
                  <SubmitButton pendingText="..." className="text-[13px] font-medium text-diverged hover:underline">Esquecer</SubmitButton>
                </form>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </section>
  )
}

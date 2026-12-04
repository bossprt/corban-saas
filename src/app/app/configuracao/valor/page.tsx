import { Badge, Card, CardHeader, PageHeader } from '@/components/ui'
import { SubmitButton } from '@/components/SubmitButton'
import { requireAppContext } from '@/lib/appContext'
import { getValorPortalCredential, listValorLinks } from '@/lib/valor-portal.server'
import { ValorCredentialForm } from './CredentialForm'
import { forgetValorLink, saveValorStartDay, testValor } from './actions'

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
  const [credential, links] = await Promise.all([getValorPortalCredential(organization.id), listValorLinks(organization.id)])
  return (
    <section className="space-y-4">
      <PageHeader title="Banco Valor" description="Acesso desta empresa ao portal da Valor, para buscar os contratos. A senha fica guardada criptografada e nunca aparece de novo." />
      <Card>
        <CardHeader title="Acesso ao portal" />
        {!credential ? <p className="px-5 pb-1 pt-3 text-sm text-ink-soft">Nenhum acesso cadastrado.</p> : (
          <div className="mt-3 flex flex-wrap items-center gap-3 border-t border-line px-5 py-3 text-sm">
            <span className="num min-w-48 font-semibold text-ink">{credential.login_hint}</span>
            <span className="flex-1">
              {credential.last_test_at === null ? <Badge tone="pending">Não testado</Badge>
                : <Badge tone={credential.last_test_ok ? 'received' : 'diverged'}>{credential.last_test_ok ? 'Conectado' : 'Falhou'} em {when(credential.last_test_at)}</Badge>}
              {credential.last_test_message && <span className="mt-1 block text-xs text-ink-soft">{credential.last_test_message}</span>}
            </span>
            <form action={testValor}>
              <SubmitButton pendingText="Testando..." className="h-9 rounded-[10px] border border-line px-3 font-medium text-ink-soft hover:bg-surface-muted">Testar</SubmitButton>
            </form>
          </div>
        )}
        {credential && (
          <form action={saveValorStartDay} className="flex flex-wrap items-end gap-3 border-t border-line px-5 py-3">
            <label className="block text-[13px] font-medium text-ink-soft">Importar operações criadas a partir de
              <input name="import_from" type="date" defaultValue={credential.import_from ?? ''} min="2020-01-01" className="field mt-1.5 block w-48" />
            </label>
            <SubmitButton pendingText="Salvando..." className="h-10 rounded-[10px] border border-line px-4 font-medium text-ink-soft hover:bg-surface-muted">Salvar data</SubmitButton>
            <p className="w-full text-xs text-muted">{credential.import_from
              ? `Operações criadas no portal antes de ${credential.import_from.split('-').reverse().join('/')} nunca entram.`
              : 'Sem data: vale só o período escolhido na busca. Deixe vazio e salve para tirar a data.'}</p>
          </form>
        )}
        <details className="border-t border-line px-5 py-3" open={!credential}>
          <summary className="cursor-pointer text-[13px] font-medium text-brand hover:text-brand-strong">{credential ? 'Trocar acesso' : 'Cadastrar acesso'}</summary>
          <div className="pt-3"><ValorCredentialForm /></div>
          <p className="mt-3 text-xs text-muted">Ao salvar, o Corban entra no portal e lê a lista de operações para testar. Nada é gravado no portal, nos contratos ou no financeiro.</p>
        </details>
      </Card>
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

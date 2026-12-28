
**Regras:**
- ADRs aceitas NÃO são editadas — são substituídas por novas.
- Toda decisão arquitetural relevante deve virar um ADR.
- Se uma IA/sessão decide algo que afeta arquitetura, DEVE criar ADR.

---

# DECISÕES ACEITAS

## ADR-0001 — Uso de RLS para isolamento multi-tenant

- **Data:** 11/09/2026
- **Status:** aceita
- **Contexto:** O sistema é multi-tenant. Precisamos de isolamento forte entre organizações que não dependa apenas do backend.
- **Decisão:** RLS (Row Level Security) ativado em TODAS as tabelas de negócio, com policy baseada em `organization_id` extraído do JWT.
- **Alternativas:** isolamento apenas no backend (descartado — uma falha de código vaza dados); schemas separados por tenant (descartado — complexidade operacional).
- **Consequências:**
  - Backend nunca pode consultar sem tenant.
  - Testes por tenant são obrigatórios.
  - Performance exige índice em `organization_id`.
  - Toda nova tabela de negócio precisa de RLS desde a criação.

---

## ADR-0002 — Drizzle ORM como ORM/migrations

- **Data:** 11/09/2026
- **Status:** aceita
- **Contexto:** Precisamos versionar schema, ter SQL puro, integrar bem com RLS do Supabase e ter migrations reversíveis.
- **Decisão:** Usar **Drizzle ORM** para modelagem, queries e migrations.
- **Alternativas:**
  - Prisma (descartado — menos controle sobre SQL puro e RLS)
  - Supabase CLI apenas (descartado — sem tipagem forte automática, menos "código versionado")
  - SQL puro com `node-pg-migrate` (descartado — sem tipagem)
- **Consequências:**
  - Curva de aprendizado para quem só conhece Prisma.
  - Maior controle sobre SQL.
  - Migrations versionadas no repositório.
  - Tipos TypeScript gerados do schema.

---

## ADR-0003 — BullMQ + Redis como fila padrão

- **Data:** 11/09/2026
- **Status:** aceita (não implementada ainda)
- **Contexto:** Operações assíncronas são necessárias: WhatsApp, IA, importações, notificações, webhooks, conciliação.
- **Decisão:** Usar **BullMQ + Redis**.
- **Alternativas:**
  - `pg-boss` (Postgres puro) — aceitável como alternativa inicial se Redis não estiver disponível
  - AWS SQS / Google PubSub — descartado (dependência de cloud específica)
- **Consequências:**
  - Exige Redis na infraestrutura.
  - Workers separados do app Next.js.
  - Observabilidade de fila obrigatória.
  - Todo job deve aceitar `idempotency_key`.

---

## ADR-0004 — Separação `ProductTable` / `ProductTableVersion`

- **Data:** 11/09/2026
- **Status:** aceita
- **Contexto:** Tabelas de produto (taxas, coeficientes, comissões) mudam com o tempo. Precisamos manter histórico sem sobrescrever.
- **Decisão:** Separar identidade lógica (`ProductTable`) da versão imutável (`ProductTableVersion`).
- **Alternativas:** adicionar colunas de versão na mesma tabela (descartado — gera ambiguidade); apenas histórico em audit_logs (descartado — não modela vigência).
- **Consequências:**
  - Propostas referenciam `product_table_version_id`, não apenas o produto.
  - Nunca alterar uma versão publicada.
  - Para mudar regra, criar nova versão com `effective_from` posterior.

---

## ADR-0005 — Índice único de CPF por organização (parcial)

- **Data:** 11/09/2026
- **Status:** aceita
- **Contexto:** CPF deve ser único dentro do tenant, mas soft delete não deve bloquear recadastro. E CPF não pode ser único globalmente (LGPD + realidade de mercado).
- **Decisão:** Índice único **parcial** em `(organization_id, cpf)` com `WHERE deleted_at IS NULL`.
- **Alternativas:**
  - Unicidade global de CPF (descartado — viola LGPD e realidade)
  - Unicidade simples por tenant (descartado — bloqueia após soft delete)
  - Sem unicidade (descartado — permite duplicidade operacional)
- **Consequências:**
  - Sem unicidade global entre tenants.
  - Recadastro após soft delete é permitido.
  - Validação no backend + índice no banco.

---

## ADR-0006 — Imutabilidade de comissões pagas e audit_logs

- **Data:** 11/09/2026
- **Status:** aceita
- **Contexto:** Integridade financeira e rastreabilidade exigem que registros críticos não possam ser alterados.
- **Decisão:** Comissões pagas e `audit_logs` são **imutáveis** — sem UPDATE nem DELETE. Ajustes geram novo registro.
- **Alternativas:**
  - Permitir edição com log (descartado — abre brecha para fraude)
  - Arquivar em tabela separada (descartado — complexidade extra)
- **Consequências:**
  - Relatórios precisam considerar histórico completo.
  - Storage cresce monotonicamente.
  - Ajuste de comissão vira novo registro, nunca sobrescreve.

---

## ADR-0007 — Interface `LLMProvider` obrigatória

- **Data:** 11/09/2026
- **Status:** aceita (não implementada ainda)
- **Contexto:** O projeto não pode depender de um único fornecedor de IA. Diferentes sessões podem usar Gemini, Ollama, OpenAI, Anthropic, etc.
- **Decisão:** Criar abstração `LLMProvider` desde o início, mesmo que exista apenas um provider.
- **Alternativas:** acoplar diretamente a um SDK (descartado — refactor grande depois)
- **Consequências:**
  - Leve overhead inicial.
  - Trocar de IA não exige refactor grande.
  - Testes podem usar um provider falso.

---

## ADR-0008 — Nome do arquivo de estado

- **Data:** 11/09/2026
- **Status:** aceita
- **Contexto:** Evitar resquícios de outros projetos no documento master (o master v1.0 mencionava "AI-FACTORY" indevidamente).
- **Decisão:** O arquivo de estado atual chama-se **`CORBAN-CURRENT-STATE.md`**.
- **Alternativas:** `AI-FACTORY-CURRENT-STATE.md` (descartado — nome de outro projeto)
- **Consequências:** Consistência com a regra de "não misturar projetos".

---

## ADR-0009 — Estrutura oficial de pastas: `src/app/`

- **Data:** 11/09/2026
- **Status:** aceita
- **Contexto:** O repositório tem DUAS pastas `app/` concorrentes (raiz e dentro de `src/`). Isso cria ambiguidade de roteamento e confusão para IAs.
- **Decisão:** Manter **`src/app/`** como raiz do App Router. Apagar `app/` da raiz.
- **Alternativas:**
  - Manter `app/` na raiz (descartado — `src/lib/` já existe, coerência com `src/` é melhor)
  - Monorepo desde o início (descartado — complexidade prematura)
- **Consequências:**
  - Toda lógica vive dentro de `src/`.
  - `tsconfig.json` pode precisar ajuste de `baseUrl`/`paths`.
  - Toda IA deve respeitar essa estrutura.
- **Status de execução:** **pendente** — decisão tomada, execução não realizada.

---

## ADR-0010 — Modelo de trabalho com múltiplas IAs

- **Data:** 11/09/2026
- **Status:** aceita
- **Contexto:** O projeto pode ser trabalhado por DeepSeek, ChatGPT, Claude, Gemini e Llama local simultaneamente. Isso pode gerar conflito e perda de contexto.
- **Decisão:**
  - IA arquiteta (chat) decide, documenta, gera prompts.
  - IA executora (VS Code) executa, edita, commita.
  - Usuário é a ponte entre os dois.
  - Toda IA registra em `DECISIONS.md` e `CHANGELOG.md`.
  - Se houver conflito, o master vence.
- **Alternativas:** uma única IA para tudo (descartado — dependência de fornecedor); sem protocolo (descartado — caos).
- **Consequências:**
  - Handoff entre IAs é padronizado.
  - Documentação é obrigatória.
  - Nenhuma IA sobrescreve decisão de outra sem documentar.

---

# DECISÕES PENDENTES

| # | Pergunta | Recomendação | Prazo sugerido |
|---|---|---|---|
| P1 | Monorepo ou app único? | App único por ora; migrar quando surgir primeiro worker separado | Antes do primeiro worker |
| P2 | Supabase Auth ou Auth.js? | Supabase Auth (já instalado) | Fase 2 |
| P3 | Storage: Supabase puro ou S3-compatível? | Supabase Storage no início | Fase 7 |
| P4 | Provedor inicial de WhatsApp? | Meta Cloud API (gratuito até certo volume) | Fase 11 |
| P5 | Provedor inicial de assinatura eletrônica? | Clicksign (mais comum no Brasil) | Fase 8 |
| P6 | Hospedagem final: Vercel + Supabase ou VPS? | Vercel + Supabase no início | Fase 1 |
| P7 | Adicionar Gemini (grátis) no Continue para modo Agent? | Sim — Llama 3 local é limitado | Antes da limpeza de pastas |

---

# FIM

---

## ADR-0011 — Membership explícito e contexto tenant fail-closed

- **Data:** 17/09/2026
- **Status:** aceita; substitui a parte do ADR-0001 que dependia de `organization_id` no JWT como fonte única de tenant.
- **Contexto:** O banco vivo usa `profiles.organization_id` e `get_user_organization_id()`. Isso suporta apenas um vínculo simples por usuário e não é suficiente para a evolução V2 de RBAC, múltiplas organizações e revogação contextual.
- **Decisão:** Introduzir `organization_memberships` como vínculo explícito entre usuário e organização. O tenant efetivo deve ser resolvido de forma fail-closed a partir de sessão autenticada + membership ativo/autorizado. Claims/JWT podem otimizar contexto, mas não substituem a validação vigente no backend/banco.
- **Migração:** aditiva primeiro; preservar `profiles.organization_id` durante transição e migrar memberships existentes de forma idempotente. Nenhuma remoção do legado até testes de isolamento e compatibilidade passarem.
- **Segurança:** policies V2 serão explícitas por operação; inserts/updates exigirão `WITH CHECK` coerente. Relações tenant-scoped críticas devem impedir referência cruzada entre organizações.
- **Consequências:** um usuário poderá futuramente participar de mais de uma organização; revogação de membership passa a ser fonte operacional; testes A/B entre tenants tornam-se gate obrigatório; código não pode confiar apenas em tenant enviado pelo cliente.


---

## ADR-0012 — Identidade canônica, canais comerciais e rede de distribuição

- **Data:** 18/09/2026
- **Status:** aceita conceitualmente; substitui a linearidade `Bank → Provider/Master → ...` da seção 6 do Master V2.
- **Evidência operacional:** Smart pode operar o mesmo banco/tabela simultaneamente como Sub e via Correspondentes parceiros (ex.: Efetiva Mais/Bevicred), com comissões diferentes. A Smart também pode ser Master e possuir Subs abaixo dela.
- **Decisão:** Banco/tabela são identidades canônicas independentes do canal. Master, Subestabelecido e Parceiro são papéis da relação comercial, não tipos permanentes da empresa. Uma organização pode ocupar papéis diferentes simultaneamente, inclusive para o mesmo banco.
- **Identidade:** Proposal possui UUID interno imutável. Identidades externas são vinculadas separadamente; número de proposta bancária é match forte, preservando instituição+numero como chave externa defensiva. Tabelas também possuem identidade canônica e aliases/códigos por canal.
- **Canal:** cada canal registra contraparte, papel, códigos/nomenclaturas externas, vigência e condições comerciais. A mesma tabela pode ter múltiplos canais concorrentes.
- **Rede:** tenant pode vender para organizações acima e receber produção de organizações abaixo. CNPJ/identificadores da rede determinam o produtor econômico quando relatórios externos consolidam Subs.
- **Financeiro:** separar produção, comissão gerada, direito econômico, pagador, recebido e divergência. Split de Sub pode ser 100/0, 95/5, 90/10 etc. por regra/versionamento, inclusive por componente.
- **Componentes:** à vista, diferido, antecipação do diferido, bônus/campanha e outros componentes são separados. Antecipação converte o diferido conforme fator vigente; não soma o percentual nominal do diferido como receita imediata.
- **Histórico:** proposta congela rota, identidades externas e regras financeiras vigentes. Alterações futuras não recalculam proposta histórica.
- **Conciliação:** matching determinístico por identidade externa forte; ambiguidades exigem Human Gate. Pagamento direto do banco ao Sub não transforma comissão do Sub em receita da Master; somente a participação econômica da Master e bônus elegíveis entram como receita esperada da Master.

## ADR-0013 — Adapter 2Tech, contrato canônico de observação e fail-closed de reversões
- **Data:** 18/09/2026
- **Status:** aceita.
- **Decisão 1 (adapter):** `2tech/busca_contrato_file` (contrato 1.0.0) trata 2Tech como *provider* e a instituição financeira como dimensão separada, lida apenas de coluna explícita. `StatusBancoCliente`, `StatusEmpresaVendedor` e `StatusProposta` permanecem independentes; nenhum texto de status vira estado canônico. Comissão em branco (`not_reported`) é distinta de zero (`reported_zero`) e nenhuma das duas significa ausência de receita. Semântica financeira do adapter é `production_report`: não afirma comissão nem pagamento.
- **Decisão 2 (schema):** impressão digital dos cabeçalhos; schema sem coluna de identidade de proposta ou sem coluna de semântica conhecida é colocado em quarentena (linhas `record_kind='other'`, sem número de proposta). Impressões conhecidas só são registradas após validação com arquivo real; até lá todo schema é `unverified`.
- **Decisão 3 (canônico/conflitos):** códigos de provider são aliases (`canonical.ts`), nunca enums. Identidade de proposta = instituição + número, independente do provider. `conflicts.ts` detecta replay, duplicata no lote, múltiplas fontes, status contraditório, correção posterior, identidade ambígua e linhas de tenants distintos (bloqueio); `autoPublishAllowed` é sempre `false`.
- **Decisão 4 (achados de revisão adversarial no banco live, corrigidos apenas em migrations preparadas):** (a) `refresh_financial_reconciliation` somava reversões (valores são >= 0) em vez de subtrair; (b) eventos `reversal`/`adjustment` podiam ser inseridos diretamente sem validar organização/proposta/componente/valor; (c) `authenticated` tinha TRUNCATE/REFERENCES/TRIGGER em quase todas as tabelas de tenant, o que ignora RLS e triggers de imutabilidade. Correções em `20260919_*`, aguardando Human Gate.
- **Consequência:** nada de `20260919_*` está aplicado no Supabase remoto.

## ADR-0014 — Ledger append-only com reversões parciais, tenant derivado do recurso e blockers live
- **Data:** 19/09/2026
- **Status:** aceita; migrations correspondentes PREPARADAS, não aplicadas (Human Gate).
- **Decisão 1:** reversão é evento compensatório; várias reversões parciais do mesmo evento são válidas e o total acumulado não pode exceder o original. Não existe UNIQUE por `reverses_event_id`. Concorrência: advisory lock por evento original antes de ler a soma (RPC e trigger); isolamento diferente de READ COMMITTED é rejeitado.
- **Decisão 2:** todo tipo de evento financeiro só entra por publisher governado; `adjustment` e tipos sem publisher permanecem bloqueados.
- **Decisão 3:** o tenant de uma operação é derivado do recurso (evento, proposta, lote) e só depois se exige membership ativo naquele tenant; nunca `organization_memberships ... limit 1`. Classificação completa em `docs/audits/AUDIT-2026-09-19-TENANT-RESOLUTION-AND-LIVE-BLOCKERS.md`.
- **Decisão 4:** `financial_reconciliation_cases` só recebe valores derivados via `refresh_financial_reconciliation`; humanos apenas resolvem casos com nota.
- **Decisão 5:** `attach_import_batch_adapter` é SECURITY DEFINER estreito (única forma de gravar linhagem de adapter) porque `import_batches` não tem policy de UPDATE.
- **Achados live (A):** `has_active_organization_role` sem EXECUTE para `authenticated` (todas as escritas com RBAC falham) e `digest()` não qualificado sob `search_path=public` (ingestão e publisher de evidência falham).

## ADR-0015 — Helper de RBAC como SECURITY INVOKER, definer só em schema privado, leitura financeira supervisor+
- **Data:** 19/09/2026
- **Status:** aceita; migrations correspondentes PREPARADAS, não aplicadas.
- **Decisão 1:** `has_active_organization_role` passa a SECURITY INVOKER (mesma assinatura). O definer era desnecessário: `organization_memberships` tem uma única policy (`select_self`) que não chama o helper e expõe exatamente as linhas que o helper lê. Remove o WARN do advisor sem tocar 36 policies e 10 funções.
- **Decisão 2:** quando um SECURITY DEFINER for inevitável (escrita em tabela sem policy de UPDATE), ele vive no schema não exposto `private` (PostgREST expõe só `public` e `graphql_public`, verificado), com `search_path=''`, sem argumento de organização e tenant derivado do recurso; a entrada pública é INVOKER. Caso atual: `private.attach_import_batch_adapter`.
- **Decisão 3:** dados de comissão/financeiro são legíveis apenas por supervisor+ no banco (RLS), não só na UI. Colunas de comissão em `proposal_commercial_snapshots` e `import_normalized_rows` exigem views por coluna (dívida B).
- **Decisão 4:** conflitos de importação são registrados de forma persistente, ligados às linhas raw imutáveis, idempotentes por fingerprint, sem poder publicar verdade financeira (`auto_publish_allowed=false` por CHECK).
- **Decisão 5:** o E2E rollback-only contra o schema live é o gate obrigatório antes de considerar uma cadeia de RPCs "funcional"; validação estrutural não basta (quatro RPCs live nunca funcionaram para usuário real).

## ADR-0016 — Segurança por coluna via readers privados, tenant ativo explícito, resolução imutável, leads como CRM
- **Data:** 20/09/2026 — **Status:** aceita; migrations `20260920_*` PREPARADAS, não aplicadas.
- **Decisão 1:** como `authenticated` é um único role de banco, colunas econômicas de tabelas mistas (`import_normalized_rows`, `proposal_commercial_snapshots`) saem do SELECT direto e são servidas por readers SECURITY DEFINER no schema `private` (membership + supervisor+ dentro), com wrappers INVOKER em `public`. Readers devem tratar role NULL como proibido (`coalesce(role,'')`).
- **Decisão 2:** o tenant ativo é explícito e determinístico: um membership → ele; vários → cookie `corban_org` re-validado contra memberships ativos a cada request; senão `/organizacao`. O client do app é escopado à organização ativa; RPCs derivam o tenant do recurso; RPCs sem recurso recebem `p_organization_id` validado.
- **Decisão 3:** catálogo comercial (`product_table_external_identities`) = manager+ em política e RPC.
- **Decisão 4:** a resolução de conciliação (nota/quem/quando) só muda junto da transição open→resolved, é carimbada pela sessão e é imutável; refresh não reabre caso resolvido.
- **Decisão 5:** Lead é registro de CRM com timeline append-only, sem colunas financeiras; escrita só por RPC; conversão atômica/idempotente; intake idempotente por (organização, canal, ref externa).
- **Decisão 6:** submissão externa passa por executor idempotente com ledger; providers externos ficam bloqueados por padrão; Bevicred permanece DEFERRED (recusa incondicional).

## ADR-0017 — Estado de integration_runs no banco, lease com fencing, evidência determinística, esteira só por RPC
- **Data:** 21/09/2026 — **Status:** aceita; migrations `20260921_*` PREPARADAS, não aplicadas.
- **Decisão 1:** a posse de um run é do BANCO, não de memória do worker: `claim_integration_run` serializa por `SELECT … FOR UPDATE` na identidade única (tenant, binding, fingerprint), concede lease + `claim_token` (fencing). Worker que perdeu o token não escreve mais nada; lease vencido permite takeover contando tentativa.
- **Decisão 2:** máquina de estados fail-closed em trigger (queued→running, running→running/succeeded/failed, failed→running só se não terminal e com tentativas, queued/failed→cancelled). `succeeded` exige artefato `response_metadata`; identidade do run é imutável; DELETE impossível; artefatos append-only e idempotentes por hash.
- **Decisão 3:** fencing por token e não por expiração: um worker lento e sozinho ainda registra o resultado real (evita segunda submissão ao provider). Revogação de membership bloqueia novo claim/retry/cancel, mas não descarta resultado em voo.
- **Decisão 4:** funções de worker são SECURITY INVOKER executáveis só por `service_role` (nenhum SECURITY DEFINER novo). Segredo em metadata/artefato/erro é rejeitado pelo banco e redigido antes pelo app (redactor determinístico e idempotente).
- **Decisão 5:** providers declaram `CapabilityManifest`; o executor consulta o manifest, nunca o nome do provider. Registro de providers guarda o estado de homologação; 2Tech = `awaiting_real_file`, Bevicred = `deferred`.
- **Decisão 6:** esteira (`operational_cases`, `operational_events`, `digitization_jobs`) só é escrita por RPC governada (token de guarda); eventos são append-only. Sucesso de provider é evidência de execução, nunca receita nem status pago.

## ADR-0018 — Worker server-only, dispatch consultivo, retry ≠ reexecução, escrita de proposta/timeline só por RPC
- **Data:** 22/09/2026 — **Status:** aceita; `20260922_worker_governance_v1` PREPARADA, não aplicada.
- **Decisão 1:** o worker é um ciclo limitado (`runDispatchCycle`, no máximo 25 itens, sem loop nem timer) acionado por algo externo (rota `POST /api/integrations/dispatch` com segredo Bearer, CLI ou fila). A rota fica DESABILITADA (503) enquanto `INTEGRATION_WORKER_SECRET` não existir e não é agendada em lugar nenhum.
- **Decisão 2:** `list_dispatchable_integration_runs` é consultivo; quem decide é `claim_integration_run` no banco (lease + fencing). O payload persistido em `metadata.request` é sempre redigido, então requests devem carregar REFERÊNCIAS (ids), nunca PII.
- **Decisão 3:** provider local/fake só resolve fora de produção E com `CORBAN_ALLOW_LOCAL_PROVIDERS=1`, e só se o manifest do adapter for idêntico ao do registro. Providers vêm do registro; nunca de `if provider===`.
- **Decisão 4:** RETRY continua a MESMA execução (governada pelo claim: espera, tentativas, lease). REEXECUÇÃO cria um run NOVO com `parent_run_id` + motivo obrigatório (10–500), fingerprint derivado do pai, idempotente por pai, manager+, só de pai terminal (falha terminal ou cancelado). Run concluído nunca é reexecutado; run retentável usa retry. O pai nunca é alterado.
- **Decisão 5:** `proposals_v2` e `customer_timeline_events` só são escritos por RPC governada (token transacional); identidade da proposta é imutável mesmo com o token; timeline é append-only inclusive para o owner. O trigger de proposta é nomeado para disparar antes dos guards antigos.
- **Decisão 6:** CORREÇÃO de regressão LIVE: `transition_operational_case` não setava o token da esteira exigido pelo hardening LIVE de 20260921 e falhava para todos os usuários; redefinida na nova migration.

## ADR-0019 — Despacho escopado por adapter, histórico de tentativas imutável, orçamento de tempo, replay idempotente de PAID
- **Data:** 23/09/2026 — **Status:** aceita; `20260923_worker_dispatch_hardening_v1` e `20260924_confirm_paid_replay_v1` PREPARADAS, não aplicadas.
- **Decisão 1:** o worker só pede ao banco runs de adapters que ele consegue executar (`p_adapter_keys`). Runs sem provider utilizável (2Tech sem arquivo, Bevicred, fake em produção) NÃO ocupam slots do ciclo. Ordenação por "momento em que ficou elegível" (`coalesce(next_attempt_at, lease_expires_at, created_at)`), sem prioridade inventada.
- **Decisão 2:** toda tentativa falha e todo lease expirado viram artefato `diagnostic` append-only (idempotente por tentativa). O retry limpa as colunas vivas de erro, mas o histórico nunca some. Mensagem de falha com cara de segredo vira marcador fixo e não trava mais o run.
- **Decisão 3:** um ciclo tem orçamento de relógio (`budgetMs`); não inicia run novo se não couber um timeout de provider. Defaults serverless: timeout 20s, lease 60s, orçamento 45s, `maxDuration` 60s. O que sobra fica elegível no próximo ciclo.
- **Decisão 4:** o fake local só resolve com `NODE_ENV` em {development,test} E `CORBAN_ALLOW_LOCAL_PROVIDERS=1` (allow-list; NODE_ENV ausente/desconhecido não basta).
- **Decisão 5:** o endpoint de dispatch é uma função pura (`handleDispatchRequest`): 503 sem segredo forte, 403 para credencial errada/malformada, corpo só com contagens; esquema Bearer case-insensitive, credencial exata.
- **Decisão 6:** replay de `confirm_proposal_paid_from_import` devolve a mesma evidência (idempotente) em vez de errar com `proposal_must_be_approved`.

## ADR-0020 - Governed team access lifecycle (invitations, role/status changes, admin audit)
- **Data:** 24/09/2026 - **Status:** aceita; `20260925_team_access_lifecycle_v1` PREPARADA, NAO aplicada.
- **Decisao 1:** identidade continua sendo Supabase Auth + `organization_memberships`. Nao existe segundo sistema de identidade nem token de convite proprio: o e-mail/link e emitido e verificado pelo Auth.
- **Decisao 2:** toda escrita de membership/convite/auditoria passa por RPC SECURITY INVOKER + guard trigger (`corban.membership_rpc`). O authenticated perde INSERT/DELETE em memberships e so atualiza `role,status,updated_at`. Nenhuma funcao SECURITY DEFINER nova (baseline 8 mantido).
- **Decisao 3 (politica):** admin gerencia todos; gerente so supervisor/agente (no perfil atual E no novo); ninguem altera o proprio acesso; supervisor/agente nada. Perder o ultimo admin e estruturalmente impossivel (so admin toca admin, nunca a si mesmo).
- **Decisao 4:** aceite de convite e service_role-only, usa a identidade validada pelo Auth (`getUser`, `email_confirmed_at`). Convite nunca altera silenciosamente o perfil de um membro ativo; membro desativado e reativado com o perfil do convite (resultado explicito).
- **Decisao 5:** auditoria append-only (`organization_admin_events`), sem token/senha/segredo. Limite de 20 convites/hora/ator no banco.
- **Decisao 6:** visibilidade de comissao continua fail-closed (supervisor+) e centralizada em `canViewCommission`; a decisao comercial sobre o agente segue PENDENTE do Owner (ver gap analysis).
- **Decisao 7:** `/api/health` publico so devolve app+banco; prontidao de worker/provedor e visivel apenas a supervisores logados. Providers locais sempre rotulados `LOCAL / TESTE`.

## ADR-0021 - Governed simulation writes and merged membership SELECT policy
- **Data:** 24/09/2026 - **Status:** aceita; `20260926_simulation_governance_v1` e `20260927_membership_select_policy_merge_v1` PREPARADAS, nao aplicadas.
- **Decisao 1:** simulacoes so nascem por `create_simulation` (INVOKER): tenant derivado do cliente, tabela publicada do MESMO tenant, taxa/coeficiente da versao, parcela calculada no banco, ator = auth.uid(). Escrita direta (INSERT/UPDATE/DELETE) fica recusada por guard trigger + grants por coluna.
- **Decisao 2:** `expected_commission_amount` e `released_amount` de simulacoes ficam NULL: nao existe fonte governada, portanto nada pode forja-los. Metadata da tabela nao e copiada para snapshots.
- **Decisao 3:** a acao do app mantem um fallback TEMPORARIO (insert calculado no servidor) apenas quando o PostgREST informa que a RPC nao existe; depois da migration o banco recusa esse insert. Remover apos aplicar.
- **Decisao 4:** duas policies permissivas de SELECT em `organization_memberships` viram uma so (mesma logica OR), para limpar o warning do advisor de performance sem mudar visibilidade.
- **Decisao 5:** recuperacao de senha usa Supabase Auth com resposta identica para qualquer e-mail; a politica de senha final e do Auth (runbook).

## ADR-0022 - Operator feedback through whitelisted redirect codes; revoked-actor runs leave the dispatch list
- **Data:** 25/09/2026 - **Status:** aceita; `20260928_revoked_actor_dispatch_v1` PREPARADA, nao aplicada.
- **Decisao 1:** em producao o Next.js esconde a mensagem de `Error` lancado por server action; por isso as acoes do fluxo do operador redirecionam com um codigo (`?f=ok:...|erro:...`) e o shell mostra texto fixo de uma lista branca. Texto arbitrario na URL nunca e renderizado. Erros do banco viram codigo, nunca texto.
- **Decisao 2:** uploads: o tipo aceito e o dos primeiros bytes (PDF/JPEG/PNG/WebP) e precisa coincidir com o declarado; tamanho, vazio e nome sao verificados antes de tocar banco/Storage.
- **Decisao 3:** run cujo criador perdeu acesso sai da lista de dispatch (mesma regra do `claim`) e e encerrado por `sweep_orphaned_integration_runs` (service_role): queued/retry -> cancelled, running vencido -> failed terminal, codigo fixo sanitizado. O worker chama o sweep antes de listar, best effort.
- **Decisao 4:** menu por perfil e dashboard do operador limitado aos proprios registros sao conveniencia de UX; a autorizacao continua no banco.

## ADR-0023 - Catalog publication through governed RPCs; platform-owned reference catalog; Vercel-safe uploads
- **Data:** 25/09/2026 - **Status:** aceita; `20260929_catalog_publish_v1` PREPARADA, nao aplicada.
- **Decisao 1:** publicar versao de tabela e checklist so pelas RPCs `publish_product_table_version` (admin/gerente) e `publish_document_checklist_template` (supervisor+), INVOKER, com guard trigger (GUC `corban.catalog_rpc`). INSERT de authenticated e sempre rascunho; publicar substitui a versao anterior na mesma transacao; publicada continua imutavel.
- **Decisao 2:** o catalogo de referencia global e da PLATAFORMA: escrito apenas pela rota `/api/admin/reference-catalog` (administrador de plataforma, upsert idempotente por codigo, auditado, sem dado inventado). Tenants montam rotas/tabelas/checklists sobre ele.
- **Decisao 3:** etapas padrao da esteira (7 estados, sem `paid`, sem SLA) sao dominio, nao dado comercial; criadas sob demanda por gerente/admin.
- **Decisao 4:** bootstrap de organizacao exige CNPJ valido (guardado so com digitos), recusa duplicata e pede confirmacao explicita para nome parecido; id do tenant vem do banco.
- **Decisao 5:** upload de documento limitado a 4 MB (limite de corpo da Vercel); upload direto ao Storage fica como P1. Origem publica: `NEXT_PUBLIC_SITE_URL` obrigatoria em producao; fallback so para mesma origem.

## ADR-0024 - Commercial Model V3: catalogo comercial do tenant, condicao unica e grupos de comissao dinamicos
- **Data:** 26/09/2026 - **Status:** aceita; `20261002_commercial_model_v3_foundation_v1` PREPARADA, testada rollback-only (100 checks ALL PASS), NAO aplicada (Human Gate).
- **Decisao 1:** aditivo e compativel: tabelas novas do tenant (`organization_banks/providers/agreements`, `commission_groups`) ao lado das globais legadas; `organization_product_routes` ganha o formato V3 (banco + convenio + provedor opcional) por CHECK exclusivo, sem renome nem drop. Historico intacto.
- **Decisao 2:** Tipo de Contrato (`contract_types`) e estrutura GLOBAL somente leitura, sem produto/banco/tenant. Convenios nacionais (27 governos incl. DF + 26 prefeituras de capitais) sao templates globais sem banco; o tenant os habilita e o banco força o nome oficial. Produto operacional = tabela comercial do tenant.
- **Decisao 3:** condicao comercial = uma linha por versao/Tipo de Contrato/prazo com coeficiente e/ou taxa (lidos por todo membro, a simulacao precisa) e, separados e supervisor+, comissao recebida e uma participacao por grupo, gravados numa unica RPC `save_commercial_condition` (INVOKER, guard-token). Versao publicada congela suas condicoes.
- **Decisao 4:** grupos sao regras dinamicas do tenant com `calculation_basis` explicito (`percent_of_production` | `percent_of_received_commission`). Grupos sao vendedores ALTERNATIVOS da mesma operacao (a linha de exemplo do V3 paga 11% sobre 7% recebidos): o teto e POR GRUPO (um grupo nunca recebe mais que a comissao recebida), nunca a soma entre grupos. Comissao recebida e repasse continuam conceitos separados; gerente/supervisor sao grupos opcionais.
- **Decisao 5:** dinheiro/percentual so NUMERIC no banco e string decimal canonica + BigInt escalado no app; nunca Float. Codigos tecnicos sao gerados pelo banco/servidor e nunca digitados nem exibidos.
- **Decisao 6:** importacao CSV/XLSX admite uma coluna por grupo; coluna desconhecida, duplicada ou ambigua RECUSA o arquivo inteiro; celula vazia = grupo fora da condicao (nao zero). Salvamento linha a linha pela mesma RPC, idempotente.
- **Decisao 7:** politica de repasse (V3 §20): tabelas `payout_policies/versions/items`, versoes IMUTAVEIS (salvar = nova versao), percentual da comissao RECEBIDA por grupo, base bruta ou liquida (desconto/imposto configuravel), reutilizavel em lote; a condicao guarda recebida bruta, base usada, versao da politica e origem de cada participacao (manual/politica/ajuste). Efetivo = `round(base x pct / 100, 6)` calculado no banco. Origem da Producao (V3 §19.3): `own` sem empresa externa, `third_party` exige a empresa de origem (CHECK).
- **Decisao 8:** agente de importacao por IA, metering de creditos e agente operacional (V3 §20.6, §21-§23) NAO fazem parte desta migration: exigem chave de provedor de IA e gasto (Human Gate); o pipeline deterministico com previa entregue aqui e a camada sobre a qual o agente vai operar.
- **Decisao 9:** comissao continua fail-closed (supervisor+); simulacao por condicao (`create_simulation_for_condition`) nunca copia comissao. Integracao dos grupos com snapshot/split/repasse fica para a proxima onda.

## ADR-0025 - Next wave V3: atomic import, provider-agnostic AI import, metering, Action Center (prepared)
- **Data:** 20/09/2026 - **Status:** aceita para preparacao; `20261004_commercial_bulk_import_v1`, `20261005_ai_import_metering_v1`, `20261006_action_center_v1` PREPARADAS, nao aplicadas.
- **Decisao 1:** importacao comercial atomica no banco: `import_commercial_conditions` reaproveita `save_commercial_condition` (uma unica implementacao das regras), tudo-ou-nada, idempotente por versao + Tipo de Contrato + prazo, recusa devolve a lista de linhas.
- **Decisao 2:** IA e acelerador, nunca dependencia: o mapper so PROPOE qual coluna significa o que; validador deterministico (coluna inventada descartada, campo financeiro exige confianca E evidencia numerica, colunas desconhecidas preservadas); reuso de mapping so com layout identico; mudanca de layout volta para revisao humana; nada importa sem a previa humana; manual sempre disponivel.
- **Decisao 3:** Gemini e apenas um adapter (`ImportMapper`); a chave e INJETADA por modulo servidor, nunca lida nem guardada pela biblioteca; sem chave/limite/creditos/tarifa a IA fica fechada.
- **Decisao 4:** metering: IA desligada por padrao por tenant; reserva ANTES da chamada, liquidacao unica, ledger append-only, teto mensal, idempotencia por chave; custo do provedor separado dos creditos cobrados; nenhum preco no produto; so `service_role` concede creditos/limites.
- **Decisao 5:** Action Center deterministico primeiro: regras puras no app (com evidencia), ciclo de vida e historico no banco (um item ativo por chave; ignorar exige motivo; resolvido e final; historico append-only); regra cujo dado nao pôde ser lido NAO e avaliada (indisponivel != zero); nenhum alerta altera dado de negocio; sinais so por eventos/SLA objetivos, nunca desempenho subjetivo.
- **Decisao 6:** CEP: consulta autenticada, sem chave, ao ViaCEP; so sugere; nunca sobrescreve o que a pessoa digitou/salvou; falha nao bloqueia; endereco no `customer_addresses` ja existente (auditar as tabelas LIVE antes de desenhar DDL).
- **Decisao 7:** payout/snapshot (onda F) so DESENHADO em `docs/audits/AUDIT-2026-09-20-NEXT-WAVE-V3.md`: falta vincular usuarios a grupos; snapshot V3 vai em `proposal_commercial_snapshots` (nao em `proposals_v2.commercial_snapshot`, legivel por operador); ledger so a partir do snapshot congelado; base da comissao e decisao do Owner.


## ADR-0026 - Product navigation by business domain + triple-review execution protocol
- **Data:** 20/09/2026 - **Status:** aceita.
- **Decisão 1:** navegação principal do Corban OS é por domínio de trabalho: Visão geral, CRM, Operacional, Financeiro, Cadastros, Relatórios, Configuração.
- **Decisão 2:** cadastros e módulos detalhados ficam atrás de hubs; a página principal não vira lista infinita.
- **Decisão 3:** páginas antigas continuam acessíveis; esta onda não migra nem apaga dados e não altera RLS.
- **Decisão 4:** toda execução relevante passa por revisão de completude, adversarial e validação real antes de ser aceita.
- **Decisão 5:** Claude não é executor padrão; só entra quando houver capacidade local necessária, sempre com fila longa e disciplina de contexto.

## ADR-0027 - Product reset: owner-validated operation map replaces ChatGPT-era docs as product truth
- **Data:** 24/09/2026 - **Status:** aceita.
- **Contexto:** read-only audit (24/09/2026) found a solid technical base (RLS on all 109 tables, exact BigInt money math, commercial catalog) but no operational use: clients, leads, simulations, proposals_v2, contracts and financial_events hold 0 rows. Tax, received-commission settlement and seller payout do not close a cycle. Production has 4 applied migrations absent from every Git branch (commercial_condition_amount_ranges_v1, commercial_condition_term_ranges_v1, term_range_import_paths_v1, move_btree_gist_extension_v1).
- **Decisão 1:** `.ai/MAPA-OPERACAO.md` (v2, approved by the owner) is the product source of truth. CORBAN-OS-* documents become hypotheses to verify against code and database.
- **Decisão 2:** Corban works standalone. DeskcommCRM is an optional client of Corban's public API (`/api/v1`, per-tenant keys, signed outbound webhooks); nothing in Corban depends on it.
- **Decisão 3:** no percentage or policy is hard-coded. Commission, tax, company margin, split, deferred payout, negative-balance and payout-period policies are owner-configurable, versioned and frozen on the proposal. Rule precedence: global < bank/table < commission group < seller < exception.
- **Decisão 4:** seller payout runs on an immutable debit/credit ledger per seller; chargebacks debit everyone who received from the contract proportionally; payout only after bank receipt and reconciliation; money leaves only with human approval.
- **Decisão 5:** visual layer is rebuilt with an own design system (Radix Primitives, TanStack Table, cmdk, Recharts, IBM Plex), light theme by default, pluggable brand tokens, mobile-first seller screens. A static mockup is approved before any UI code.
- **Decisão 6:** execution follows phases F0–F11 in MAPA-OPERACAO.md, starting with F0 (bring production-only migrations into Git). Every phase needs owner approval before starting and ends proven on screen with real data.

## ADR-0028 - Commission receipt: report import, contract-by-contract reconciliation and immutable receipt ledger
- **Data:** 24/09/2026 - **Status:** aceita (F5).
- **Contexto:** the ChatGPT-era import pipeline, financial evidence ledger and integration hub had zero rows and did not know the F4 commission engine. The owner approved removing them (migration `20260924171033_remove_legacy_models_v1`, backup of the 8 configuration rows kept outside the repository).
- **Decisão 1:** a paying source is an organization bank or promoter. Each source and report kind (upfront, deferred, chargeback) has a saved column layout; the app parses XLSX/XLS/CSV and sends exact decimal strings. Ambiguous or over-precise amounts are refused, never rounded.
- **Decisão 2:** lines match proposals by ADE (letters and digits only) within the routes of the paying source and are compared to the cent (owner: zero tolerance) with the commission frozen by the F4 engine. Upfront = received amount of the non-deferred parts; deferred = the installment's received amount, the last one with the residual; chargeback = up to the net received.
- **Decisão 3:** a report is a draft until confirmed with `financeiro.approve`; every line must be ok, divergent or ignored with a reason, and a declared total must equal the lines. Confirmation writes `commission_receipts`, append-only, one receipt per proposal component and installment. Divergences stay open until accepted with a note; corrections are new entries.
- **Decisão 4:** alerts (paid without receipt after 30 days, open divergence, missing deferred installment after one month of grace, chargeback in the last 30 days) come from `finance_alerts` and feed the Action Center for supervisors and above with finance access.

## ADR-0029 - Seller payout: current account per person, proportional chargeback, two-eyes approvals
- **Data:** 24/09/2026 - **Status:** aceita (F6).
- **Decisão 1:** one account per person: the registered seller or broker, with or without login, or a team member who is not a seller. Entries are immutable. The kinds are commission, chargeback, advance, bonus, discount, adjustment and payout.
- **Decisão 2:** commission is credited when a receipt is reconciled: matched receipts on confirmation, divergent ones only after acceptance. The split uses the percentages frozen on the proposal over the amount actually received. Deferred installments credit the team only when the frozen rule pays the deferred.
- **Decisão 3:** a chargeback debits each person the same fraction of what they received from the contract, rounded to the cent and capped at what they received.
- **Decisão 4:** the payment model is a company default with a per-person override.
  - Closing: a period statement; a negative carry is deducted at most `debt_limit_pct` of the net per statement (owner: 30%).
  - Internal account: a withdrawal up to the available balance.
  - Changing the company default pins accounts that have history. Moving an account to closings opens with its current balance, so nothing is paid twice.
- **Decisão 5:** manual entries, statements and withdrawals are approved by someone other than whoever created them and other than the account holder. Payment is marked by hand with a date and a receipt (CNAB/PIX in F8).
- **Correção F4:** the originator of a proposal with a seller is that seller, never whoever typed the proposal. A seller without login has no inherited hierarchy, so the supervisor and manager shares stay with the company.

## ADR-0030 - Documentation reset: only live documents stay in the repository
- **Data:** 24/09/2026 - **Status:** aceita (limpeza aprovada pelo dono).
- **Contexto:** 65 ChatGPT-era documents (master plans, wave specs, audits, pilot scripts, runbooks) described models removed in F5, plans never built and states that were no longer true. Agents were told to read them as the source of truth. All of them are recoverable from the tag `backup/docs-pre-cleanup`.
- **Decisão 1:** the documents in force are `.ai/MAPA-OPERACAO.md` (product), `.ai/RULES.md`, `.ai/DECISIONS.md`, `.ai/CURRENT-TASK.md`, `.ai/CHANGELOG.md`, `README.md`, `docs/DEPLOY.md`, `docs/deployment/ENVIRONMENT-VARIABLES.md` (read by a unit test and by error messages) and `docs/imports/GOV-ACRE-V114.md` (external rate-table knowledge, source file in `data/source-evidence/`). What is implemented is decided by the code, the migrations and the live database.
- **Decisão 2 (kept from the smart commercial import spec):** `src/lib/imports/smart-file.ts` is the single entry point that turns CSV, XLSX, XLS (BIFF, via `@e965/xlsx`) and PDF (via `unpdf`) into rows; the format is decided by the first bytes, not by extension or MIME. `@e965/xlsx` was chosen over `xlsx` (known CVEs, unmaintained since 0.18.5) and `unpdf` over `pdf-parse`/`pdfjs-dist` (size and maintenance). Limits: 2 MB spreadsheet (`SMART_FILE_LIMITS`), PDF limit in `smart-pdf.ts`, source rows in `SMART_LIMITS`. Not handled yet: XLSX number formats (`15%` versus `0.15`).

## ADR-0031 - Commission visibility: a seller sees only their own share, on their own proposals
- **Data:** 24/09/2026 - **Status:** aceita (decisão do dono).
- **Decisão 1:** a seller sees only their own share of the commission (the originator lines of the frozen calculation), and only on the proposals where they are the seller. They never see what the company receives from the bank, the tax, the company profit, the supervisor or manager shares, or the rates of the tables.
- **Decisão 2:** the calculation header (`proposal_commission_calcs`, with every percentage) is readable only with `financeiro.view`; before, the originator could read it through the API and derive the company's receipt. The originator reads their lines through `private.is_commission_originator` (the frozen login or the seller record) and the screen uses `proposal_commission_mine()`, which returns amounts as exact decimal text.
- **Decisão 3:** the ChatGPT-era column `expected_commission_amount` (proposals and simulations; readable by any member, empty, unused) was removed with its references (migration `commission_visibility_v1`).
- **Decisão 4:** table commission rates stay visible to supervisor and above only (`canViewCommission`).

## ADR-0032 - Broker portal: proposals wait for validation, the existing client stays hidden
- **Data:** 24/09/2026 - **Status:** aceita (F7, recomendações aprovadas pelo dono).
- **Decisão 1:** a broker or partner is a registered seller with a login and the 'corretor' role (scope: own). In the same app and address, a portal user sees a reduced, mobile-first menu: Início, Nova proposta, Extrato.
- **Decisão 2:** a proposal sent through the portal (`submit_broker_proposal`) waits in `proposal_submissions` until someone with `esteira.edit` who is not the sender validates or refuses it (`decide_broker_proposal`). Only a validated proposal gets its pipeline case and may have its commission calculated (trigger on `proposal_commission_calcs`). A refusal cancels the proposal and always carries a reason the broker sees.
- **Decisão 3:** when the CPF already belongs to the company, the proposal links to that client without changing it or showing it: what the broker typed stays in the proposal snapshot, `can_see_client_row` ignores non-validated portal proposals, and only the internal queue shows "cliente já existe, carteira de X" (client owned by someone other than the sender). The typed contacts reach the client record only on validation.
- **Decisão 4:** documents sent with the proposal live under `<org>/portal/<proposal>/` in the private bucket, readable only by whoever sees the proposal, uploadable only by the sender while it waits for validation.
- **Decisão 5:** portal access is an invitation for a registered seller that carries the 'corretor' role (`invite_seller_to_portal`, `organization_invitations.access_role_id`); on acceptance the membership gets that role and the seller is bound to the login.

## ADR-0033 - Full client profile, registrations and vaulted registration passwords
- **Data:** 25/09/2026 - **Status:** aceita (decisões do dono).
- **Decisão 1:** the client gains optional personal data (parents, RG with issuer, UF and issue date, gender, marital status, birthplace, WhatsApp) and birth date on screen. Only name, CPF and phone stay mandatory; the client page lists what is missing as "cadastro incompleto" without blocking.
- **Decisão 2:** a client has any number of registrations (matrículas): agreement, agency (órgão, free text: there are too many across Brazil to standardize), number (unique per agreement in the company), status, current margin (overwritten, with date and author) and portal login/password. Bank accounts (several, one primary) use the existing table.
- **Decisão 3:** writes go through RPCs that require `clientes.edit` and sight of the client (`private.editable_client`).
- **Decisão 4:** the registration password lives only in Supabase Vault (the table keeps a reference the API cannot read). It is shown only by `reveal_registration_password`, to who may edit that client, and every reveal is written to `sensitive_access_log`, readable by administrators only (MAPA §14: access to sensitive data is recorded).
- **Adendo (25/09/2026):** the client is registered and edited in the same form (five blocks; several accounts and registrations; CPF never changes). The client page is read-only with an "Editar cadastro" button. Name, phone and e-mail change through `update_client_identity` (clientes.edit and sight of the client); the previous phone or e-mail stays in the contact history.

## ADR-0034 - Seller groups are payout rules per commission type (part A of the payout bridge)
- **Data:** 25/09/2026 - **Status:** aceita (decisões do dono); parte A implementada, partes B e C a seguir.
- **Decisão 1:** one grouping of sellers only. A seller group (table `commission_groups`: Corretor, Parceiro, Balcão, Call Center, Afiliado...) is the payout rule of the sellers in it, one to one: a seller picks one group and follows its rule. The ChatGPT-era second grouping (`seller_groups`) and the group question "% of received or % of production" are removed; groups must exist before the commission tables are imported.
- **Decisão 2:** a rule version (`commission_group_rules` + `commission_group_rule_items`, immutable, written only by `save_seller_group`) says, for each commission type the company receives (à vista, diferido, bônus 1-3, plástico, seguro), which table column the group reads (its own column, the company column or another group's column) and how many % of that value is paid out; plus supervisor and sales manager, each with a basis (spread = company receipt minus payout, total production, or the payout) and a %. Every company sets its own rules: nothing (like the owner's 65%/80%) is fixed in code.
- **Decisão 3:** a group can be "own production": the company keeps 100%, there is no payout column and no payout; supervisor and manager still apply. A group other rules read from cannot become own production, and an own-production group cannot be read as a column.
- **Decisão 4:** percentages travel as decimal text from the form to the database (0-100, up to 6 decimals); never floating point.
- **Próximo:** part B gives every group its own block of columns in the commission tables and imports the 2tech layout (company + one block per group, % or R$ per value) and converts today's shares; part C makes the engine and the payout use the rule.

## ADR-0035 - Full seller registration (stage 1)
- **Data:** 25/09/2026 - **Status:** aceita (decisões do dono).
- **Decisão 1:** the seller file is the registration form (same pattern as the client): automatic code per company (sequential, never changes), identity (name, CPF/CNPJ checked, category, group, branch, trade name, birth/opening date, RG with issuer and date, parents), contact (mobile, WhatsApp, other phones, e-mail), home and business address, bank accounts for the commission and contacts of the seller's company. Required: name, CPF/CNPJ, mobile and e-mail; the rest shows "Cadastro incompleto". One CPF/CNPJ is one seller per company.
- **Decisão 2:** payment accounts are PIX (key typed and validated: CPF/CNPJ, mobile, e-mail, random) or TED (full account), one primary, with an optional payee (name + CPF/CNPJ) when the money goes to someone else. Bank data is read only by admin, manager and finance; removed accounts are kept with `removed_at`; every change is logged in `seller_bank_account_events`. The payout screen shows the primary account next to "Marcar pago".
- **Decisão 3:** one governed write, `save_seller` (admin/manager). The ChatGPT-era `seller_profiles` is reused (its one production row stays); the unused `upsert_seller_profile` and `can_view_seller_payment` are removed.
- **Próximo:** stage 2 (seller payment rules: deferred, bonus, closing block, IR %, minimum, TED cost) goes with part C of the payout bridge; stage 3 (certifications, attachments) later.

## ADR-0036 - Commission tables by seller group (part B of the payout bridge)
- **Data:** 25/09/2026 - **Status:** aceita (decisões do dono); parte C a seguir.
- **Decisão 1:** every line of a commission table holds what the company receives per commission type and, per seller group and type, what that group gets (`commercial_condition_group_values`): a % of the operation or a fixed R$. Empty = the type does not apply to the group. Own-production groups have no values. Values are written only on drafts (`replace_condition_group_values`, `save_condition_values`), exact numeric; published vigências are immutable.
- **Decisão 2:** today's shares are converted once: value = company value x share / 100 (e.g. 40% of 5% = 2). The old shares stay until part C moves the calculation.
- **Decisão 3:** import follows the 2tech layout (company block + one block per group; number = %, "R$ 25,00" = fixed). "Repasse N" columns are mapped to a group (or "Não usar") by the person importing; an unknown group column refuses the whole file.
- **Decisão 4:** the tables screen is a search (filters, 10/25/50/100 per page) with row actions (vigências, commission, name); a table page shows its vigências and its lines one party at a time. A published vigência is changed through "Nova vigência a partir desta" (`clone_table_version`), edited line by line and published.
- **Próximo:** part C: the engine and the payout read the group values through the group rule; the bank-report import parameters (gear) come with the F5 reconciliation.

## ADR-0037 - Commission engine by table and seller group, tax per table line (part C1)
- **Data:** 26/09/2026 - **Status:** aceita (decisões do dono); C2 (alteração manual do repasse), C3 (crédito na conta com o contrato pago e o físico) e C4 (limpeza) a seguir.
- **Decisão 1:** the contract commission follows the table line and the seller's group rule (`calculate_contract_commission`): company receipt per type (% of gross or net, or fixed R$), seller = rule % of the column it reads, supervisor/manager by their basis, all to the cent. Proven with the owner's two real Hope contracts (1.235,00 and 352,43). The seller never pays tax; a payout above the receipt is refused.
- **Decisão 2:** tax is a column of each table line ("Imposto (%)", a fixed average of the Simples Nacional rate chosen by the owner); 0 = the company pays no tax on the line. It changes by exporting the table, editing and importing it back (a new vigência), or by hand on a draft. Whether a bank "pays tax" is read from its published tables (paid, exempt or mixed), never typed. The IR a bank withholds at source (Daycoval 0,5%) is typed in the bank registration.
- **Decisão 3:** margin = received − tax − IR withheld − seller − supervisor − manager, and may be negative. Each calculation keeps the rate, IR, group and rule it used; tables are versioned, so a later change never alters an earlier contract.
- **Decisão 4:** a % without its base (gross or net) is never guessed: the import reads a "Base de Cálculo" column or asks for one on screen, the line form requires it, and the engine refuses the line.
- **Decisão 5:** a bank receipt no longer credits the seller for contracts of the new engine; the credit comes with the paid contract and its physical file (C3). The "Contratos" screen searches contracts with company receipt, seller payout and margin (finance only). The contract file as an editable form moves to C2 with "Alterar vendedor".
- **Legado:** `calculate_proposal_commission`, `commission_rule_versions` and the tax/exemption screen in Configurações > Comissão stay unused until C4 (owner: remove only if still without use).

## ADR-0038 - Tables export by bank or all; import rows carry their origin; "Nova pesquisa"
- **Data:** 26/09/2026 - **Status:** aceita (decisões do dono).
- **Decisão 1:** "Exportar planilha" lives on the tables search and exports the current vigência of every table the filters show (one bank, or all), in the import layout. Vigência is left empty (imported back, the new vigência starts when published, never retroactive). Tables without a published vigência or with amount ranges (the import has no ranges yet) are listed on a "Fora da exportação" sheet. The per-table export is removed.
- **Decisão 2:** the file carries "Promotora parceira" (empty = own production), and `import_smart_commercial_rows` reads the origin per row (`production_origin`, `provider_id`, active partner of the company only); rows without it keep the origin chosen on screen. Big files are sent in blocks of 500 rows; a failed later block leaves only drafts, which importing again reuses.
- **Decisão 3:** the table page's back link is "Nova pesquisa", returning to the search with the filters marked (kept only in the browser tab).
- **Dados (26/09/2026):** by the owner's request, the 13 Hope own-production tables got a new vigência with 6% tax on every line and group values = company value × 0,94 × owner's percentage, truncated to 2 decimals (219 values; one-off data update through the governed functions, as the owner). Daycoval (only through partners) and Valor Financiamento (no tables) unchanged. The percentages are the owner's personal choice, not a system rule.

## ADR-0039 - Contract edits, seller payout change, notes and history (part C2)
- **Data:** 26/09/2026 - **Status:** aceita (decisões do dono); C3 (crédito na conta com o contrato pago e o físico) e C4 (limpeza) a seguir.
- **Decisão 1:** the contract file is its form (locked, "Editar contrato"): table/vigência, seller, gross, net, installment and term can change after the draft through `update_contract`; paid contracts only by the owner or a manager, with a reason. Every edit is recorded before -> after (`contract_events`) and the commission is recalculated at once; an edit the calculation cannot follow is refused as a whole. The ChatGPT-era guards that froze every field after the draft accept these fields only through that function.
- **Decisão 2:** the owner or a manager may change what the SELLER gets (not supervisor/manager), per commission type, as % of the type's base or fixed R$, with a reason (`set_payout_override`, rows never changed; a row without value brings the rule back). What is payable never exceeds what the company receives for the type, also after an edit. Finance sees rule, payable, margin and the gain; the seller sees only what they receive.
- **Decisão 3:** notes with author and date, never deleted, and one history (edits, notes, payout changes, stage moves). Payout changes are finance-only.
- **Decisão 4:** nothing changes once the seller received the commission of the contract (a commission entry of theirs in a paid or settled statement/payout): no edit, no payout change, no recalculation, refused by the database. A contract "pago ao cliente" can still be recalculated. Until C3 posts the credit, no contract is locked.
- **Achado:** a guard written as `current_setting(...) = 'on'` is NULL when the setting was never set; negated inside an OR it silently opened the guard. Every new flag check is wrapped in `coalesce(..., false)` and a contract test proves direct writes stay refused.

## ADR-0040 - Contracts are born calculated
- **Data:** 26/09/2026 - **Status:** aceita (decisão do dono).
- **Decisão:** a contract created on a table with its commission registered gets its commission at once, whoever creates it (the calculation is a system action: `private.contract_commission_core`, run by a deferred trigger at commit). Portal proposals are calculated when the company approves them. When the calculation cannot run, the contract is still created and the reason is recorded in its history (`calc_failed`); the screen shows it with "Tentar de novo". `calculate_contract_commission` keeps the caller checks for manual recalculation.
- **Dados (26/09/2026):** by the owner's request, the two real Hope contracts of the 2tech report were registered in production through the governed functions (current vigência with 6% tax; seller payouts changed to 4% and 8%; real dates recorded as notes).

## ADR-0041 - Seller credit, physical file and payment dates (part C3)
- **Data:** 26/09/2026 - **Status:** aceita (decisões do dono); C4 (limpeza do legado) a seguir.
- **Decisão 1:** "Pago ao cliente em" is required when a contract moves to paid (not in the future) and can be corrected in the contract file.
- **Decisão 2:** every table says whether its contracts are digital or physical (default digital); a contract takes it from its table and can change it. A physical contract has three milestones (received by the company, sent to the bank, received by the bank) with date, time and who, in order.
- **Decisão 3 (corrigida pelo dono 26/09):** the seller's commission is released only when all hold: the contract is paid to the client; when physical, the company received the file; and the bank where the proposal was keyed paid the company its commission, finance confirmed the receipt and it matches (a divergent receipt waits until finance accepts it in the reconciliation). The à vista receipt counts; a contract with no à vista counts its first receipt. Once released, the seller is credited automatically: what is payable (the rule or the owner's change) for every type but deferred; supervisor and manager by the group rule. Any later change before the seller is paid becomes an adjustment with the difference (`sync_contract_credit`, at commit); nothing is deleted. Deferred is credited installment by installment on the bank's reconciled receipt, only to sellers with "Recebe diferido" and only after the release (installments reconciled earlier are credited at the release).
- **Decisão 2b (dono, 27/09):** a contract is physical only when that is registered, never inferred (all Hope contracts are digital). The table import reads the spreadsheet's "Tipo de formalização" column (Físico = physical; Digital or empty = digital; mixed lines of one table or any other value are refused) and the export writes it. Once the seller was paid, a contract's formalization can still be corrected; everything else stays locked, and changing only the formalization or the paid date does not recalculate. Migration `20260927041919_import_formalization_v1`.
- **Decisão 4:** each seller has a payment frequency (daily, weekly, biweekly, monthly); closing a period closes one frequency. A payment already made outside Corban is registered by the owner (date, reference) as a paid statement, even before the bank pays, which locks the contract; when the bank pays later the seller is not credited again. The seller's payout status (waiting for the client or the file, credited, paid on) shows on the contract and in Contratos.


## ADR-0042 - Removal of the ChatGPT-era commission leftovers (part C4)
- **Data:** 27/09/2026 - **Status:** aceita (dono aprovou a lista inteira).
- **Decisão:** the old company rule (Configurações > Comissão, `commission_rule_versions`, tax exemption of banks and partners), the old calculation (`calculate_proposal_commission`, `distribute_commission_amount`), the old shares and commission rows (`commercial_condition_shares`, `commercial_condition_commissions`), group component limits and payout policies go, with their functions, guards, the old import and the dead app code. Checked in production first: 0 rows in the old rule, no exempt bank or partner, no calculation of the old engine, every share already converted and every commission row already with components, no line pointing to a policy.
- **Backup:** the tables with data are copied to schema `backup_c4` (no API access) in the same migration; they are removed after 30 days only with the owner's approval.
- **Consequência:** commission is only the table and group engine (ADR-0037/0040/0041). Contract tests that built their scenario with the old rule were rewritten on the new engine without dropping security checks; the old engine's own contract was removed and its two security checks moved to the new engine's contract. Out of scope, for a later round: the global catalog (`banks`, `agreements`, `providers`, `products`, `modalities`) and the Simulações screen.

## ADR-0043 - Removal of the global reference catalog and the old catalog screen (part C5)
- **Data:** 27/09/2026 - **Status:** aceita (dono aprovou remover; Simulações fica).
- **Decisão:** the global catalog (`banks`, `agreements`, `providers`, `products`, `modalities`), the five global columns of `organization_product_routes`, the old `/app/catalogo` screen, the catalog part of the platform page and `/api/admin/reference-catalog` go. Every company registers its own banks, agreements and partners. Checked in production: no route pointed to the global catalog; only `banks` had rows (34), copied to schema `backup_c5`.
- **Mantido:** document types, checklists and the digitization queue, because the operational team types contracts for brokers who have trouble doing it (owner, 27/09/2026); they will be redone in the new look later. "Criar etapas padrão" moved to Configurações > Etapas. Simulações stays, to be redone later.

## ADR-0044 - Legacy base onboarding, consultation only (F5.5)
- **Data:** 27/09/2026 - **Status:** aceita (fase aprovada pelo dono; mapa seção 16a).
- **Decisão:** clients and contracts of the previous system come in by file (XLSX/XLS/CSV), with the columns mapped by the person importing and a preview in which every row keeps its issue (invalid CPF, new client without name, invalid value or date, contract on or after the company's cutoff date, contract already in the pipeline, repeated contract). Confirmation links an existing client by CPF without changing it, or creates it as `legacy:<system>`, owned by the legacy seller when that seller has a login in Corban, otherwise by whoever imports. Contracts go to `legacy_contracts`, their own table: they show on the client file and never feed dashboards, goals, rankings, commission, reconciliation, payout or finance ("Clientes ativos" excludes legacy-only clients). A whole batch can be undone (contracts removed; created clients soft-removed only if nothing else happened to them). The same file cannot be imported twice. Opportunities from the legacy base stay off (setting exists, off by default).
- **Acesso:** import by admin/manager; cutoff date and undo by admin; legacy contracts visible to whoever sees the client.

## ADR-0045 - Company finance (F6.5)
- **Data:** 27/09/2026 - **Status:** aceita (fase aprovada pelo dono; mapa seção 9).
- **Decisões do dono:** plano de contas padrão de correspondente, editável; centro de custo = filial; comissão recebida do banco e repasse pago entram sozinhos no financeiro, com chave para lançar à mão, um a um; contas bancárias cadastradas depois pelo dono; extrato OFX de C6 Bank, Banco do Brasil, Inter e PagSeguro.
- **Decisão técnica:** payables/receivables in `fin_entries` (numeric(15,2); installments split in cents with the rest on the last one; never deleted: cancelled with a reason; every change an event in `fin_entry_events`; writes only through functions; reading needs `financeiro.view`). A confirmed bank receipt posts a settled income (a chargeback, an out entry in "Estornos"); a paid payout posts a settled cost ("Repasse"); both on the date the money moved, without bank account until the statement reconciliation gives it; once per receipt or payout. OFX is read in the browser (1.x SGML and 2.x XML); each transaction once per account (FITID); a line is matched to an entry of the same direction and amount (settling an open one), turned into an entry (bank fee) or ignored. Cash flow: realized by settlement date, forecast by due date. DRE by competence: receita bruta, deduções, custos, despesas, resultado financeiro; transfers stay out.

## ADR-0046 - Sales CRM: campaigns from spreadsheets (V2)
- **Data:** 27/09/2026 - **Status:** aceita (fase aprovada pelo dono).
- **Decisões do dono:** o CRM é para a equipe vender internamente (não é sobra a remover); trabalha campanhas montadas por planilha, com gente nova e clientes que já existem; etapas Novo, Em contato, Negociando, Proposta, Ganho, Perdido; os três modos de distribuição (fila, supervisor distribui, rodízio automático), escolhidos por campanha.
- **Decisão técnica:** built on the existing `leads` / `lead_events` (no second lead table). New `sales_campaigns` (+ members, + import log). A spreadsheet is read in the browser and sent in blocks of 1,000 rows to `import_campaign_leads`: a known client is linked by CPF (else phone) and never changed; a new person stays a lead with the CPF (an invalid CPF is dropped, never guessed; lost leading zeros restored) and becomes a client only when a seller clicks Simular (`start_lead_sale`, same identity rule as manual registration), so prospect lists do not fill the client base; the same CPF, client or phone twice in a campaign is skipped. "Proposta" and "Ganho" are never set by hand: a trigger on `proposals_v2` moves the client's open leads to proposal, paid to won, rejected/cancelled back to negotiating. The unassigned queue is no longer browsable (`leads_scope` = data scope only): a seller takes the next lead (`take_next_lead`, skip locked) and sees only how many wait, so nobody sees personal data of leads that are not theirs. Campaigns, import and distribution need `leads.approve`; working a lead needs `leads.edit` and reaching its owner. Spreadsheet extra columns (margin, bank...) are kept as text on the lead. Migration `20260928010142_sales_crm_v1`, contract `tests/security/sales-crm-contract.sql`. Confirmed by the owner after the first real campaign (27/09/2026): a new person stays a lead until Simular.

## ADR-0047 - Team and portal access created with a password
- **Data:** 29/09/2026 - **Status:** aceita (decisão do dono).
- **Decisão do dono:** o admin (e o gerente, nos papéis que ele pode dar) cria o acesso de cada pessoa com e-mail e senha, na tela Equipe; o acesso do corretor ao portal também, na ficha do vendedor. Nada depende de e-mail chegar nem de o funcionário terminar cadastro. Opção "pedir nova senha no primeiro acesso", ligada por padrão. O admin pode redefinir a senha de quem é da empresa.
- **Motivo:** o convite por e-mail falhou em produção (link recusado pela página; depois o limite de envio do e-mail padrão do Supabase travou o reenvio), e o dono teve o mesmo problema em outro projeto.
- **Decisão técnica:** the manager's own session first passes governed functions (`prepare_member_access`, `check_login_email`, `authorize_member_password`), which apply the invitation rules and refuse any e-mail whose login reaches another company or the platform (`private.login_only_in`), the caller, or someone already in the company. Only then the server uses the service role to create or complete the login (confirmed, password set) and runs the existing `accept_organization_invitations`, so the membership still comes from an invitation and every step is in the team history (`invite_created` with `with_password`, `invite_accepted`, new `member_password_set`). The first-entry requirement is `app_metadata.must_change_password`: `requireAppContext` sends the person to `/auth/definir-senha` until they choose a password, then the server clears it for that same identity. Passwords are typed in the app and handed to Supabase Auth only; never stored, logged or passed through chat. "Esqueci minha senha" stays as a fallback. Migration `member_access_with_password_v1`, contract `tests/security/member-access-password-contract.sql`.

## ADR-0048 - Pay an account in one action, without second approval
- **Data:** 29/09/2026 - **Status:** aceita (decisão do dono, opção A).
- **Decisão do dono:** pagar o corretor/vendedor direto na conta dele, num passo: data, comprovante, Pagar. Sem fechar período à mão e sem aprovação de outra pessoa. O dono levou 30 minutos sem conseguir pagar uma comissão pelo fluxo de três etapas (fechar período, aprovar por outra pessoa, marcar pago), e muitas vezes não há segunda pessoa.
- **Decisão técnica:** `pay_account_now` (needs `repasse.approve`; nobody pays their own account) computes the amount with the same rule as before: for the closing model, the per-account statement of `close_payout_period` up to today (carry, debt limit, next carry), now in `private.close_payout_account` and used by both, so there is a single money rule; for the withdrawal model, the available balance. An open payout of the account is paid instead of creating another. It records `approved_by = paid_by` with the note "Pago direto, sem segunda aprovação" and pays through `mark_payout_paid` (statement entry, company finance, seller credit unchanged). Nothing to pay is refused. The old flow (close period, approve, mark paid) still works. Manual entries (vale, bônus, desconto) keep the second approval and are folded under "Outros lançamentos" so they are not mistaken for a payment. Migration `pay_account_now_v1`, contract `tests/security/pay-account-now-contract.sql`.

## ADR-0049 - Bank, contract type and table; IR per origin
- **Data:** 30/09/2026 - **Status:** aceita (decisões do dono, 29/09/2026).
- **Decisões do dono:** a proposta escolhe primeiro o Banco, depois o Tipo de contrato, depois a Tabela, cada lista filtrando a seguinte. O mesmo banco vendido por promotoras diferentes aparece como "Promotora - Banco" (ex.: "Bevicred - Daycoval"), sem cadastrar banco duplicado. Percentuais não são regra do sistema: há o campo e o dono decide (IR retido e imposto). Via promotora a comissão chega livre; por isso o campo de IR dela começa vazio (0%).
- **Motivo:** o contrato 13952 (PROSESP Temporário, 8 meses) não calculava: a tabela tem Novo 6–8 e Refinanciamento 6–10 meses e o contrato não guardava o tipo; a lista "Banco e tabela" juntava ~100 opções e não mostrava a promotora.
- **Decisão técnica:** `proposals_v2.contract_type_id`, set by the proposal forms, the broker portal and the simulation (which already asked for it), editable in the contract (history before/after; only through the governed edit); `create_direct_proposal` and `submit_broker_proposal` gain a typed overload, the former signatures still work. The commission engine takes the line of the contract's type; a recalculation keeps the line used before while it still fits; editing an uncalculated contract now tries to calculate it. `proposal_catalog` (no rates, so brokers can use it) lists the vigência in force now of each active table with bank, promoter and contract types, filtered by the company's enabled types. IR withheld per origin: `organization_product_routes.ir_withheld_pct`, set per "Promotora - Banco" in Cadastros > Bancos; empty = the bank's IR for own production, 0 through a promoter. Migration `contract_type_and_origin_ir_v1`, contract `tests/security/contract-type-origin-ir-contract.sql`.

## ADR-0050 - Bevicred webservice: phase 1, connection test only
- **Data:** 07/10/2026 - **Status:** aceita (decisão do dono). Substitui o "Bevicred DEFERRED" das decisões de integração apenas para o teste de conexão.
- **Decisão do dono:** usar a API KEY da Bevicred que a Smart já tem; primeiro só testar se a Bevicred aceita o servidor, depois decidir o que ler.
- **Decisão técnica:** the partner code and the API key are Vercel Production secrets (`BEVICRED_PARTNER_CODE`, `BEVICRED_API_KEY`) typed by the owner; never in chat, code, logs or the browser. `/app/configuracao/bevicred` (admin of Smart Promotora only, since the secrets are Smart's) asks for a token (POST, Basic auth, `modulo=AGENTE`) from the server and shows only "connected" or the cleaned Bevicred message; the token is discarded. Nothing is read or written. The manual says the token is bound to the source IP; Vercel functions have no fixed IP, so this test is what decides whether phase 2 (RELATORIOINCENTIVOSPAGOS, WORKBANK) is viable as is. Before other companies use Bevicred, credentials must move to per-company storage.

## ADR-0051 - Amount ranges of table lines follow the line's base; the import reads them
- **Data:** 07/10/2026 - **Status:** aceita (decisão do dono, opção A).
- **Decisão do dono:** a faixa de valor das tabelas segue o banco: no FGTS a faixa (ex.: R$ 40 a R$ 150) é sobre o valor liberado ao cliente. A importação de tabelas lê "Valor Inicial" e "Valor Final", porque em alguns bancos a comissão muda conforme o valor.
- **Decisão técnica:** `private.condition_amount_fits` decides whether a contract fits a line's range: a net line (any component with base Líquido) compares the released amount, a gross line the contract's amount; a line without range takes any amount. `contract_commission_core` uses it in its three line lookups. `import_smart_commercial_rows` reads `amount_min`/`amount_max` (both or neither, 0 to 999.999.999,99) and finds the existing line by term AND amount range, so the bands of one table no longer overwrite each other; a line may come without rate or coefficient (bank commission exports have none; its simulation stays "manual_pending"). The template, the preview and the export carry "Valor Inicial" / "Valor Final"; tables with ranges are no longer left out of the export. Before applying, the 13 active calculations on lines with a range (PROSESP) were checked: all keep their line. Migration `20261007194442_table_amount_ranges_v1` (applied in production 07/10/2026, md5 checked), contract `tests/security/table-amount-ranges-contract.sql`.

## ADR-0052 - Tenant isolation review before the first client company
- **Data:** 07/10/2026 - **Status:** aceita (pedido do dono: revisão de segurança antes de liberar a empresa do cliente piloto).
- **Achados:** all 92 public tables have RLS; restrictive "scope" policies narrow the member policies; no privileged function is callable without login; storage is private, by company folder. The sweep `tests/security/tenant-isolation-sweep.sql` (a second company's administrator reads every table and calls every public function with the first company's ids) found one class of fault: `private.caller_role_in(org)` is NULL for a non-member and five functions refused with `caller_role_in(org) not in (...)`, which is NULL, so the refusal was skipped. Confirmed exploitable: another company's administrator could change company A's lead distribution, a member's "receives leads" and a pipeline stage (set_seller_goal and save_payout_settings were stopped by other checks).
- **Decisão técnica:** the comparison becomes `coalesce(private.caller_role_in(org), '') not in (...)` in the five functions (`20261008024337_caller_role_null_check_v1`, applied in production 07/10/2026, md5 checked; contract `caller-role-null-contract.sql`). The helper itself is unchanged because other functions test `v_actor is null`. The scoped client also filters `contract_types` to the shared rows plus the active company's own (a user in two companies saw both companies' custom types). The sweep stays in the repository and is run before every new company; its generic arguments do not reach every branch, so specific contracts remain the proof.

## ADR-0053 - Simulator compares the agreement's tables by factor
- **Data:** 08/10/2026 - **Status:** aceita (pedido do dono: "começa pelo simulador e fatores"; regra do dono: parcela = valor × fator, valor = parcela ÷ fator, saldo devedor em refin e portabilidade).
- **Decisão técnica:** `public.simulation_offers` takes agreement, contract type, term, mode (amount or installment) and value, and returns one offer per published table in force on an active route of that agreement whose line covers the term and whose amount band fits. The factor comes from `resolve_commercial_factor` (daily: only the batch of that date; fixed: the last one published), else the line's coefficient; a table with neither is not offered. Money is exact numeric: by amount the installment is rounded to the cent; by installment the amount is cut down to the cent so the installment never exceeds what the client can pay. Change = amount - outstanding balance. `save_simulation_offer` (security definer, because simulations are written only through governed functions) recalculates on the server and refuses an offer that no longer exists or a balance above the amount. Deactivating a factor profile removes it from the simulator without deleting history.
- **Fora desta fase:** the CRM side panel (simulate and edit the client without leaving Vendas, proposals kept in the lead, "send to the typing queue" only when concretized) and data-provider lookups by CPF (only with the provider's API documentation, per-company credentials and a log of every query).

## ADR-0054 - Bank factors keyed by the bank's table code, shared by every promoter
- **Data:** 08/10/2026 - **Status:** aceita (regra do dono: "o banco é único, o que muda são as promotoras que usam o mesmo sistema"; banco não trabalha sábado e domingo).
- **Decisão técnica:** `product_tables.bank_table_code` holds the bank's code of the table (Daycoval: 745031...), filled for Daycoval tables from `day-bev-NNNNNN` or a name starting with the number. A factor profile may be scoped to `bank_table_code` instead of one `product_table_id` (never both); `resolve_commercial_factor` treats it as specific as one table, so every route (promoter) of that bank and agreement whose table carries the code gets the same factor. `import_factor_price` (security invoker, manager or admin) takes the parsed Fator Price sheets, creates one daily profile per code when missing and publishes one batch per date; identical data is skipped, a changed factor for a date is a new revision. Codes with no table are reported, not created. No factor exists on weekends and bank holidays, so the simulator offers nothing on those days. A TC other than zero is refused at import because the simulator does not add it yet.

## ADR-0055 - "Associar proposta": the seller is known before the contract arrives
- **Data:** 08/10/2026 - **Status:** aceita (pedido do dono; decisão do dono: a associação vale sobre o vendedor da planilha).
- **Decisão técnica:** `proposal_seller_links` (bank, ADE and/or CPF, client name, seller; waiting/used/cancelled; read only by who can edit contracts, because of the CPF; written only through `link_proposal_seller` / `cancel_proposal_seller_link`). An AFTER INSERT trigger on `proposals_v2` (`private.apply_seller_link_on_insert`) matches a waiting link of the contract's bank by normalized ADE, else by the client's CPF (only links created before the contract), sets the seller through the governed contract-edit path with a history event, and marks the link used; the deferred commission calculation then runs with that seller. Creating a link by ADE applies it at once to an existing contract through `update_contract` (history, recalculation; refused when the seller was already paid, and the link stays waiting). CPF never matches an existing contract, so a client's older contracts are not touched. Links are never deleted.

## ADR-0056 - Contracts API: the key acts as its administrator, the contract is found by the sender's id
- **Data:** 12/10/2026 - **Status:** aceita (aprovada pelo dono 12/10/2026; `20261013045254_api_contracts_v1` aplicada em produção, md5 conferido). Pedido do dono: integração NASP → Corban, mão única, a cada mudança de etapa, sem comissão; respostas às perguntas da oferta do NASP (`docs/integracoes/corban-saas-oferta-nasp.md` no repositório do NASP).
- **Decisão técnica:** `POST /api/v1/contracts` → `public.api_ingest_contract(key, payload text)` (service role only). Key scope `contracts.write`; modules api, propostas and esteira; per-minute limit and `api_request_log` as for leads (no payload logged). The API has no signed-in user, so the function sets the JWT claims, for that transaction only, to the administrator who created the key and runs the same RPCs as the screens (`upsert_client`, `create_direct_proposal`, `set_contract_ade`, `update_contract`, `move_case_to_stage`, `add_contract_note`, client profile RPCs): permissions, governed flags, history and commission triggers stay single-sourced. A key whose creator is no longer an active administrator is refused (`api_key_owner_inactive`). Only lower-case error codes leave the database; anything else becomes `internal_error`.
- **Identity and order:** `api_contract_links` (company, bank, external_id) → contract, with the last sequence applied; a call with sequence ≤ last changes nothing (`stale` when lower). The ADE arrives later through `set_contract_ade`; a first call whose bank + ADE already exists links that contract.
- **Mapping (NASP):** digitado, em_validacao, em_averbacao → submitted; pendente → pending_external (observação = motivo); averbado, aguardando_assinatura, aguardando_pagamento → approved; credito_liberado → paid (pago_ao_cliente_em obrigatório); recusado → rejected; cancelado → cancelled. Paid, rejected and cancelled are final for the API: a later stage is ignored with warning `stage_locked`; cancel after paid leaves a note for a person to handle (financial history is never undone by an integration). Earlier stages on open contracts are accepted, because the sequence already orders the calls. Contract type: novo, refinanciamento, compra_divida (→ compra_de_divida), portabilidade. `valor_liberado` (gross) is Corban's released amount; `valor_liquido_cliente` is checked, not stored. Money as a JSON number or dot-decimal string, max 2 decimals, read as numeric from text (never float).
- **Amounts (13/10/2026, owner rule: novo and refinanciamento on the net amount, compra de dívida on the gross):** `valor_liberado` (gross) is stored as `requested_amount` (contract amount) and `valor_liquido_cliente` (net to the client, the gross when not sent) as `released_amount`; net above gross is refused. Lines on BRUTO use the first, on LÍQUIDO the second, as for every other contract. This replaces the first version, which stored only the gross as released.
- **Table and seller:** an admin alias (`api_contract_table_aliases`: sender table + contract type → Corban table) wins; otherwise the bank's table whose name equals or ends with " - <sender table>" and has the contract type (none: `table_not_found`; more than one: `table_ambiguous`); term outside the table's lines: `term_out_of_table`. Seller = `vendedor.agente` by exact name (case and accents ignored) among active sellers; not found or repeated: no seller and a warning (the commission waits, as in the spreadsheet import). Client fields fill only empty ones; a bad field is a warning, never a refusal.

## ADR-0057 - Undoing a seller payment registered but not made
- **Data:** 13/10/2026 - **Status:** aceita (pedido do dono: "cria o botão e usa nestes 5").
- **Decisão técnica:** `public.reverse_payout(payout, reason)`, administrators only. A paid payout becomes `reversed` (new status; `reversed_by`, `reversed_at`, `reversal_reason`; the guard opens only paid → reversed, under its own flag, changing nothing else). The entries the closing took are released (`statement_id = null`) so the next closing takes them again with the same carry, because the previous closing is now the last paid one. The payout debit entry stays; an approved `adjustment` credit of the same amount, linked to the reversed payout (`payout_id` and `statement_id`), offsets it in the balance and is never counted by a later closing. The bank outflow (`fin_entries`, source payout) is cancelled with a `cancelled` event carrying the reason. Refused when a later payout of the account exists (chain of carries) or when the outflow was matched to a bank statement line (the money left). Contracts read "paid to seller" from the payout of each commission entry, so they go back to unpaid. Financial history stays immutable: only compensations and status.

## ADR-0058 - Payment batches
- **Data:** 13/10/2026 - **Status:** aceita (pedido do dono: lotes como no NASP, para não ter de lembrar quem foi pago e desfazer um por um).
- **Decisão técnica:** `payout_batches` (date, proof, origin batch/single/backfill, who, reversal). `payouts.batch_id` is set by a BEFORE trigger (`payouts_05_batch`, after the guard) when a payout becomes paid: the batch named by `corban.payout_batch` (set only by `pay_account_in_batch`, which the "Confirmar pagos" screen calls with one id per confirmation; the batch must be the caller's, of the same company, not undone, less than a day old), else a new single batch. The guard lets `batch_id` change only from empty, under the batch-link flag used once by the migration that grouped past payments (by who paid, date, proof and minute); nobody moves a payment to another batch. `reverse_payout_batch` undoes every payment still paid in the batch through `reverse_payout` (ADR-0057), all or none, and marks the batch. `payout_batch_list` / `payout_batch_detail` (repasse.view) return money as text.

## ADR-0059 - Commission received typed per contract
- **Data:** 14/10/2026 - **Status:** aceita (dono: a Gratificação que a empresa recebe é quase sempre manual, em % ou R$; a base do % é escolhida em cada contrato; o que o vendedor recebe fica programado na tabela).
- **Decisão técnica:** `proposal_manual_components` is an append-only history (guard trigger; inserts only through `set_contract_manual_commission`, admin or manager) of value kind (percentage or fixed_brl), base (BRUTO/LÍQUIDO for %), value and reason per contract and component; the latest row is in force and a row with value 0 removes it. `private.contract_commission_core` iterates the catalog joined to the table line's components and the manual entry in force: the manual value replaces the line's received value or adds a component the line lacks; the seller's share still reads the table's group values, with the line's base for that component (else the typed base, else net). Every entry writes a `manual_commission` contract event and recalculates at once, refusing the whole change when the payout would exceed what is received (as `update_contract`). Verified before going live: the 22 calculated contracts recalculated with the new engine gave identical lines.

## ADR-0060 - A confirmed commission report marks the contract paid to the client
- **Data:** 14/10/2026 - **Status:** aceita (dono: se o banco pagou a comissão, o cliente já recebeu; contrato sem vendedor ou sem comissão calculada não muda e vai para conferência).
- **Decisão técnica:** `confirm_receipt_report`, after posting the receipts of a non-chargeback report, calls `private.mark_paid_by_commission_report` for each contract of its ok/divergent lines. A contract that is not paid, cancelled or rejected, has a seller and an active calculation moves to the organization's first active "paid" stage (operational event with the note and the report id), gets `status = 'paid'`, `paid_to_client_on` = the earliest bank payment date of its lines (never in the future, else today) and a `proposal_status_evidence` row with the new source `commission_report`. The seller credit then follows the existing deferred sync (paid + physical when required + reconciled receipt). The report page lists the report's contracts that did not move, with the reason. A one-off data migration applied the same rule to the contracts already received before this change (2 on 14/10).

## ADR-0061 - A payment from the balance shows the contracts it covered, oldest first
- **Data:** 17/10/2026 - **Status:** aceita (dono, opção 1: o valor pago cobre primeiro os contratos mais antigos do saldo; mostra quanto de cada contrato foi pago e "pago em parte"; a soma sempre bate com o valor pago).
- **Decisão técnica:** `private.withdrawal_allocation(account)` derives, read only, which ledger items each paid withdrawal covered: entries without closing (`statement_id is null`) and not tied to a payment (`payout_id is null`, so undone payments and their offsets are out), in time order (`greatest(created_at, effective_on)`); withdrawals at `requested_at`, when their amount was fixed. A credit first pays any debt; a negative entry lowers its own contract still waiting, then the oldest items, the rest becomes debt; a withdrawal takes from the oldest items, anything left is `unmatched`. Nothing is stored: the history stays the ledger. `payout_batch_detail` uses it for `kind = 'withdrawal'` lines; closings keep their own contracts.
- **Consequência:** backdated entries can change the split shown for older payments (the amounts paid never change). Revisit if a stored allocation is needed.

## ADR-0062 - CRM follow-up: tasks, company stages, idle leads and the "Não perturbe" list
- **Data:** 20/10/2026 - **Status:** aceita (dono: fase 1 do CRM; "Não perturbe" avisa, não bloqueia; LGPD/consentimento fora do fluxo de venda).
- **Decisão técnica:** `lead_tasks` (kind, due_at, assigned_to, status open/done/cancelled, outcome) written only by RPCs (`create_lead_task`, `finish_lead_task`, `log_lead_activity`); `leads.next_contact_at` is derived (earliest open task); won/lost cancels open tasks (trigger); a lead passed to another owner takes its open tasks. Company stages (`sales_lead_stages`) sit on the base steps new/contacted/negotiating; `leads.stage_id` is cleared by trigger whenever the lead leaves that step, so the proposal-driven steps keep working untouched. `idle_leads`/`release_leads` for supervisors. `do_not_disturb_phones` per company (normalized 55+DDD+number, soft removal), checked by the board, the lead and the queue (`caller_queue_leads` skips both phones); only phones leave the browser on import.
- **Consequência:** a Lemit (or bank) lookup feeds the same table with source `lemit`. The old `set_lead_next_contact` now creates a call task.

## ADR-0063 - The Gratificação is received apart from the commission
- **Data:** 03/11/2026 - **Status:** aceita (dono: "a Gratificação é paga separadamente, e alimentação é manual"; "sim, pode construir", com a parte do vendedor na Gratificação liberada só quando a Gratificação for recebida).
- **Decisão técnica:** receipts get the component `gratification` (report kind, line and ledger). `match_receipt_line`: an à vista line expects the non-deferred received lines without `gratification`; a Gratificação line expects the Gratificação in force (typed or table) and is duplicate after one receipt. `register_manual_receipt` accepts the kind. `sync_contract_credit` leaves the Gratificação out of the contract credit of seller, supervisor and manager; `post_receipt` credits those shares (source receipt, component gratification) once the Gratificação receipt is matched or accepted and the contract credit is released, independent of the seller's commission payment. `contract_bank_receipt` ignores a Gratificação receipt unless the contract receives nothing else. `private.gratification_credit_legacy` lists the contracts whose contract credit already included the Gratificação (filled by the migration); they keep the old rule, so no credit is undone or doubled. Draft à vista reports were matched again; confirmed receipts are immutable.
- **Consequência:** a Gratificação typed after the seller was paid is still refused by `set_contract_manual_commission` (unchanged); revisit if the bank's Gratificação value is only known after paying the seller.
- **Complemento (03/11/2026, dono):** a contract is not concluded while its Gratificação is not received: `private.contract_gratification_pending` (Gratificação in force, not legacy, no reconciled Gratificação receipt) is returned by `contract_payout_totals` and `contract_credit` as `gratification_pending`; screens show "aguardando Gratificação". Display only.
- **Complemento (03/11/2026, dono: "faça o sistema aceitar sozinho"):** `private.accept_corrected_receipts(proposal)`, run by a deferred trigger after each new calculation (before the credit sync), writes an `accepted` resolution (fixed note, user who corrected) for each divergent receipt without resolution whose amount now equals `private.receipt_expected_now` (à vista without Gratificação, Gratificação, or the installment). The receipt row is never changed. Run once at migration for receipts already divergent.

## ADR-0064 - Banco Valor contracts come from its PDF report; the owner picks the table on each line
- **Data:** 03/11/2026 - **Status:** aceita (decisão do dono).
- **Decisão do dono:** o Valor só manda o relatório de comissão em PDF; os contratos são cadastrados por ele, escolhendo a tabela em cada linha (não pela tabela do último contrato do cliente).
- **Decisão técnica:** `lib/imports/valor-pdf` reads the report with the receipt import geometry (text layer only, no OCR). The report names no table, and "Empréstimo 2.1 - Comissionados" and "Temporários/CLT" pay the same rates from 6 to 24 months, so nothing is inferred: the product line ("CONSIG. EMPRESTIMO RIO BRANCO I") gives the agreement and the kind of table, each line lists the tables of that agreement and kind that accept its type and term, and the line waits ("Escolher tabela") until the owner picks one (a single option comes picked). Unknown products, a missing product line or two products refuse the file. Lines are paid on the "Creditado" date, the gross amount is the requested amount, "-" is no net amount; "Codigo" is the ADE, so the same report again does not duplicate. Commission columns are ignored: the receipt import keeps reading the same PDF. No database change.

## ADR-0065 - Bevicred credentials are kept per company in Vault, typed on screen by the company's administrator
- **Data:** 03/11/2026 - **Status:** aceita (decisão do dono). Substitui a decisão técnica do ADR-0050 (segredo da Smart na Vercel).
- **Decisão do dono:** a tela de chaves serve para qualquer empresa cadastrar as próprias credenciais, hoje e no futuro; a Smart também passa a usar a tela e o botão antigo sai.
- **Decisão técnica:** `bevicred_credentials` (one row per credential, several per company, unique name per company) keeps a masked hint of the partner code, the Vault secret id and the last test result; the partner code and the API key are one Vault secret (encrypted). The table and the three functions (`bevicred_save_credential`, `bevicred_credential_secret`, `bevicred_record_test`) are closed to anon and authenticated; the server calls them with the service role after checking the user is the company's administrator, and every function filters by the company. The key is never returned to the browser, logged or put in a URL; "Trocar chave" replaces the secret and clears the last test. Nothing is read from Bevicred yet beyond the token request.

## ADR-0066 - Bevicred contracts come from the webservice; the owner's table and seller choices are remembered
- **Data:** 03/11/2026 - **Status:** aceita (decisão do dono).
- **Decisão do dono:** a esteira da MAIS VALOR vem da Bevicred sem planilha, com conferência antes de gravar; a ficha do cliente só recebe dados nos campos vazios; a tabela é ligada sozinha quando possível e o vendedor é escolhido uma vez por parceiro.
- **Decisão técnica:** the "Bevicred (API)" contract layout calls PRODUCAOSINTETICO (one import day per call, 8 at a time, every credential of the company; the token never leaves the server call) and turns the rows into the contract import's sheet (`lib/imports/bevicred-production`), so preview, duplicate check by bank + ADE, stage moves, client enrichment and the RPCs are the same as the file layouts. The same ADE keeps its latest status date. Each line names its bank ("financeira", matched to the company's banks by name). The synthetic report has no table code: the table comes from a remembered choice keyed by "descricaoOperacao", else from "tabela" without the term suffix matched to the bank's tables, else the owner picks it (or "Não importar"); the pick is saved in `bevicred_links` (service role only, target checked to belong to the company). Sellers are remembered by partner code the same way. Status mapping is fixed (Pago, CANCELADO, PENDENTE, else in analysis): the probe showed only these. A cancelled line not yet in Corban is not created. A line with an error is left out at import instead of blocking the others, since a webservice line cannot be fixed in a file. `BEVICRED_URL_DEV` points local tests at a fake Bevicred and is ignored in production.

## ADR-0067 - Promoter contract reports match only that promoter's tables; legacy-paid contracts stay out
- **Data:** 04/11/2026 - **Status:** aceita (decisão do dono).
- **Decisão do dono:** a Smart importa os contratos da Efetiva Mais pelo relatório BuscaContrato; contrato que já está na base antiga (comissão já paga) não é cadastrado; Hope usa a mesma regra de situação.
- **Decisão técnica:** a contract layout may name a `provider`: each line's bank comes from its own column ("Banco", field `lineBank`) and only the company's tables whose route has that provider are matched, by name and then by the leading table code, because the same bank code exists under another promoter with another commission. The ADE counts as known only in the line's bank. The stage comes from "StatusProposta" (PAGO, ANDAMENTO, CANCELADO); "StatusBancoCliente" is not a stage. A paid date is kept only on a paid line, for every layout. File and PDF lines whose number is in `legacy_contracts` (ade or contract_number) are skipped as already paid, so their commission is never calculated twice. The layout shows only to companies with that provider; the Corban template download is hidden for it.

- **Complemento (16/12/2026, pedido do dono "Libera layout da efetiva para mais valor"):** the company's promoter for the layout is the one with the exact name, otherwise the only one whose name starts with "Efetiva" (`resolveProvider`); two candidates and no exact name show no layout, so two promoters' tables are never mixed.

## ADR-0068 - Statement reconciliation can be undone without deleting history
- **Data:** 04/11/2026 - **Status:** aceita (decisão do dono).
- **Decisão do dono:** no Extrato bancário, uma conciliação errada pode ser desfeita (com motivo) e uma linha ignorada volta para a conciliar.
- **Decisão técnica:** `fin_unmatch_line(line, reason)` puts the line back to pending and the entry back to its state before the reconciliation: an entry created from the line is cancelled (never deleted); an entry the reconciliation settled is reopened; an entry already settled keeps its settlement and gets back its previous bank account. `fin_match_line` now writes `settled_by_match` and `bank_before` in the `reconciled` event; older reconciliations fall back to the `settled` event written in the same transaction. `fin_restore_line(line)` brings an ignored line back. The entry history gets `reconciliation_undone` with the reason; a new append-only `fin_statement_line_events` (select by `financeiro.view`, written only by the functions) records ignored, restored and unmatched lines. A payout whose reconciliation was undone can be reversed again.

## ADR-0069 - Chart accounts with open entries stay active; bank accounts keep a history
- **Data:** 04/11/2026 - **Status:** aceita (decisão do dono).
- **Decisão do dono:** não deixar desativar conta do plano com lançamento em aberto; mudar o saldo inicial da conta bancária pede motivo e fica no histórico.
- **Decisão técnica:** `fin_save_chart_account` raises `fin_account_open_entries` when deactivating an account with open entries (settled and cancelled history does not block). `fin_save_bank_account` gains `p_reason text default null` (old calls keep working) and keeps `set timezone to 'America/Sao_Paulo'`; changing the opening balance or date of an existing account requires the reason. A new append-only `fin_bank_account_events` (select by `financeiro.view`, written only by the function) records created, opening_changed (before/after) and activated/deactivated; existing accounts got a `created` row with their current opening values.

## ADR-0070 - Settlement with interest, discount, partial payment and receipts
- **Data:** 04/11/2026 - **Status:** aceita (decisão do dono, imagem aprovada).
- **Decisão do dono:** na baixa, informar valor pago, juros e multa, desconto e comprovante; pagamento menor deixa o restante em aberto com o mesmo vencimento.
- **Decisão técnica:** `fin_entries` gains `interest`, `discount` (>= 0, only while settled), `original_amount` (amount before a partial payment, only while settled) and `remainder_of` (the open rest points to the partially paid entry). What moved is `amount + interest - discount` (> 0). `fin_settle_entry` is recreated with `p_paid`, `p_interest`, `p_discount` (defaults keep the old 3-argument calls) and returns the remainder id; paid above the amount without interest is refused; partial payment only for manual entries. `fin_undo_settlement` restores `original_amount`, clears interest/discount and cancels the open remainder (refuses with `fin_remainder_settled` when the remainder is settled). Bank balances, realized cash flow, income statement and statement matching use the moved value; forecast uses the open amount.
- **Minha decisão (técnica, para o dono conferir):** juros e desconto ficam na mesma conta do plano do lançamento na DRE (sem conta separada), para não pedir mais um campo na baixa. Receipts: private bucket `fin-receipts` (4 MB, PDF/JPG/PNG/WebP, path `<org>/<entry>/<uuid>/<file>`), storage policies by `financeiro.view`/`financeiro.edit` on an existing entry of the company, no update/delete; `fin_entry_receipts` written only by `fin_add_receipt`, which checks the folder and that the object exists.

## ADR-0071 - Cash flow starts from the bank balance and shows old overdue entries
- **Data:** 04/11/2026 - **Status:** aceita (decisão do dono, imagem aprovada).
- **Decisão técnica:** read-only `fin_cash_flow_opening(p_org, p_from, p_branch)` returns the opening (sum of the bank accounts' opening balances plus what was settled in each account from its opening date until the day before `p_from`, using the moved value) and the open entries due before `p_from` by direction (transfers out). The screen starts "Acumulado realizado" from the opening and adds the overdue and the month forecasts into "Saldo previsto".
- **Minha decisão (técnica, para o dono conferir):** with a branch filter there is no opening (bank balances belong to the whole company); an account opened during the year counts its opening balance on 01/01 so the year ends on the real balance.

## ADR-0072 - Seller registration link per seller group
- **Data:** 05/11/2026 - **Status:** aceita (decisão do dono: link por grupo, aguardando aprovação, todas as partes do cadastro; imagem aprovada).
- **Decisão técnica:** `seller_signup_links` (one per company and group, random token, on/off, new token replaces a leaked link) and `seller_signup_requests` (queue). Anonymous callers reach only `seller_signup_link_info` and `seller_signup_submit`, by token; both tables are read only by admin/manager (RLS) and written only through the RPCs. The submit checks the required fields and sizes and keeps only the form's fields (group from the link; branch, internal and payment rules never travel). Approval is `seller_signup_approve`, which runs `save_seller` with all its rules and closes the request in the same transaction; approved or refused, the request keeps only name and document (payload erased).
- **Minha decisão (técnica, para o dono conferir):** 30 submissions per link per hour and 200 waiting per company; the same document waiting replaces its earlier request; a hidden field drops robots; the public page never says whether the document is already a seller (the queue shows "Já é vendedor" to the administrator); the CEP lookup needs login, so on the public page the address is typed by hand.

## ADR-0073 - The Bônus is received apart from the à vista commission
- **Data:** 13/11/2026 - **Status:** aceita (dono: aprovou a imagem da baixa com tipo "Bônus"; "A, só quando o bônus for recebido").
- **Contexto:** o Banco Valor paga no máximo 6% no relatório à vista e o resto num relatório de bônus separado. O recebimento à vista esperava todos os componentes não diferidos (Bônus incluído), então todo à vista da Valor dava divergência e o relatório de bônus não tinha lugar. A Smart contornava importando os dois PDFs juntos como um à vista (a tela soma os arquivos por contrato).
- **Decisão técnica (20261113203302_bonus_receipt_apart_v1):** recebimentos ganham o componente `bonus` (tipo de relatório, linha, razão e layout). `match_receipt_line`: o à vista espera os componentes não diferidos sem Gratificação e sem Bônus 1/2/3, e também aceita o valor com o Bônus (os dois relatórios juntos), guardando esse valor como esperado; o relatório `bonus` é comparado com a soma de Bônus 1/2/3. `private.contract_bonus_in_upfront`: o à vista já trouxe o Bônus. Crédito do vendedor (opção A do dono): `sync_contract_credit` deixa Bônus 1/2/3 fora do crédito do contrato, salvo contratos já creditados (`private.bonus_credit_legacy`) ou com o Bônus recebido junto no à vista; `post_receipt` credita a parte do vendedor, supervisor e gerente quando o Bônus é recebido e conciliado, depois da liberação do crédito. Um recebimento de Bônus só libera o crédito do contrato quando o contrato não recebe mais nada (como a Gratificação). "A receber dos bancos" espera o à vista sem o Bônus; a conferência do arquivo avisa Bônus já recebido; Bônus pode ser lançado à mão no contrato.
- **Consequência:** bancos que pagam o Bônus junto com o à vista continuam conferindo (o valor com o Bônus é aceito). Recebimentos confirmados não mudam (histórico financeiro imutável); só rascunhos à vista são conferidos de novo.

## ADR-0074 - AI assistant (stage 1): read-only, enabled per user, metered per call
- **Data:** 02/12/2026 - **Status:** aceita (dono: imagem aprovada; "o Admin libera os usuarios"; "já na etapa 1 com limite"; empresas separadas). Plano revisado e aprovado pelo Codex (somente leitura, 4 rodadas): `docs/superpowers/plans/2026-12-02-assistente-ia-etapa1.md`.
- **Decisão:** janela "Assistente" no topo de todas as telas, só para usuário liberado pelo administrador da empresa (Configuração > Assistente de IA: liga a empresa, teto mensal da empresa obrigatório até 50.000 créditos (padrão 20.000), limite por usuário padrão 500, limite mensal por usuário; o administrador também precisa se liberar). Só a equipe usa (dono, 02/12): papel administrador, gerente ou supervisor no acesso à empresa; papel "agent" (perfis Vendedor e Corretor externo) nunca, nem com linha liberada; vale o papel do acesso, não o cadastro de vendedor (gerente com cadastro de vendedor usa). Migration `20261203013512_ai_assistant_staff_only_v1`. Antes de cada chamada à IA (inclusive a contagem de tokens) o servidor recheca o acesso (`ai_assistant_check`, só service role) e o `reserve` checa de novo. Risco residual aceito: entre a checagem e a chamada HTTP há uma janela de milissegundos; fechá-la exigiria segurar trava do banco durante a chamada externa. Nessa janela vai só a pergunta da própria pessoa e dados que ela podia ver um instante antes. Data de hoje (02/12): vai na última mensagem do usuário, não no prompt do sistema, para o prompt continuar igual e aproveitar o cache. Ferramenta `resumo_financeiro` (02/12) usa `owner_dashboard`, a mesma fonte da Visão geral, e devolve só contratos, produção, comissão prevista, comissão recebida e, por banco, prevista e falta receber (sem margem nem repasse de vendedores). Etapa 1 só consulta: `buscar_contratos` (`contract_list`), `a_receber_dos_bancos` (`commission_receivable`, exige financeiro.view), `contratos_parados` (`operational_cases`), `minha_comissao` (`seller_dashboard`, só mês atual). "Repasses a pagar" ficou fora (`payout_alerts` não traz valores). As ferramentas rodam com o cliente do usuário logado (RLS e escopo do papel valem igual) e a empresa sempre vem do servidor (`ctx.organization.id`; `rpc()` não é filtrado por `scopeToOrganization`); nenhuma ferramenta escreve.
- **Medição (migration 20261203003522_ai_assistant_v1):** antes de cada chamada paga o servidor reserva no banco um orçamento calculado por ele (`count_tokens` x 1,10 + 256 ao preço de gravação em cache + 2.000 tokens de saída); depois acerta com o uso informado. `begin/reserve/settle/op_status/reconcile/close_question` só executam como service_role (única exceção de service role do recurso); `begin/reserve` rechecam acesso com o usuário da sessão verificada; `settle/reconcile` derivam empresa e usuário da operação e não rechecam (custo já feito é sempre registrado). Idempotência por (pergunta, tentativa). Uma chamada sem resultado por usuário em toda a plataforma (lock por usuário, depois empresa, depois linha). Resultado desconhecido conta a reserva inteira e bloqueia novas chamadas até a reconciliação pela plataforma, com evidência do console da Anthropic, no mês original; sem evidência, cobra-se a reserva. Operações e eventos imutáveis (gatilhos contra UPDATE/DELETE/TRUNCATE). 1 crédito = US$ 0,001 de custo; custo em micro-USD separado dos créditos; preço versionado (`haiku-5-5@2026-12-02`, duas faixas: prompt até 100 mil tokens US$ 0,10/0,50 por milhão, acima disso 5x).
- **Provedor:** interface `LLMProvider` (ADR-0007) com adaptador Anthropic, modelo `claude-haiku-5-5` (dono escolheu em 02/12: ~40x mais barato que o Opus 5.5, cerca de US$ 0,0013 por pergunta; a etapa 1 só faz buscas simples), pensamento adaptativo, esforço médio, cache do prompt e das ferramentas, sem retentativas do SDK. Sem "modelo reserva" do servidor em recusa: o modelo reserva tem outro preço e furaria o orçamento reservado; recusa vira "Não posso ajudar com esse pedido".
- **Dados pessoais:** as ferramentas não devolvem CPF, telefone, e-mail, endereço nem anotações; o servidor mascara CPF/CNPJ/telefone em todo o histórico antes de enviar (mitigação, não anonimização: nomes de clientes e texto livre vão ao provedor). Conversa não é guardada no servidor; fica na aba, ligada ao usuário e à empresa (troca de empresa apaga; empresa divergente = 409). Texto do modelo aparece como texto puro; links só como botões gerados pelo servidor numa lista permitida de rotas `/app/...`. Mesma origem obrigatória; até 10 perguntas por minuto por usuário e 5 chamadas por pergunta.
- **Não aplicada:** a migration preparada `20261005_ai_import_metering_v1` (créditos por empresa concedidos pela plataforma); só os padrões foram reaproveitados.

## ADR-0075 - Row policies use the caller's company sets, computed once per query
- **Contexto (03/12/2026):** Contratos levava ~3,7 s em produção. As policies de `proposals_v2`, `operational_cases`, `proposal_commission_calcs` e `proposal_commission_lines` chamavam `can_see_proposal_row`, `has_permission` e `is_active_organization_member` por linha; cada linha de comissão reconferia o cálculo, que reconferia o contrato (milhares de chamadas de ~0,3-0,6 ms).
- **Decisão:** helpers `private.member_org_ids()`, `private.permitted_org_ids(perm)` e `private.see_all_proposals_org_ids()` (security invoker, search_path vazio, só `authenticated`) devolvem as empresas do usuário; as policies usam `organization_id in (select ...)`, que o planner executa uma vez e consulta por linha. Os helpers reaproveitam `has_permission` e `caller_visibility` (sem copiar lógica). No escopo restritivo, `organization_id in (see_all) or can_see_proposal_row(...)`: com escopo 'all' a checagem completa já era verdadeira para qualquer linha; os outros escopos seguem a checagem completa.
- **Garantia:** contrato `tests/security/proposal-visibility-fast-path-contract.sql` compara, para 12 perfis, as linhas lidas com as da regra antiga e os predicados (inclusive WITH CHECK) numa grade de valores.
- **Pendente:** escopo own/team/branch com `financeiro.view` ainda paga a checagem por linha (supervisor de equipe); otimizar quando houver volume. Resolvido em ADR-0076.
- **Padrão para novas policies:** preferir os conjuntos acima a funções por linha.

## ADR-0076 - Escopo own/team/branch de contratos calculado uma vez por consulta
- **Contexto (03/12/2026):** depois do ADR-0075, quem vê só os próprios contratos, a equipe ou a filial ainda rodava `can_see_proposal_row` por linha (e, com `financeiro.view`, cada linha de comissão reconferia o contrato).
- **Decisão:** `private.visible_proposal_rows()` (security definer como `caller_visibility`/`can_see_owner`, search_path vazio, só `authenticated`, sem argumento) devolve, para as empresas do usuário com escopo diferente de 'all', os contratos que a regra aceita, escrita como uma consulta de conjunto (dono = usuário do vendedor da mesma empresa, senão o criador; own/team/branch como em `can_see_owner`). A USING de `proposals_v2_scope` vira `organization_id in (see_all) or (id, empresa, vendedor, criador) in (visible_proposal_rows())`. A WITH CHECK continua com a função por linha.
- **Por que só contratos visíveis e a chave inteira:** a 1a versão tinha helpers que listavam usuários e vendedores do escopo; chamados direto, expunham IDs de outras filiais (Codex). O helper devolve só o que o usuário já lê. A chave inclui empresa, vendedor e criador para que um comando com lock que espera uma alteração concorrente (READ COMMITTED) recuse a linha alterada em vez de usar visibilidade antiga.
- **Garantia:** contrato `tests/security/proposal-visibility-scoped-fast-path-contract.sql` (212 checagens): 13 perfis, 132 linhas combinando vendedor x criador em duas empresas, comparação com a regra por linha e com a política anterior recriada na transação (leitura e FOR UPDATE), helper chamado direto = contratos visíveis do usuário.
- **Produção (03/12/2026):** aplicada como `20261203131140` (md5 dos statements conferido com o arquivo). Conferido como `authenticated` que 4 usuários de escopo próprio (Smart e M.S.) e 1 admin veem exatamente os mesmos contratos que a regra por linha aceita; vendedor da Smart (51 de 264 contratos): 16 ms, função executada uma vez por consulta.

## ADR-0077 - Valor automatic search runs as a hidden system account per company
- **Data:** 05/12/2026 - **Status:** aceita (dono: "sim, pode seguir", ajustes "PODE"; revisado pelo Codex e por um Claude limpo, ambos "aprovado com ajustes").
- **Contexto:** a escrita de contratos (proposta, cliente, esteira, histórico) passa por ~480 funções que usam `auth.uid()`. Rodar a busca com a chave de serviço exigiria reescrever esse caminho ou pular as checagens.
- **Decisão:** cada empresa que liga a busca ganha uma conta interna (`private.system_accounts`, e-mail `@corban-sistema.invalid`, sem senha) com papel fixo `agent`/escopo `all` e só clientes/propostas/esteira. O servidor abre uma sessão por link mágico só durante a execução e grava o `session_id` da sessão na execução (`valor_auto_runs`); `public.corban_pre_request` (PostgREST `db_pre_request`) recusa qualquer requisição dessa conta fora de uma execução viva com o mesmo `session_id`. Gatilhos impedem alterar o acesso e o papel da conta (inclusive pela chave de serviço) e `login_only_in` impede login por senha, convite e troca de senha. Ela some da lista da equipe e o histórico mostra "Sistema — busca automática".
- **Regras:** lease único por empresa (índice parcial), compartilhado com a busca manual; movimento por `move_case_from_state` (compara a etapa lida, `stage_changed_meanwhile`); duas recusas de login do portal pausam; o sistema nunca paga, credita nem libera (crédito do vendedor só com recebimento conciliado) e não tira contrato de Paga.
- **A revisar depois:** a API NASP usa o criador da chave como usuário das gravações; avaliar trocar por este modelo de conta interna.

## ADR-0078 - Baixa de contas a pagar por comprovante de Pix: o banco decide, a pessoa responde
- **Data:** 08/12/2026 - **Status:** aceita (dono aprovou o desenho v2, as perguntas pelo Telegram e a publicação; revisões independentes de Claude e Codex).
- **Contexto:** o dono paga por Pix e a baixa das contas a pagar ficava para depois. O banco C6 manda um e-mail por Pix; a conta Google é dele.
- **Decisão:** um programa na conta Google do dono (só leitura) envia o comprovante com uma chave de escopo único `proofs.write`. A regra fica no banco: só baixa sozinho quando há exatamente uma conta aberta, manual, de mesmo valor, vencida ou a vencer em 10 dias, de um recebedor cadastrado. Toda dúvida vai para "A conferir" e, se ligado, vira pergunta no Telegram.
- **Resposta pelo Telegram:** só pelo webhook, com segredo derivado do token do robô, só do chat particular configurado pela empresa, uma vez por pergunta; a chave dos comprovantes não responde. A resposta de uma pessoa pode criar uma despesa já paga, o que a regra automática nunca faz.
- **Regras:** começa desligada e em ensaio (nada é baixado nem lançado); "Valendo" só por administrador, com data de início; CPF, chave Pix, agência e conta de quem recebe não são guardados; dinheiro em `numeric`; desfazer é o estorno normal e o mesmo e-mail não baixa de novo.
- **Limites aceitos:** um robô por instalação, usado só pelo Corban; o administrador digita o número do chat (sem prova de posse); confirmação que não chega não é reenviada; recebedor cadastrado com uma única conta igual é baixado sem perguntar.
- **Falta:** amostra de e-mail de Pix devolvido antes de "Valendo".
- **Produção (08/12/2026):** aplicada como `20261209004401` (md5 conferido), desligada.
- **"Desfazer" (08/12/2026, pedido do dono):** o "É pessoal" tocado sem querer não podia ser desfeito. Em vez de guardar nome e valor por um tempo (a promessa é apagar), desfazer remove a marca e o programa relê o mesmo e-mail. Custo: a pergunta volta na próxima rodada, não na hora.

### 19/12/2026 · Cadastro financeiro compartilhado e favorecidos
A pessoa financeira pertence a uma única empresa. Suas funções podem coexistir. O vínculo explícito com o vendedor reaproveita as contas de comissão existentes. Cliente e funcionário são classificações financeiras no perfil, sem conceder acesso a CRM ou folha. A preferência de pagamento vale por finalidade. Todas as contas ativas, inclusive as de terceiros, podem indicar a identidade em comprovantes. Não usar uma conta exclusiva de folha como prova de repasse.
O histórico de lançamentos mantém o texto original. O preenchimento por nome é sugestão. Não consolidar homônimos ou alterar baixas por inferência. O leitor recebe nome e, quando disponível, CNPJ. Chaves e contas não presentes nos comprovantes não podem ser comparadas diretamente. Novas correspondências exigem revisão e só os vínculos legados elegíveis seguem o fluxo de baixa preexistente.

## 20/12/2026 — Vigia e Pix já registrados
Versão local em codex/unidades-vendedores, sem aplicação em produção. A migração 20261220200000 exige a de pessoas de 19/12. Ao receber, reenviar, responder e aprovar, revalidar o pagamento existente. Em modo ativo, apenas coincidência única com CNPJ válido e vínculo cadastrado, conta da empresa, data, valor líquido e baixa vigente permite associar o comprovante. Não chamar outra baixa. Nome isolado, conflito, devolução e estorno seguem para revisão. Em ensaio, preservar a simulação e não encerrar os registros anteriores. Não alterar o filtro de envio no Gmail.
117 testes selecionados, tipos e lint dos quatro arquivos TS passaram. Contrato tests/security/fin-existing-pix-contract.sql executado só na base sintética do Cérebro Codex com repasse_financeiro_pix.py --vigia. Para homologação, comparar novamente as definições de ingestão, resposta e aprovação, testar com RLS e usuários reais isolados e verificar entrega sem destinatários de produção. Nenhuma mensagem enviada.

## 20/12/2026 — Finalidade dos Pix de funcionários que também vendem
Na cópia local, a migração de regras por empresa 20261220195900 antecede a de reconhecimento 20261220200000. Tabela privada vazia por padrão. Dados e decisões particulares ficam fora do produto. Classificar não autoriza criar despesa, dar baixa nem identificar uma pessoa por valor. Decisões individuais exigem comprovante, data, pessoa e valor. Comissão exige repasse pago vigente e saída compatível. O conflito com folha mantém revisão. Priorizar revisão do 13º em vez de presumir bônus. Em ensaio, as sugestões ficam separadas.
Testes isolados de ingestão e reenvio, perfis, limites, tela renderizada com dados simulados, 117 testes selecionados, tipos e lint passaram. Sem publicação. Próxima etapa em homologação com usuários distintos, regras por empresa, verificação de permissões e alertas.

## 20/12/2026 — Plano de contas, caixa e resultado
Detalhamento opcional por organização. A ativação adiciona cinco contas de folha e duas de movimentações fora da DRE. Colisões abortam o conjunto. O caixa inclui pessoal e capital e continua excluindo transferências internas. A DRE preserva as regras anteriores. Nenhuma reclassificação retroativa e nenhuma despesa gerada pelo comprovante pessoal. Filtros e ações usam a empresa ativa. Contrato em tests/security/fin-chart-scopes-contract.sql, em banco sintético, inclusive recusa por permissão, repetição e conflito. Para publicação, aplicar as migrações em ordem e verificar a versão entregue.

## Fluxo de caixa de quitações · 2026-12-20

A conta transfer com system_key settlement_balance entra no caixa realizado, previsto e vencido. Ativação individual por conta, sem inferir pelo código 7.3. A abertura já soma baixas bancárias, e a DRE continua excluindo transferências. Testes isolados em tests/security/fin-cash-settlement-contract.sql.

## 2026-12-24 — Visão geral com financeiro privado
Regra opcional por organização em private.dashboard_finance_owner. A RPC mantém as verificações de acesso e reduz o retorno aos dados operacionais para os demais usuários. Sem regra, permanece o comportamento anterior. Configuração por UUID fora do repositório. Sem mudar os módulos financeiros.

## ADR-0079 - Consulta de contratos pela API: só leitura, pela data, na dúvida uma pessoa
- **Data:** 12/12/2026 - **Status:** aceita (dono: a PROSESP é consultada pelo Corban; "ativo" calculado pela data e pelo prazo; vale o valor bruto do contrato). Ainda não publicada.
- **Contexto:** a Mel (atendimento por WhatsApp, outro sistema) precisa saber o que o cliente ainda paga na PROSESP antes de simular. O Corban não registra quitação, parcelas pagas nem atraso; todos os empréstimos ainda em desconto estão lançados (dono).
- **Decisão:** `public.api_lookup_contracts` (só `service_role`), chave com escopo `contracts.read` exclusivo, empresa sempre a da chave. Ativo = pago e dentro do prazo contado do pagamento (1º desconto no mês seguinte, ou no mesmo se pago no dia 1 ou 2), mês do Acre. Valor = bruto (`requested_amount`), sem cair para o líquido.
- **Na dúvida:** `revisar` em vez de lista (banco não cadastrado, proposta aberta, estorno, dado faltando, fim no mês passado ou neste, contrato da base antiga da PROSESP ou sem banco). Nunca "sem contratos" quando pode haver.
- **Registro:** `sensitive_access_log` ganhou `subject_cpf` e `purpose` (tipo `api_contract_lookup`, `subject_id` = chave).
- **Limites aceitos:** contrato quitado antes do prazo aparece como ativo; a PROSESP é reconhecida pelo nome do banco ou da tabela.

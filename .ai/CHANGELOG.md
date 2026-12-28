# CHANGELOG — CORBAN ENTERPRISE

## 27/12/2026 — Em preparação

- Consulta PROSESP por CPF pela API v1 para atendimento, com chave exclusiva por empresa, registro de acesso e revisão humana em caso de dúvida. ADR-0079.
- Pagamento com data futura exige revisão. Resposta inconsistente do banco interrompe a consulta.

Todas as mudanças notáveis deste projeto são documentadas aqui.

**Formato:** [Keep a Changelog](https://keepachangelog.com/pt-BR/1.1.0/)
**Versionamento:** [SemVer](https://semver.org/lang/pt-BR/)
**Compatível com Master:** v1.1

**Regras:**
- Toda sessão de trabalho deve adicionar uma entrada em `[Unreleased]` ou em uma nova versão.
- Entradas usam as categorias: `Adicionado`, `Alterado`, `Corrigido`, `Removido`, `Segurança`, `Depreciado`.
- Nunca editar entradas antigas — adicionar nova entrada.

---

## Layout Efetiva Mais para a MAIS VALOR (16/12/2026)

### Alterado
- Importar contratos: o layout Efetiva Mais aparece também quando a promotora está cadastrada com outro nome que começa com "Efetiva" (MAIS VALOR: "Efetiva Kessy") e usa só as tabelas dessa promotora. Com o nome exato "Efetivamais" cadastrado, vale ele; com duas "Efetiva ..." e nenhuma exata, o layout não aparece (nunca mistura promotoras).
- Layout Efetiva Mais: tipo "Refin-Portabilidade" (com hífen) reconhecido; a coluna UsuarioDigitacaoBanco preenche o vendedor pelo cadastro Usuários nos bancos. Conferido com o relatório BuscaContrato da MAIS VALOR (ICRED/INSS).

## Importar tabelas: "Contrato Novo" (16/12/2026)

### Corrigido
- Importar tabelas recusava o relatório Melhor Comissão da 2tech (ICRED/INSS): o tipo "Contrato Novo" não era reconhecido como Novo. Agora é (também "Novo Contrato" e "Refin da Portabilidade").
- A base de cálculo por tipo de comissão ("Base Cálculo À Vista", "Base Cálculo Bônus", "Base Cálculo Diferido") é lida linha a linha: Novo em líquido e Refin em bruto no mesmo arquivo, sem escolher uma base única na tela.

## Usuários nos bancos (15/12/2026)

### Adicionado
- Cadastros › Usuários nos bancos: o login de cada vendedor em cada banco (login ou CPF), nº e validade do certificado e observação. Filtro na própria tela (o login pode ser CPF e não vai no endereço), Excel por POST, alterar e desativar (sem apagar).
- Aviso de certificado vencido ou vencendo em até 30 dias, na tela e na ficha do vendedor (card "Usuários nos bancos").
- Importação de contratos: quando a linha não traz vendedor, o login do relatório (coluna Digitador no PROSESP/WorkBank, ou "Usuário no banco") acha o vendedor pelo banco da tabela.

### Segurança
- Tabela `seller_bank_logins` com RLS: só administrador, gerente e supervisor leem e gravam; sem DELETE; empresa, id e autoria imutáveis por trigger. Contrato em `tests/security/seller-bank-logins-contract.sql`.

## Busca de contratos (15/12/2026)

### Adicionado
- Contratos: filtros em abas (Filtros, Comissão e repasse, Lista de ADE/CPF). Novos filtros: tipo de data (cadastro, pago ao cliente, físico recebido), tipo de contrato e tabela (parte do nome).
- Busca por lista: até 100 ADE e 100 CPF, um por linha; mostra os contratos de qualquer item da lista, inclusive cancelados e recusados, e avisa ADE e CPF não encontrados. Os CPFs vão por POST e viram id do cliente, nunca aparecem no endereço.
- Botão Excel com todos os contratos do filtro (até 5000), não só a página; valores da empresa só para o financeiro, "Repasse alterado" só para o Administrador.
- Migration `20261215235527_contract_list_search_v1` (aplicada em produção 15/12/2026): só acrescenta chaves a `contract_list`; os filtros antigos não mudaram.

## Melhor comissão (15/12/2026)

### Adicionado
- Vendas › Melhor comissão (supervisor, gerente e administrador), inspirada na tela da 2tech: escolhe data de referência, convênio ou banco, tipo, tabela, prazo, valor, formalização e grupo de vendedor; lista cada linha de tabela em vigor na data com o que o grupo recebe (à vista e total, R$ fixo à parte), o que a empresa recebe e a margem, a melhor primeiro (total ou à vista). Exporta para Excel. O valor do grupo usa a mesma regra do repasse (`groupPayout`). Somas em decimal exato. Visão do vendedor (só o percentual do grupo dele) fica para depois: precisa de função no banco, porque o vendedor não lê os valores por grupo.
- Cadastros › Vendedores: a busca filtra enquanto digita (nome ou código, depois de uma pausa curta; Situação filtra na hora). Números que podem ser CPF/CNPJ continuam só no botão Buscar, para não irem para o endereço da página.

## Testes automáticos a cada PR (12/12/2026)

### Adicionado
- GitHub Actions (`.github/workflows/ci.yml`): a cada PR e na main roda checagem de tipos, lint de `src` e `tests` e os testes unitários. Sem banco e sem segredos; os contratos SQL de segurança (`tests/security`) continuam manuais (precisam de banco montado das migrations).
## Baixa automática: aviso de leitor do Gmail parado (12/12/2026)

### Adicionado
- Recebedores do Pix e A conferir: aviso em vermelho quando o programa do Gmail que lê os comprovantes não fala com o Corban há mais de 24 horas (ele chama a API às 9, 14 e 20 h; script desligado, autorização revogada ou gatilhos apagados não avisavam ninguém). Só o Administrador vê (é quem vê as chaves de API).

### Segurança
- Pasta `.playwright-mcp/` (fotos de telas locais) no `.gitignore`, para não ir ao repositório público.
## Criar acesso voltou a funcionar (15/12/2026)

### Corrigido
- Desde 06/12 nenhum acesso novo (vendedor no portal ou equipe) era criado: o login nascia mas não entrava na empresa ("o serviço de login recusou"). A proteção da conta do sistema (busca automática da Valor) chamava checagens que o servidor não podia usar. Migration `20261215143041_service_role_system_account_checks_v1` dá ao servidor permissão só para essas duas checagens.

## Botão "Gerar senha" (15/12/2026)

### Adicionado
- Onde se cria senha para outra pessoa (acesso do vendedor ao portal, Equipe, nova empresa): botão "Gerar senha" preenche os dois campos com uma senha fácil de ditar (ex.: `Acre#4821casa`) que sempre passa nas regras do login (12+ caracteres, maiúscula, minúscula, número e símbolo), mostra a senha e tem "Copiar". Dono não conseguia criar acesso de vendedor externo: o login recusava as senhas digitadas.

## Busca automática na Valor: avisos confiáveis (12/12/2026)

### Corrigido
- Semana sem contrato novo no portal (portal respondeu sem erro) deixa de ser gravada como "falhou": a busca fica concluída e a Esteira mostra "nada novo". Na produção, 26 buscas da Smart desde 09/12 apareciam como falha sem ter falhado.
- A busca grava também o que o portal avisou além dos contratos (erro parcial, operações ainda sem número do banco); aparece em Configuração > Banco Valor em vez de só "Concluída.".

### Adicionado
- Busca ligada, não pausada e sem rodar há mais de 6 horas: a Esteira mostra em vermelho "Busca na Valor parada: não roda desde …. Avise o suporte." e Configuração > Banco Valor também avisa (cobre o agendamento parado ou a busca quebrando antes de começar, que não deixam registro).

## Baixa automática: Valendo sem amostra de Pix devolvido (09/12/2026)

### Alterado
- LEIA-ME do programa do Gmail: depois do Ensaio pode passar para Valendo sem exemplo de e-mail de Pix devolvido (decisão do dono); explica as proteções que já existem e o Desfazer baixa.

## Baixa automática: ligada em Ensaio e "Desfazer" do "É pessoal" (08/12/2026)

### Alterado
- Ligada em Ensaio com o dono (robô próprio no Telegram, chave "Comprovantes", programa do Gmail 3x por dia); pergunta, resposta e aviso conferidos com um comprovante real. Nenhum lançamento é feito sozinho no Ensaio.

### Adicionado
- Botão "Desfazer" depois de "É pessoal": remove só a marca (não há nome, valor nem lançamento nela) e a pergunta volta na próxima leitura do e-mail. Vale na conversa particular da empresa e enquanto o programa ainda lê aquele e-mail. Publicado com o "pode publicar" do dono; migration `20261209042348_fin_proof_undo_personal_v1` aplicada em produção; contrato com 161 verificações.

## [Unreleased]

### Bevicred: tabela do Banco do Brasil pelo valor e pela taxa (22/12/2026)
- Corrigido: a mesma operação do BB tem várias tabelas, então a escolha da tabela não fica mais salva por operação no BB (mandaria todos os contratos para a mesma tabela). Nos outros bancos nada muda.
- Adicionado: a taxa de cada contrato do BB vem do relatório do banco na Bevicred (PRODUCAOBANCO, BBMAIS) e aparece na linha. O sistema tira as tabelas em que o valor não cabe e só escolhe sozinho quando valor e taxa deixam uma tabela certa; na dúvida, pede a escolha naquele contrato. Taxa que não é a da tabela gera aviso.
- Corrigido: contrato do INSS só recebe tabela INSS, e contrato de outro convênio do BB nunca recebe tabela INSS.
- Corrigido (todos os layouts): a conferência de prazo lia só as primeiras 1.000 linhas de tabela da empresa; agora lê todas.
- Limite conhecido: a importação de tabela não guarda a faixa de taxa ("1,75 a 1,79"), por isso de R$ 20.000 para cima a escolha entre "NOVO TAB" e "ACIMA DE 20000.00" ainda é da pessoa.

### Bevicred: "BB MAIS" é o Banco do Brasil (16/12/2026)
- Corrigido (print do dono): a API manda o banco como "BB MAIS", não "BB+". Agora "BB MAIS" também é reconhecido como o Banco do Brasil cadastrado. O teste antigo que dizia o contrário (#185, quando não se sabia) foi trocado: "BB MAIS" não é o BRB.

### Bevicred: "BB+" é o Banco do Brasil (16/12/2026)
- Corrigido (dono: "está dando erro dizendo que o banco BB+ não está cadastrado no Corban"): a API da Bevicred chama o Banco do Brasil de "BB+"; a busca de contratos agora reconhece "BB"/"BB+" como o banco cadastrado "Banco do Brasil".

### Bevicred Banco do Brasil: contrato acha a tabela (16/12/2026)
- Corrigido (dono: tabela BB MAIS INSS da MAIS VALOR, ligada à Bevicred, "que não dê nenhum tipo de erro" e case com os contratos da API): os nomes do BB terminam com a faixa de prazo ("... REFIN LIQ TAB 85 A 108X"). A importação da tabela cortava a faixa inteira e a leitura da API cortava só "108X", então nenhum contrato BB achava a tabela. Agora os dois cortam igual.
- Testes: o arquivo do BB (cópia fictícia) importa sem erro em 4 tabelas; cada nome vindo da API acha exatamente uma delas.

### Tabela feita à mão: incluir linha de comissão (16/12/2026)
- Corrigido (dono: "Tentei cadastrar uma tabela manualmente não deu certo na mais valor"; "Já era p ser assim"): a tabela criada em Nova tabela nascia sem linhas e a tela só editava linhas vindas de planilha, então publicar era sempre recusado. A vigência em rascunho ganhou "Incluir linha": tipo de contrato, prazo de/até, faixa de valor opcional, base (bruto/líquido), à vista da empresa e imposto. Bônus, diferido e grupos seguem no "Alterar comissão" da linha.
- Corrigido: publicar sem nenhuma linha dizia "linhas sem taxa nem coeficiente"; agora pede para incluir ao menos uma linha. O aviso depois de criar a tabela também passou a mandar incluir as linhas.
- Banco: função nova `add_commercial_condition` (só acrescenta; administrador ou gerente, só rascunho, mesmas travas da importação, prazos que se cruzam no mesmo tipo recusados). Teste de segurança: `tests/security/add-commercial-condition-contract.sql` (10 verificações). Aplicada em produção como `20261216162353_add_commercial_condition_v1` (só a função; sem acesso para anon).

### Baixa automática por comprovante de Pix: publicada, desligada (08/12/2026)
- Adicionado (dono: "pode fazer", depois "pode publicar"): perguntas pelo Telegram. Para um recebedor desconhecido, sem conta lançada ou com valor diferente, o sistema pergunta se o Pix é da empresa. "Pessoal" apaga nome, valor e CNPJ; "da empresa" mostra a conta em aberto do mesmo valor ou quatro categorias e "Outra (escrever)", e lança a despesa já paga. Só o chat particular da empresa responde, uma vez por pergunta.
- Segurança: o programa do Gmail passou a pedir só leitura (`gmail.readonly`). Segunda revisão (Codex) achou quatro falhas, consertadas antes da publicação (comprovante repetido mostra o lançamento já feito; botão de mensagem antiga é recusado; resposta que falha mantém os botões; ligar as perguntas não descarta respostas pendentes).
- Segurança (revisão do conjunto antes de publicar), três consertos: um Pix de antes do "Valendo" nunca é lançado por uma resposta atrasada; ao voltar para o ensaio, o que espera fica em "A conferir"; com a mesma conversa em duas empresas, o texto digitado precisa responder à pergunta.
- Nada liga sozinho: falta o robô do Telegram (`TELEGRAM_BOT_TOKEN`), a configuração do administrador, a chave "Comprovantes" e a instalação do programa no Gmail. Começa em ensaio. Decisão: ADR-0078. Migration aplicada em produção como `20261209004401_fin_payment_proofs_v1` (md5 dos statements igual ao arquivo; RLS e permissões conferidas; nenhuma empresa configurada).

### Simulador: perfis fixos PROSESP (04/12/2026, só dados)
- Dado de produção, sem PR e sem migration, com o ok do dono: quatro perfis fixos PROSESP criados e publicados no simulador (vigência 05/12). Uma das combinações de prazo longo ficou sem fator por não haver o número informado.

### Banco Valor: botão Trocar acesso em destaque (08/12/2026)
- Alterado: em Configuração > Banco Valor, "Trocar acesso" virou botão ao lado de "Testar" (antes era um link fechado no rodapé). Quando o portal recusa a senha, aparece um aviso vermelho no topo com o botão, e o formulário já vem aberto, com Cancelar. "Testar" e "Salvar data" com texto mais forte. Sem mudança no banco.

### Etiquetas de situação com contorno (06/12/2026)
- Alterado: todas as etiquetas de situação (recebido, sem comissão, aguardando, cancelado etc.) ganharam um contorno fino na cor do texto, em todas as telas, a pedido do dono. Mesmo tamanho de antes. Sem mudança no banco.

### Abas que não cabem no celular mostram setas (06/12/2026)
- Alterado: as abas de etapa da Esteira e as seções do lead mostram uma seta e um esmaecido do lado em que há mais abas; tocar na seta rola a lista. A aba aberta (por exemplo "Cancelada") aparece já na vista ao abrir a página. Sem mudança no banco.

### Ordem do menu e dos botões da Esteira (06/12/2026)
- Alterado (dono: "para mim estão fora de ordem"; revisado por três revisores de IA e aprovado pelo dono): o menu segue o trabalho e o dinheiro — Hoje, Vendas, Esteira, Contratos, Clientes, Financeiro, Repasse, Metas, Visão geral, Relatórios e, depois de uma linha, Cadastros e Configurações. A barra de baixo do celular e o portal do corretor não mudam.
- Alterado: na Esteira os botões ficam em dois grupos — trazer do banco (Buscar na Valor, Buscar na Bevicred, Importar contratos) e venda nova (Simular discreto, Nova proposta como único botão cheio). No celular aparecem Nova proposta e Simular, e os botões do banco ficam num "⋯".
- Alterado: a linha da busca automática da Valor fica curta e sem zeros (por exemplo "Busca na Valor: hoje, 00:00 · 2 já no Corban · próxima 03:00"); quando a busca não termina, mostra "falhou" e aponta para Configuração > Banco Valor, em vez de zeros. Sem mudança no banco.

### Busca automática na Valor a cada 3 horas (05/12/2026)
- Adicionado (dono: "aumenta a cada 3h", "a ideia automatizar e não manualizar"): Configuração > Banco Valor > Busca automática (Ligar/Desligar, só Administrador). A cada 3 horas (00h, 03h, 06h... horário de Brasília) o Corban lê os últimos 7 dias do portal com uma conta interna da empresa ("Sistema — busca automática", sem senha, sem convite, invisível na equipe). Contratos novos com tabela já ligada entram na Esteira sem vendedor (ou com o vendedor do aviso associado); contratos que já estão no Corban seguem a etapa do portal, inclusive Paga. Linhas que precisam de escolha não entram: a Esteira mostra "N contratos da Valor esperando você" com o botão "Escolher na Valor", a última busca e a próxima.
- Segurança: a conta interna só é aceita pelo banco durante a sua busca (sessão ligada à execução em `corban_pre_request`); papel e acesso travados; uma busca por empresa por vez (a busca manual da Valor espera a automática); movimento só se o contrato ainda estiver na etapa lida; nunca paga, credita ou libera comissão (o crédito do vendedor continua dependendo do recebimento conciliado). Duas recusas de senha do portal pausam as buscas até o administrador salvar o acesso de novo.
- Migration `20261206013457_valor_auto_search_v1` (aplicada em produção em 06/12/2026, md5 conferido); teste `tests/security/valor-auto-search-contract.sql` (42 checagens); rota `/api/cron/valor` (Vercel Cron, `CRON_SECRET`).

### Pagar mostra o valor novo depois de Alterar (04/12/2026)
- Corrigido (visto ao dar baixas em produção): depois de Alterar o valor de uma conta e Salvar, o botão Pagar na mesma tela ainda trazia o valor antigo e anunciava pagamento parcial. Agora o formulário recomeça com o valor salvo. Sem mudança no banco; teste de tela em `tests/e2e/signed-in.spec.ts`.
### Buscar na Valor pela Esteira e aviso de vendedor mais rígido (04/12/2026)
- Adicionado (dono): botão "Buscar na Valor" na Esteira, ao lado de "Buscar na Bevicred", para quem importa e com o login do portal cadastrado. Abre a importação já em "Banco Valor (portal)", últimos 30 dias, buscando. Na lista de Layout, as buscas (Bevicred, Valor) vêm primeiro.
- Mudado (dono: "o corretor seria pelo numero da proposta... CPF pode haver varios proposta" e "mesmo cpf pode haver varios vendedores"): o aviso de vendedor (Associar proposta) só casa por CPF quando o cliente tem um único aviso esperando naquele banco; com dois ou mais, o contrato entra sem esse vendedor e a equipe escolhe. Na busca da Valor, o aviso também casa pelo "Código da operação" do portal (além do código externo).
- Migration `20261205040012_proposal_seller_links_strict_v2` (troca a função do gatilho e cria `apply_proposal_seller_link_by_code`); teste `tests/security/proposal-seller-links-contract.sql` 14/14.

### Busca de contratos no portal do Banco Valor (04/12/2026)
- Adicionado (dono): o portal da Valor (Titan) não exporta planilha, então o Corban lê as operações pela API do próprio portal, com o login da empresa. Configuração > Banco Valor (só Administrador): e-mail e senha do portal guardados no cofre (Vault), com o e-mail mascarado e os botões Testar e Trocar acesso. Propostas > Importar contratos > "Banco Valor (portal)" > "Buscar na Valor" (7, 15 ou 30 dias de operações alteradas) mostra a mesma prévia da Bevicred e nada é gravado sem confirmar.
- Regras: o Nº do contrato (ADE) é o "Código externo da operação", só os números, que é o número do relatório de comissão da Valor. Operação ainda sem esse número fica para uma próxima busca. Contratos entram sem vendedor (o portal não diz quem vendeu; a equipe escolhe). Status do portal viram etapas da esteira (Paga, Aprovada, Pendência, Recusada, Cancelada, Em análise no banco; "TESTE" fica de fora). Recusado ou cancelado que não está no Corban não entra. O cliente só ganha os campos vazios. Contratos da base antiga (2tech) ficam de fora. O produto do portal sugere o convênio (Rio Branco, Acre...) e a tabela escolhida para produto + tabela do portal fica lembrada (Configuração > Banco Valor > Tabelas da Valor ligadas, com Esquecer).
- Data inicial (dono): Configuração > Banco Valor > "Importar operações criadas a partir de". Operações criadas no portal antes dessa data nunca entram (a busca avisa quantas ficaram de fora). Para a Smart: 01/08/2026 (nada de julho/2026 para trás).
- Migration `20261204145548_valor_portal_v1` (tabelas `valor_portal_credentials` e `valor_links`, funções só para o servidor); teste `tests/security/valor-portal-contract.sql`. A busca automática a cada 2 horas vem num passo seguinte, depois das primeiras importações conferidas.

### Segurança: contrato duplicado fora do escopo (04/12/2026)
- Segurança: em Novo contrato e na importação de contratos, um banco + ADE que já existe só devolve o contrato existente a quem pode vê-lo. Para quem não pode, o sistema recusa com "Já existe um contrato com esse banco e número (ADE). Peça ao gestor para conferir.", sem abrir nem informar o contrato, e nada é duplicado. Migration `20261204121818_direct_proposal_duplicate_scope_v1`; teste `tests/security/direct-proposal-duplicate-scope-contract.sql`.

### Baixa automática por comprovante de Pix, fase 3: programa do Gmail, ainda não instalado (03/12/2026)
- Adicionado: `integrations/gmail-comprovantes/` (Apps Script + passo a passo). Lê o marcador "Comprovantes", só envia recebedores cadastrados, sem CPF; três rodadas por dia; falha de propósito para o Google avisar o dono (recusa do servidor, e-mail não lido, sem assinatura do banco, 7 dias sem e-mail do banco).
- Segurança (revisão independente): texto escrito por quem manda um Pix não é lido como pagamento nosso; e-mail do banco com outro remetente ou assunto é avisado em vez de ignorado; arquivos sem caracteres invisíveis.
- `npm run test:unit` passa a rodar também os testes do programa (395 testes). O programa não foi instalado nem autorizado em conta Google; o texto real do e-mail do C6 vem do desenho aprovado e precisa ser conferido no ensaio.
- Corrigido (04/12/2026, após conferir e-mails reais com a autorização do dono): o e-mail de Pix **recebido** do C6 tem o mesmo remetente e assunto do enviado e geraria um aviso de erro a cada recebimento; agora é deixado de lado sem aviso, salvo se não tiver a assinatura do banco ou falar em devolução/estorno. Frase do Pix enviado e assinatura do banco conferem com o que o programa espera (397 testes). Falta amostra de Pix devolvido.
- Proteção contra devolução (04/12/2026, aprovada pelo dono): Pix recebido de um recebedor **cadastrado** gera um aviso (uma vez) para conferir se a conta continua paga; os demais recebidos seguem ignorados, e recebido cujo remetente não dá para ler também é avisado. Nada disso é enviado ao Corban (398 testes).

### Baixa automática por comprovante de Pix, fase 2: entrada, telas e aviso, ainda não publicada (03/12/2026)
- Adicionado (imagem aprovada pelo dono): `POST /api/v1/payment-proofs` e `GET /api/v1/payment-proofs/receivers`; aviso no Telegram (`TELEGRAM_BOT_TOKEN`, opcional); tela "A conferir" no Financeiro; "Recebedores do Pix" em Cadastros (conta, grupo do Telegram, Ensaio/Valendo com confirmação); histórico "Baixado automaticamente"; uso de chave "Comprovantes".
- Segurança (revisão independente): aviso do Telegram que não chega fica registrado e aparece nas telas (`notice_failed_at`, `api_note_proof_notice`, só pelo servidor); "Valendo" exige o grupo do Telegram; recebedor desativado com Pix pendente é avisado na tela. Contrato com 107 verificações.
- Conferido na tela com banco local e empresa inventada (dados removidos depois). A chamada completa com uma chave de verdade ainda não foi feita. Nada em produção.

### Baixa automática por comprovante de Pix, fase 1: regra no banco, ainda não publicada (03/12/2026)
- Adicionado (desenho v2 aprovado pelo dono): ligação recebedor do Pix → fornecedor, registro de comprovantes usados, regra que só baixa quando há exatamente uma conta aberta, manual, de mesmo valor, vencida ou a vencer em 10 dias; dúvida só é resolvida por pessoa logada; começa em modo ensaio (não grava nada).
- Segurança: chave com escopo `proofs.write`, que não pode ser combinado com outro; entradas só pelo servidor; CPF no nome do recebedor não é gravado.
- Migration `20261204000000_fin_payment_proofs_v1` **não aplicada em produção**; contrato `tests/security/fin-payment-proofs-contract.sql` (101 verificações). Faltam telas, entrada da API, aviso no Telegram e o programa do Gmail (fases 2 a 4).

### Testes de segurança antigos que falhavam (03/12/2026)
- Corrigido (só testes, sem migration): o inventário de funções privilegiadas passa a conhecer a única exceção, o link de cadastro de vendedor (ADR-0072), pela assinatura exata e exigindo a conferência do token; o contrato do financeiro usa o fuso de São Paulo (falhava entre 21h e meia-noite).

### Busca na Bevicred: só tabelas da Bevicred (03/12/2026)
- Corrigido (dono, primeira busca real na Bevicred): a lista de tabelas de um contrato vindo da Bevicred misturava as tabelas do mesmo banco de outra promotora (mesmo código do banco, comissão diferente). Agora a busca oferece, escolhe sozinha e lembra apenas tabelas da promotora Bevicred; a planilha da Efetiva Mais continua só com as da Efetivamais. A associação "nome da Bevicred -> tabela do Corban" segue como antes: escolhida uma vez, os próximos contratos com o mesmo nome entram direto. Sem mudança no banco.
- Registro (ajustes de cadastro em produção, 01-02/12, aprovados pelo dono, sem PR): tabelas Hope atualizadas pela planilha da promotora; tabelas Daycoval da Bevicred atualizadas pela planilha Bevicred de 19/11 (versões novas, tabelas criadas e arquivadas); um vendedor interno para os contratos da campanha de WhatsApp; um contrato antigo conciliado (recebimento e repasse); credencial Bevicred da Smart cadastrada pelo dono.

### Contratos mais rápido: regras de visibilidade calculadas uma vez (03/12/2026)
- Corrigido (dono: segunda etapa da velocidade de Contratos): quem vê só os próprios contratos, a equipe ou a filial também passou a ter as regras calculadas uma vez por consulta. Mesmas regras, nada foi aberto. Migration `20261203131140_proposal_visibility_scoped_fast_path_v1` (ADR-0076); contrato `tests/security/proposal-visibility-scoped-fast-path-contract.sql` 212/212. Local, 264 contratos / 3.738 linhas: supervisor de equipe 0,8-7,7 s -> 0,05 s; Financeiro com escopo filial 0,6-16 s -> 0,18 s; vendedor 0,2-0,3 s -> 0,05 s. Aplicada em produção em 03/12 como 20261203131140 (md5 conferido); produção: 4 usuários de escopo próprio e 1 admin veem exatamente os mesmos contratos de antes, consulta de vendedor da Smart (51 contratos) em 16 ms.
- Corrigido (dono: Contratos demorava ~3,7 s para abrir): as regras de quem vê cada contrato, etapa da esteira, cálculo e linha de comissão eram conferidas linha a linha, milhares de vezes por clique. Agora o banco calcula uma vez por consulta em quais empresas o usuário é membro, vê tudo ou vê o financeiro; quem vê só os próprios contratos, a equipe ou a filial continua com a checagem completa. Mesmas regras, nada foi aberto. Migration `20261203052153_proposal_visibility_fast_path_v1` (ADR-0075); contrato `tests/security/proposal-visibility-fast-path-contract.sql` 104/104. Aplicada em produção em 03/12/2026 (md5 conferido). Em produção: página Contratos de ~3,7 s para ~0,7 s; consulta da lista 3,24 s -> 0,28 s.
- Corrigido: o teste `contract-pipeline-lists-contract.sql` falhava às vezes (contratos criados no mesmo instante, desempate pelo id); agora confere a ordem real.

### Assistente: ajustes do primeiro teste real e páginas mais rápidas ao clicar (02/12/2026)
- Corrigido (teste do dono em produção): no celular a barra de baixo cobria o campo de digitar do assistente; a janela agora abre por cima de tudo. As respostas não mostram mais asteriscos de Markdown. O assistente recebe a data de hoje (horário de Brasília), então "este mês" e "hoje" filtram certo. A regra do assistente agora proíbe afirmar o que a consulta não trouxe (ele tinha dito "aguardando retorno do banco" sem esse dado).
- Adicionado: consulta "resumo financeiro" do período, com os mesmos números da Visão geral (contratos pagos, produção, comissão prevista, comissão recebida dos bancos no período e, por banco, prevista e falta receber). Exige permissão financeira; margem e repasse de vendedores ficam de fora.
- Corrigido (dono): em Contratos, o menu da setinha das últimas linhas abria para baixo, cortado pela tabela; agora flutua por cima da página e abre para cima quando não há espaço embaixo.
- Alterado (lentidão relatada pelo dono: 0,6 a 1,5 s sem nenhum sinal depois do clique): toda tela do app mostra na hora um esqueleto de "carregando" enquanto o servidor prepara a página; o menu também passa a buscar esse esqueleto antes. No menu lateral, a checagem de administrador da plataforma e a do assistente correm juntas.

### Assistente de IA só para a equipe da empresa (02/12/2026)
- Alterado (pedido do dono): só administrador, gerente e supervisor podem usar o assistente. Vendedores e corretores externos (papel "agent") saem da lista em Configuração > Assistente de IA e o banco recusa liberá-los; quem passar a vendedor perde o acesso na hora. Vale o papel do acesso à empresa: gerente que também tem cadastro de vendedor continua usando. Migration `20261203013512_ai_assistant_staff_only_v1` (aplicada em produção 02/12/2026, md5 conferido); contrato `tests/security/ai-assistant-contract.sql` 55/55.
- Corrigido: os campos de limite em Configuração > Assistente de IA aceitavam só até 9.999 créditos; o padrão da empresa (20.000) dava erro ao salvar. Agora aceitam até 50.000.

### Assistente de IA, etapa 1: só consulta, liberado por usuário, com limite de créditos (02/12/2026)
- Adicionado (dono aprovou a imagem, a liberação pelo administrador e o limite já na etapa 1; ADR-0074): botão "Assistente" no topo das telas, com janela lateral que responde perguntas sobre contratos, o que falta receber dos bancos, contratos parados e a comissão do próprio vendedor no mês. Cada pessoa só vê o que já pode ver no sistema. Configuração > Assistente de IA: liga a empresa, teto mensal da empresa e, por usuário, "Pode usar" e limite mensal (desligado por padrão, inclusive para o administrador). Crédito separado no banco antes de cada chamada à IA e acertado pelo consumo real; falha no meio conta a reserva até ser conferida. Modelo Claude Haiku 5.5 (escolha do dono pelo custo: cerca de US$ 0,0013 por pergunta); 1 crédito = US$ 0,001; padrão de 20.000 créditos (US$ 20) por empresa e 500 (US$ 0,50) por usuário no mês.
- Segurança: empresa sempre definida pelo servidor; CPF, telefone e anotações não vão para a IA; CPF e telefone digitados são mascarados; links só como botões do sistema; consumo imutável.
- Migration `20261203003522_ai_assistant_v1` (aplicada em produção 02/12/2026, md5 conferido); contrato `tests/security/ai-assistant-contract.sql` (41 verificações) e `tests/security/ai-assistant-concurrency.sh` (pedidos simultâneos: um vencedor); unitários 333/333. Conferido na tela local com uma IA falsa (`tests/fixtures/fake-anthropic.mjs`, só fora de produção) e o banco local.

### Recebimentos: Bônus baixado antes do À vista cheio não conta duas vezes (29/11/2026)
- Corrigido (revisão independente do Codex, somente leitura; correção aprovada pelo dono): quando o Bônus de um contrato já foi baixado, um recebimento À vista com o valor cheio (À vista + Bônus) agora fica "Duplicado" e não entra na baixa. Antes ele entrava como "ok" e o Bônus contava duas vezes na receita e no crédito do vendedor. O À vista sem o Bônus continua aceito; a ordem inversa já era protegida. Estorno maior que o recebido continua aceito como divergente (decisão do dono). Migration `20261130045837_bonus_before_full_upfront_v1`; teste `tests/security/bonus-before-full-upfront-contract.sql`.

### Esteira: produto de cartão só oferece tabela de cartão (13/11/2026)
- Corrigido (dono, tela da M.S.: contrato do "CARTAO BENEFICIO SAQUE GOV. SP" de 11x escolhido sozinho para "Consig. Pub I — Empréstimo", a única tabela do convênio que cobria o prazo): na importação de contratos pelo PDF da Valor, um produto de cartão só oferece tabelas com "Cartão" no nome e um produto de empréstimo só as outras. Produto sem uma das duas palavras continua oferecendo todas. Sem migration.

### Financeiro: baixa do Bônus separada do à vista (13/11/2026)
- Adicionado (dono aprovou a imagem; parte do vendedor no Bônus: "A, só quando o bônus for recebido"; ADR-0073): tipo de relatório "Bônus" na importação de recebimento e no lançamento manual. O à vista passa a ser conferido sem o Bônus (Valor paga até 6% à vista); o relatório de bônus é conferido com a soma de Bônus 1/2/3. Importar os dois PDFs juntos como à vista continua aceito (valor com o Bônus). A parte do vendedor, supervisor e gerente no Bônus é creditada quando o Bônus é recebido e conciliado; contratos já creditados ficam como estão.
- Migration `20261113203302_bonus_receipt_apart_v1` (funções partem das versões em produção, md5 conferido). Teste de contrato `tests/security/bonus-receipt-apart-contract.sql` (30 verificações).

### Esteira: contratos pelo PDF da Valor com vários produtos (13/11/2026)
- Alterado (relatórios reais da M.S. CONSULTORIA e da Credimps; dono aprovou a imagem): o relatório de comissão da Valor pode ter vários produtos (um bloco por produto: linha do produto, títulos, contratos, "TOTAL PRODUTO"; o bloco pode continuar na página seguinte). Cada contrato fica no produto do seu bloco. O produto só sugere o convênio (quando exatamente um convênio da empresa bate: Roraima, Goiás, Duque de Caxias, Gov. SP, Rio Branco, Manaus, ...); a pessoa confirma ou troca, e escolhe a tabela de cada contrato entre as do convênio que servem (tipo e prazo), com "Aplicar a todas" por produto. Antes só "CONSIG. EMPRESTIMO RIO BRANCO I", um produto por PDF.
- Corrigido: o número da página ("Pag.: 1") grudava na última célula da página, no PDF de contratos e no de recebimento.
- Sem migration.

### Tabelas: desativar e reativar (13/11/2026)
- Adicionado (dono: "não vi a opção de desativar"; aprovou a imagem): na lista de Tabelas, caixas para marcar várias e "Desativar N tabela(s)" (ou "Reativar", no filtro Inativas), com "Marcar todas desta página"; na página da tabela, botão "Desativar tabela" / "Reativar tabela". Tabela inativa não aparece para novas propostas e simulações (`proposal_catalog` e simulador já filtram ativas); versões, linhas, propostas e contratos ficam iguais. Sem migration (RLS de update já existente).
- Produção, com OK do dono (13/11): M.S. CONSULTORIA — 64 tabelas antigas da Valor arquivadas (sem proposta ligada); regra do grupo Venda Loja v2 = coluna do próprio grupo 100% em À vista e Bônus (a v1 pagava 10% do à vista da empresa e mostrava 0,6% em vez de 0,5%).

### Tabelas: imposto na importação do PDF da Valor (13/11/2026)
- Corrigido (dono: "não descontando imposto"; M.S. paga 6%): o PDF da Valor não traz imposto e as tabelas entravam com 0%. A importação do PDF ganhou o campo obrigatório "Imposto (%)" (0 a 100, até 2 casas; 0 se não paga), gravado em todas as linhas das tabelas daquela importação. Tabelas já importadas sem imposto: importar o PDF de novo com o imposto (versão nova; a anterior fica no histórico). Sem migration.

### Tabelas: PDF da Valor em vários convênios (13/11/2026)
- Alterado (dono: "essa tabela serve para todos convênios"; aprovou marcar só onde a Valor libera a venda): na importação do PDF "Prazos e Comissões" da Valor, os produtos sem convênio no PDF ganham caixas para marcar vários convênios de uma vez; cada produto vira uma tabela em cada convênio marcado. Cada produto também pode ter os seus convênios trocados em "Alterar". Sem migration.

### Tabelas: importar o PDF "Prazos e Comissões" da Valor (13/11/2026)
- Adicionado (pedido da M.S. CONSULTORIA; dono aprovou a imagem): a Importação inteligente lê o PDF "Prazos e Comissões" da Valor Financiamentos (um quadro "Parcelas × Comissão" por produto). Leitor determinístico (`lib/imports/valor-prazos.ts`): qualquer linha fora do formato recusa o arquivo inteiro.
- Regra do dono para a Valor: À vista = até 6%, Bônus = o que passar de 6% (aritmética em centésimos inteiros). Tipo de contrato Novo; níveis Efetivo I–IV de Goiás viram tabelas separadas.
- Convênio de cada produto escolhido entre os convênios ativos da empresa; Goiás, Governo de SP, Duque de Caxias e SIAPE vêm sugeridos (só quando há exatamente um convênio que bate). Banco: o único banco "Valor" da empresa, ou escolhido. Grava pelo mesmo caminho da importação (rascunho/versão nova), sem migration.

### Plataforma: página organizada em abas (13/11/2026)
- Alterado (dono: "que layout mais bagunçado"; aprovou a imagem): `/platform` ganhou as abas Empresas (abre primeiro), Cobrança, Melhorias (com o número de pedidos abertos) e Documentos e termos. Mesmas funções, uma por aba.
- Empresas: tabela com CNPJ formatado, situação, mensalidade (valor, dia e última mensalidade) e módulos ligados. "Abrir" mostra a mensalidade e os módulos daquela empresa. O formulário de nova empresa só aparece pelo botão "+ Nova empresa", com Cancelar.
- Cada ação volta para a aba (e empresa) de onde foi enviada (campos ocultos `aba`/`empresa`, validados; senão a aba própria da ação). Sem mudança de banco.

### Contratos: lista mais rápida (10/11/2026)
- Alterado (dono: "pode fazer a melhoria de velocidade"): os totais de repasse da lista de Contratos (`contract_payout_totals`) calculavam a situação do repasse chamando `private.contract_credit_state` contrato por contrato, e cada chamada era planejada de novo (~1,3 ms por contrato). Agora as mesmas expressões rodam numa única consulta. Medido em produção (cópia temporária, transação desfeita): 0,30 s → 0,07 s, resultado idêntico para os 169 contratos.
- `private.contract_credit_state` não muda. Os testes `manual-commission-zero-contract.sql` e `gratification-receipt-apart-contract.sql` ganharam uma conferência: totais e `contract_credit_state` precisam dizer o mesmo para todo contrato.
- Migration `20261111000810_payout_totals_set_based_v1` aplicada em produção com OK do dono.

### Contratos: tela para alterar e zerar a comissão recebida (10/11/2026)
- Adicionado (pedido do dono: "não vi uma tela de altera a comissão recebida"): na janela Comissão do contrato, o quadro "O que a empresa recebe do banco neste contrato" lista cada comissão (À vista, Diferido, Gratificação...) com o valor, de onde vem (tabela ou lançada à mão, com o motivo) e os botões Alterar, Zerar e Voltar à tabela; "+ Lançar outra comissão" para o que a tabela não tem. Substitui o item escondido "Comissão recebida lançada à mão".
- Página do contrato: botão "Alterar comissão recebida" no quadro Comissão (Administrador), abre a mesma janela.
- Quando o vendedor recebe mais do que a empresa passaria a receber, a mensagem diz para alterar primeiro o repasse do vendedor.
- Só tela; sem mudança no banco. Testado no ambiente local (zerar recusado com a mensagem nova, alterar para R$ 800,00, botão da página do contrato); dados de teste apagados.

### Contratos: comissão zerada não espera o banco (10/11/2026)
- Corrigido: o contrato 2756344, zerado (empresa recebe R$ 0), ficava em "aguardando comissão do banco" para sempre. Agora, quando o cálculo não recebe nada, o passo do banco é pulado e o contrato fica "concluído · sem repasse". Contrato que recebe algo continua esperando o banco.
- Migration `20261110205134_zero_commission_skips_bank_v1` (só `private.contract_credit_state`; aplicada em produção 10/11 com OK do dono; md5 igual ao arquivo). Em produção só o 2756344 mudou. Teste `tests/security/manual-commission-zero-contract.sql` 16/16.

### Contratos: comissão zerada conta como calculada (10/11/2026)
- Corrigido: depois de zerar a comissão do contrato 2756344, a lista mostrava "Comissão não calculada". O cálculo rodava, mas um componente com R$ 0 não gravava linhas, e a lista lê "calculada" pelas linhas. Agora um componente zerado à mão grava suas linhas com R$ 0,00.
- Migration `20261110194928_manual_commission_zero_lines_v1` (só `private.contract_commission_core`; aplicada em produção 10/11 com OK do dono; md5 igual ao arquivo). Teste `tests/security/manual-commission-zero-contract.sql` 13/13.
- O contrato 2756344 precisa ser recalculado uma vez (lançar o 0 de novo ou "Tentar de novo").

### Contratos: zerar a comissão recebida (10/11/2026)

- Corrigido: em "Comissão recebida lançada à mão", digitar 0 era recusado, e o 0 guardado significava "remover, voltar à tabela", então não havia como zerar o que a empresa recebe num contrato (pedido do dono, contrato 2756344). Nova marca `zeroed` em `proposal_manual_components` (linhas antigas não mudam de sentido); 0 em R$ ou % grava R$ 0 marcado e o cálculo dá R$ 0 recebido; "Remover" continua voltando à tabela. Se a parte do vendedor ficar maior que o recebido, nada é gravado. Histórico: "Comissão recebida (...) zerada à mão". Migration `20261110170907_manual_commission_zero_v1` (aplicada em produção 10/11 com OK do dono). Contrato novo `manual-commission-zero-contract.sql` 12/12; `manual-received-commission-contract.sql` 16/16; unitários 311/311.

### Contratos: filtro Banco voltou a carregar (09/11/2026)

- Corrigido: filtrar Contratos por banco (ex.: PROSESP) dava "Não foi possível carregar os contratos agora" (tempo limite do banco de dados). A função `contract_list` passa a calcular uma vez só os totais de repasse e as linhas de comissão (CTEs MATERIALIZED), sem mudar o resultado. Migration `20261109203411_contract_list_materialized_v1` (aplicada em produção 09/11 com OK do dono). Conferido em produção numa cópia temporária desfeita: PROSESP 73 contratos em ~2 s. Contrato `contract-pipeline-lists-contract.sql` 22/22.

### Clientes abre só com a busca (08/11/2026)

- Alterado: a aba Clientes não lista mais os clientes ao abrir (pedido do dono 08/11, imagem aprovada, sem filtros). Mostra só "Novo cliente" e a busca por nome, CPF ou telefone; os clientes aparecem só depois de procurar, em ordem alfabética, e o CPF completo abre a ficha direto. Sem migration.

### Cor e logo de cada empresa (07/11/2026)
- **O que muda:** em Configurações > Aparência, o administrador da empresa escolhe a cor principal, a cor de destaque e o logo. Toda a equipe da empresa vê essas cores no sistema, e o logo aparece no topo do menu. "Voltar às cores do Corban" desfaz as cores.
- **Banco de dados:** migration `20261107203756_org_branding_v1`. Ela acrescenta `organizations.brand_color`, `accent_color` e `logo_path`, com checagem de formato (#rrggbb, e o logo só dentro da pasta da própria empresa). Cria o bucket público `org-branding`: só PNG, JPG ou WebP, até 1 MB.
- **Permissões:** só o administrador ativo da empresa envia o logo, e só para a pasta dela. Não há como alterar ou apagar um arquivo enviado. A RPC `set_org_branding` é SECURITY DEFINER, com search_path vazio, e só aceita o administrador ativo da empresa.
- **Segurança:** o tipo do logo é decidido pelos bytes do arquivo, então SVG não passa. Só cores válidas chegam ao CSS, o que impede injetar código.
- **Testes:** contrato `tests/security/org-branding-contract.sql` 14/14; unitários 311/311.

### Visual "cores da empresa" e Visão geral com gráficos (07/11/2026)
- **Origem:** o dono não gostou do visual em cinza e verde-petróleo (cara de IA) nem do teste em preto e amarelo (PR #211 fechado). Entre 3 maquetes coloridas, escolheu a de azul e laranja, nas cores da Smart.
- **Cores:** a cor principal (`--brand`) e a de destaque (`--accent`) passam a ser variáveis. As versões clara, forte e as dos gráficos (`--chart-1..5`) são derivadas delas. O padrão é azul #0b5fa8 com laranja #f57c00. O fundo virou cinza frio #f3f5f9. O vermelho fica só para atraso e o âmbar para atenção.
- **Fonte:** Manrope no lugar da IBM Plex.
- **Menu:** o menu lateral ficou só com texto, e o item atual aparece com fundo claro e uma barra à esquerda. A barra de baixo do celular mantém os ícones.
- **Visão geral:**
  - 4 pendências com botão de ação no topo.
  - Produção do período em linha acumulada, com uma barra por dia.
  - Rosca da comissão por banco.
  - Meio círculo do recebimento, dividido por banco.
  - Resultado em degraus, da comissão prevista até "Fica na empresa".
  - Esteira em barra colorida por etapa, com os atrasados.
  - Parados há mais tempo.
  - Vendedores com barra de participação.
  - Bancos com a cor de cada um.
- **Gráficos:** em SVG desenhado no servidor (`src/app/app/dashboard-charts.tsx`), sem biblioteca. O número decimal serve só para o desenho; todo valor em texto vem da aritmética exata.
- **Sem migration:** cada empresa ainda não escolhe a própria cor e o próprio logo; isso fica para o próximo PR, que precisa de migration.

### Visão geral redesenhada, direção "Demonstrativo" (07/11/2026)
- Alterado: a Visão geral do dono deixa de ser 4 caixas iguais. Pendências no topo como frases com valor e ação (Cobrar, Pagar, Conferir); "Resultado do período" como conta que fecha (produção paga, comissão prevista, impostos e comissões de supervisão/gerência, repasse, fica na empresa) com a comparação do período anterior; "Esteira agora" com quantidade, valor e atrasados por etapa; recebimento dos bancos com quanto falta; "Parados há mais tempo" (os 6 contratos além do prazo mais antigos); produção por dia; vendedores e bancos em tabela. Empresa sem dados vê o passo a passo (importar planilha, cadastrar vendedor).
- Alterado: paleta clara do sistema em cinzas frios (fundo #f4f5f7, linhas #e2e5e9, texto #15191e) no lugar do creme; a cor de cada empresa continua igual.
- Sem migration e sem cálculo novo de dinheiro: tudo vem de `owner_dashboard` e `pipeline_case_list` (texto numérico, aritmética exata); a única linha derivada é impostos e comissões = comissão prevista − repasse − fica na empresa, nos mesmos termos da margem.

### Plataforma > Cobrança: valor com ponto e primeiro mês no passado (06/11/2026)
- Corrigido: "399.90" no valor da assinatura era gravado como R$ 39.990,00; agora usa `parseMoneyInput` ("399,90", "399.90", "1.234,56"), mostra "R$ X por mês" ao digitar e pede confirmação antes de salvar.
- Corrigido: assinatura nova com primeiro mês anterior ao mês atual criava mensalidades já vencidas e bloqueava a empresa na hora. O banco recusa (`platform_set_subscription`, migration `20261107043855_billing_starts_on_guard_v1`); assinatura existente mantém o primeiro mês que já tem, só não volta para antes. A tela começa no mês atual e explica o motivo.
- Corrigido: usuário comum que abre /platform vê "Sem acesso" em vez de ir para o login.
### Segurança do link de cadastro de vendedor (06/11/2026)
- Segurança: um segundo envio com CPF/CNPJ que já está em análise na empresa é recusado ("Já existe um cadastro em análise para este CPF. Fale com a empresa.") e não troca mais os dados (nem PIX/banco) do primeiro pedido.
- Segurança: no máximo 20 envios por link por hora (era 30); o teto de 200 pedidos em análise por empresa continua. Nova função `seller_signup_reject_many` (recusa em lote, só admin/gerente da empresa).
- Alterado: "Recusar" pede confirmação; "Recusar selecionados" com "Marcar todos"; lista "Recusados nos últimos 30 dias" com nome, CPF, quem recusou e quando (os dados enviados continuam apagados na recusa).
- Corrigido: o aviso do topo (ex.: "Cadastro recusado") não aparece mais na próxima tela; abrir "Ver e aprovar" de um pedido já decidido mostra "Este pedido já foi decidido" em vez de um "Novo vendedor" em branco.
- Migration `20261107043841_seller_signup_hardening_v1` aplicada em produção em 07/11 antes do merge.
### Importar contratos e validação de documentos: travas de permissão (06/11/2026)
- Segurança: Esteira > Importar contratos exige também "Editar propostas" (Vendedor e Corretor externo não abrem a tela, a ação nem o modelo). A busca na Bevicred (produção da empresa toda) e o vínculo "código do parceiro → vendedor" ficam só para Administrador, Gerente ou papel com escopo "toda a empresa", conferidos no servidor antes de usar a chave de serviço.
- Segurança: migration `20261107043958_document_validation_role_guard_v1` (aplicada em produção em 07/11 antes do merge): item do checklist de documentos sempre nasce "faltando" (ninguém cria já validado ou dispensado pela API); motivo e aprovador da dispensa não mudam depois; usuário sem papel de Supervisor ou acima é recusado mesmo sem vínculo ativo. Contrato `tests/security/document-validation-role-contract.sql`.
### Menu, navegação e páginas de erro (06/11/2026)
- Alterado: menu do computador na ordem do dinheiro: Hoje · Visão geral · Clientes · Vendas · Esteira · Contratos · Financeiro · Repasse · Metas · Cadastros · Relatórios · Configurações. "Dashboard" passa a se chamar "Visão geral". Barra do celular: Hoje · Esteira · Contratos · Repasse · Mais (Vendas e Clientes só ocupam lugar se um módulo estiver desligado).
- Adicionado: Central de atenção (supervisor ou acima) e Operação (módulo Esteira) dentro de Hoje; Mensalidade (administrador) e Plataforma (administrador da plataforma) no rodapé do menu.
- Corrigido: Visão geral não contradiz mais a tela Hoje: o quadro passa a se chamar "Dinheiro e contratos" e tem link "Ver todos os alertas".
- Corrigido: página de erro legível no tema claro e sem prometer que nada foi alterado; página 404 e de erro geral em português, também fora de /app; /organizacao com uma empresa só vai direto para /app; Operação pede confirmação antes de "Rejeitado" e "Cancelar". Sem mudança no banco.
### Auditoria: Financeiro, Vendas e Vendedores (06/11/2026)
- Corrigido: Conciliação por contrato filtra o período no banco, tem páginas e linha de totais (antes buscava os 5.000 últimos recebimentos e filtrava na memória).
- Adicionado: Financeiro > "A receber dos bancos": todos os contratos pagos sem recebimento à vista, com o valor esperado e filtro por banco; marcar vários e registrar numa confirmação só (se um falhar, nenhum é gravado). Os números da home do Financeiro abrem a lista completa.
- Corrigido: novo lançamento do financeiro da empresa mantém o que foi digitado quando dá erro; valor zero tem mensagem própria. Período com "Até" antes de "De" no relatório de comissões por vendedor é avisado no formulário. Somas de dinheiro em centavos (financeiro da empresa, DRE, extrato, contas, Metas). Tabelas do Financeiro e de Metas rolam no celular.
- Corrigido: quadro de Vendas busca cada coluna no banco (mais urgentes e mais novos primeiro) com contagens reais; lead manual com CPF já aberto abre o lead existente; aviso "Lead registrado" não aparece mais duas vezes; "Novo lead" no topo.
- Adicionado: busca (nome, código ou CPF/CNPJ, sem CPF na URL) e páginas na lista de vendedores; e-mails da equipe buscados numa chamada só.
- Alterado: confirmação antes de Revogar chave de API (agora com mensagem de sucesso ou erro), Trocar link, Desativar acesso, Inativar vendedor e Recusar cadastro.
- Migration `20261107044307_finance_crm_queues_v1` (aplicada em produção em 07/11 antes do merge).
### Datas e horas no horário de Brasília (06/11/2026)
- Corrigido: "hoje", "este mês" e "este ano" das telas vêm do horário de Brasília (`src/lib/dates.ts`), não do relógio do servidor (UTC na Vercel). Depois das 21h, "Fechar período até" e "Marcar pago" não abrem mais em amanhã (o banco recusava), Metas não abre no mês seguinte e o fluxo de caixa não abre no ano seguinte.
- Corrigido: horários da ficha do contrato, Esteira, Hoje, Operação, Atenção, Equipe, Validação, Portal e outras telas saem no horário de Brasília (antes: fuso do servidor, 3 horas adiantado em produção).
- Sem migration (as funções do banco já usam o fuso de São Paulo; contrato `sao-paulo-today` confere).

### Contratos de cada pagamento de vendedor (06/11/2026)
- Adicionado: "Ver contratos" em cada linha de Repasses (conta da pessoa e tela do repasse), também para "Pagar agora" e "Marcar pago" fora de lote: página com os contratos (ADE, cliente, banco · convênio · produto, liberado, pago ao cliente, comissão, link) e a composição: Soma dos contratos + outros lançamentos (vale, bônus, desconto, saldo anterior, desconto do negativo, negativo que passa para o próximo) = Total pago. Diferença aparece em vermelho, nunca escondida.
- Adicionado: "ver contratos" em cada linha de "Pagar vendedores" e no botão "Pagar" da conta da pessoa, antes de pagar (mesmo valor que será gravado).
- Alterado: impressos (lote, pessoa, vendedores) e Excel do lote separam "Soma dos contratos", "Outros lançamentos" (listados) e "Total pago".
- Migration `20261107044136_payout_breakdown_v1` (aplicada em produção em 07/11 antes do merge): `payout_breakdown`, `payout_pay_preview`; `payout_batch_detail` e `payout_account_report` trazem a composição. Contrato `tests/security/payout-breakdown-contract.sql`.

### Pagamento seguro do repasse (06/11/2026)
- Corrigido: "Pagar" na conta da pessoa mostrava o saldo, mas o banco pagava outro valor (repasse em aberto, limite do negativo ou disponível hoje). Agora mostra o valor exato que será gravado, pede confirmação e o banco recusa se o valor mudou.
- Corrigido: "Pagar vendedores" abre sem ninguém marcado; "Marcar todos" não marca quem não tem chave PIX nem conta (e avisa quem ficou de fora); a confirmação mostra quantidade e total.
- Corrigido: confirmar o lote é uma operação só, tudo ou nada, com a conta bancária gravada junto; se um valor mudou, nada é registrado e a tela diz quem. "Marcar pago" ganhou o campo da conta bancária e confirmação; falha ao gravar a conta não passa mais em silêncio.
- Corrigido: total do lote (lista, detalhe e Excel) conta só os pagamentos feitos, como o impresso; desfeitos aparecem à parte.
- Migration `20261107043940_payout_safe_payment_v1` (aplicada em produção em 07/11 antes do merge).
### Esteira e Contratos para o uso diário com base grande (06/11/2026)
- Corrigido: a Esteira lia só os 500 casos mais antigos (inclusive fechados); agora busca no banco os abertos (Kanban: mais os fechados dos últimos 7 dias), mais novos primeiro, com contadores das abas calculados no banco e aviso "Mostrando X de Y" quando passa de 500. Sem lista de ids na URL (E6).
- Corrigido: totais de comissão de Contratos (Empresa recebe, Vendedores recebem, Margem, Ganho) somados no banco em numeric, sem o teto silencioso de 50.000 linhas (G3). Filtros e páginas também no banco: cada clique lê só a página e os totais.
- Adicionado: busca sem acento por nome e ADE em Contratos e na Esteira (CPF pela busca já existente, sem ir para a URL) e no nome em Clientes; filtro por vendedor na Esteira; nome do cliente abre o contrato; "Mover etapa" no menu da linha de Contratos; filtros recolhidos e lista em cartões no celular.
- Corrigido: mover para Pendência, Recusada ou Cancelada pede o motivo (vai para o histórico da etapa); Recusada e Cancelada pedem confirmação (E7). Nova proposta recusa prazo fora da tabela e mostra os prazos aceitos (E2).
- Migration `20261107044229_contract_pipeline_lists_v1` (funções `pipeline_case_list` e `contract_list`, security invoker; coluna gerada `clients.search_name`). Migration aplicada em produção em 07/11 antes do merge. Depende do PR #204.

### Vendas, Esteira e Contratos com a mesma situação e a venda fechada com vendedor (06/11/2026)
- Corrigido: um único dicionário de situações (`src/lib/contractStatus.ts`) para Esteira, Contratos, ficha do contrato, histórico, cliente, lead, painel do vendedor e Operacional. O contrato que está na Esteira mostra a etapa dela (mesmo nome); "Paga (confirmada por evidência)" só quando veio de arquivo do banco (importação ou relatório de comissão); à mão é "Paga".
- Corrigido: filtro "Situação" de Contratos com cada situação uma vez (sem "Em digitação" duplicado) e todas encontram contratos ("Aguardando digitação" e "Pendência" agora acham pela etapa da Esteira).
- Corrigido: "Venda fechada" no lead leva o vendedor (do dono do lead, senão de quem fecha; sem nenhum, a tela pede) e a comissão é calculada. A proposta guarda o lead de origem e o lead acompanha só essa proposta. Migration `20261107044031_lead_proposal_link_v1` (coluna `proposals_v2.origin_lead_id`, função `close_lead_sale`, gatilho `leads_follow_proposal`). Migration aplicada em produção em 07/11 antes do merge.
- Adicionado: em "Antes da fila" e na ficha, a proposta parada por falta de lista de documentos diz o motivo e leva a Cadastros › Documentos por banco. Ficha do contrato com links para o cliente, o lead e a conta de Repasse do vendedor (só para quem vê Repasse).

### Filtro por prazo em Cadastros > Tabelas (06/11/2026)
- Adicionado: filtro "Prazo (meses)" na pesquisa de tabelas: mostra as tabelas que têm alguma linha cujo prazo (mínimo a máximo) inclui o número digitado; vale junto com os outros filtros, na exportação e na "Nova pesquisa". Nova coluna "Prazos" com a faixa da versão mostrada. Sem mudança no banco.

### Busca sem acento em Contas a pagar e receber (05/11/2026)
- Alterado: o campo "Buscar" ignora acentos e maiúsculas ("ficticia" acha "Fictícia", "GRAFICA SAO" acha "Gráfica São João"). Migration `20261106035526_fin_entries_search_text_v1`: função `fold_text` (imutável, sem extensão) e coluna gerada `fin_entries.search_text` com descrição, fornecedor/cliente e documento já sem acento; nenhum valor financeiro ou evento é alterado.

### Busca em Contas a pagar e receber (05/11/2026)
- Adicionado: campo "Buscar" na lista de Contas a pagar e receber: procura na descrição, no fornecedor/cliente, no documento e no valor ("5000", "5.000" ou "5.000,00"), dentro da aba aberta e dos outros filtros. Sem mudança no banco.

### Link de cadastro de vendedor por grupo (05/11/2026)
- Adicionado: Cadastros > Vendedores > "Links de cadastro": um link por grupo de vendedores (Corretor, Afiliado...), com Copiar, Desligar/Ligar e Trocar link.
- Adicionado: página pública `/cadastro/<token>`, sem login, com o mesmo formulário do vendedor (dados básicos, contato, endereço, Pix/conta e contatos), sem grupo, filial nem regras de pagamento; o grupo vem do link.
- Adicionado: fila "Aguardando aprovação" na lista de vendedores; "Ver e aprovar" abre o cadastro preenchido e "Aprovar e cadastrar" cria o vendedor; "Recusar" apaga os dados enviados. Migration `20261105204708_seller_signup_links_v1` (ADR-0072).
- Segurança: limite de 30 envios por hora por link e 200 em espera por empresa; o mesmo CPF/CNPJ em espera é substituído; campo invisível contra robôs; a página não diz se o documento já é vendedor.
- Segurança: a tabela de comprovantes do financeiro perde as permissões padrão de visitante e de escrita (já bloqueadas pela RLS).

### Fluxo de caixa com saldo inicial e vencidos antigos (04/11/2026)
- Corrigido: o "Acumulado realizado" começava em zero; agora parte do saldo das contas bancárias em 01/01 (linha "Saldo em 01/01", só com todas as filiais).
- Corrigido: contas em aberto vencidas em anos anteriores sumiam da previsão; agora aparecem na linha "Vencidos antes de AAAA".
- Adicionado: coluna "Saldo previsto" (saldo inicial + realizado + o que falta receber e pagar). Migration `20261105030043_fin_cash_flow_opening_v1` (ADR-0071), só leitura.

### Juros, desconto, pagamento parcial e comprovante (04/11/2026)
- Adicionado: em "Pagar"/"Receber", valor pago, juros e multa, desconto e comprovante (PDF ou imagem, opcional). O total que sai ou entra na conta é valor + juros − desconto, em centavos.
- Adicionado: pagamento parcial em lançamento manual baixa o que foi pago e deixa o restante em aberto como novo lançamento ligado, com o mesmo vencimento. Desfazer a baixa devolve o valor original e cancela o restante ainda em aberto (com o restante já pago, desfazer pede para desfazer o restante primeiro).
- Adicionado: anexar comprovante depois pelo menu "⋯"; o comprovante aparece na linha e no histórico. Arquivos em pasta privada da empresa (`fin-receipts`), sem apagar ou trocar.
- Alterado: saldo das contas, fluxo de caixa realizado, DRE e conciliação do extrato usam o valor movimentado (com juros e desconto). Migration `20261105003843_fin_settle_adjustments_v1` (ADR-0070).

### Avisos ao importar extrato (04/11/2026)
- Adicionado: antes de importar o OFX, aviso quando o número da conta do arquivo é diferente do cadastrado na conta escolhida e lista dos lançamentos que não puderam ser lidos (antes sumiam sem aviso); "Trocar arquivo ou conta" ou "Importar mesmo assim".
- Adicionado: depois de importar, quantos foram lidos, novos e já importados. Valor no formato "1,234.56" passa a ser lido; "1.234" continua de fora por ser ambíguo.

### Plano de contas e histórico das contas bancárias (04/11/2026)
- Corrigido: conta do plano com lançamentos em aberto não pode ser desativada (antes travava o pagamento deles).
- Adicionado: mudar o saldo inicial ou a data dele numa conta bancária pede motivo; cada conta tem "Histórico da conta" (criada, saldo inicial alterado com antes e depois, ativada ou desativada). Migration `20261104204438_fin_account_history_v1` (ADR-0069).

### Desfazer conciliação do extrato (04/11/2026)
- Adicionado: no Extrato bancário, a seção "Já tratadas" (últimas 100, filtro conciliadas ou ignoradas) com "Desfazer conciliação" (com motivo) e "Voltar para a conciliar".
- Ao desfazer, a linha volta para a conciliar e o lançamento volta como estava: em aberto se a conciliação o pagou, pago com a conta anterior se já estava pago, cancelado se foi criado a partir da linha. O histórico do lançamento mostra "Conciliação desfeita" com o motivo. Migration `20261104202734_fin_undo_reconciliation_v1` (ADR-0068).

### Contas a pagar e receber: alterar e nova ordem (04/11/2026)
- Adicionado: "Alterar" lançamento em aberto (valor, vencimento, descrição, fornecedor, conta do plano, filial, competência, documento) com motivo; o histórico mostra o antes e depois. Lançamento automático não muda o valor.
- Adicionado: histórico do lançamento na lista; pagar ou receber várias contas de uma vez, com o total marcado.
- Alterado: totais de vencidos e "vence hoje e em 7 dias" no topo, clicáveis; visões A pagar, A receber, Pagos e recebidos e Todos como botões com a quantidade; filtros em "Mais filtros"; na visão Todos os cancelados ficam escondidos.
- Alterado: novo lançamento começa por valor, vencimento, descrição e fornecedor (repetir, parcelar, filial, competência e documento em "Mais opções"); cada linha tem "Pagar" (data de hoje e a última conta bancária usada) e o menu "⋯".
- Alterado: abas do financeiro com o uso do dia primeiro e a configuração por último; aviso quando a lista passa de 300 linhas.

### Atalho Buscar na Bevicred (03/11/2026)
- Adicionado: botão "Buscar na Bevicred" na Esteira, para empresa com credencial, que abre a importação já buscando.
- Alterado: "Importar planilha" passa a se chamar "Importar contratos".

### Layout Efetiva Mais (04/11/2026)
- Adicionado: layout "Efetiva Mais" em Importar contratos (relatório BuscaContrato): cada linha usa o seu banco e só as tabelas da promotora Efetivamais, pelo nome ou pelo código da tabela; aparece só para empresa com a promotora cadastrada.
- Adicionado: contrato da base antiga da 2tech (já pago ao vendedor) fica de fora em qualquer layout de planilha ou PDF ("Já pago na base antiga").
- Corrigido: Hope lê a situação de "StatusProposta" (PAGO, ANDAMENTO, CANCELADO); "NÃO PAGO AO CLIENTE" não dá mais erro, e a data de pagamento só fica no contrato pago.

### Layouts de importação por empresa (04/11/2026)
- Corrigido: Importar contratos mostra só os layouts dos bancos que a empresa tem cadastrados, e o da Bevicred só com credencial; os layouts dos bancos da Smart não aparecem mais para a MAIS VALOR.

### Contratos da Bevicred pela API (03/11/2026)
- Adicionado: layout "Bevicred (API)" em Propostas > Importar contratos: busca os contratos da empresa na Bevicred (7, 15 ou 30 dias), confere linha a linha e importa; tabela e vendedor escolhidos ficam lembrados; Configuração > Bevicred lista as escolhas (Esquecer). Migration `20261104013646_bevicred_links_v1`.

### Credenciais da Bevicred por empresa (03/11/2026)
- Adicionado: Configuração > Bevicred para o administrador de qualquer empresa cadastrar uma ou mais credenciais (código de parceiro e chave da API), guardadas criptografadas no Vault; Salvar e testar, Testar e Trocar chave. Migration `20261103235839_bevicred_credentials_v1`.
- Removido: o teste de conexão só da Smart com o segredo na Vercel (`BEVICRED_PARTNER_CODE`, `BEVICRED_API_KEY`).

### Contratos do Valor Financiamento pelo PDF (03/11/2026)
- **Adicionado:** layout "Valor Financiamento (PDF)" na importação de contratos: lê o relatório de comissão do banco em PDF; em cada linha o dono escolhe a tabela (entre as que servem para o convênio, o tipo e o prazo) e o vendedor; os contratos entram como pagos na data do crédito ao cliente, sem duplicar o mesmo nº.

### Gratificação recebida à parte (03/11/2026)
- **Corrigido:** contratos com Gratificação não dão mais divergência no relatório de comissão do banco: o à vista esperado não inclui a Gratificação.
- **Adicionado:** "Registrar recebimento" do contrato tem o tipo Gratificação, comparado com o valor em vigor no contrato; Conciliação mostra a coluna Gratificação.
- **Corrigido:** contrato com Gratificação ainda não recebida não aparece mais como "concluído · sem repasse": mostra "aguardando Gratificação" na lista de contratos e na ficha; filtro "Aguardando Gratificação" em Repasse ao vendedor.
- **Adicionado:** recebimento divergente é aceito sozinho quando o valor do contrato é corrigido para o valor recebido (a aceitação fica registrada como "Aceito pelo sistema"; o recebimento não muda).
- **Alterado:** a parte do vendedor (e do supervisor e gerente) na Gratificação é creditada quando a Gratificação é recebida, mesmo depois de o vendedor já ter recebido a comissão. Contratos já creditados com a Gratificação junto continuam como estavam.

### Cobrança da mensalidade por Pix (03/11/2026)
- **Adicionado:** /platform > Cobrança: recebedor do Pix (chave, nome, cidade), assinatura por empresa (valor, dia de vencimento, carência, primeiro mês, ligada) e lista das mensalidades com "Recebido" (data) e "Estornar" (motivo). Tudo auditado.
- **Adicionado:** a mensalidade de cada mês é criada no dia do vencimento. O administrador da empresa vê o aviso no app e paga em /mensalidade com QR Code e Pix copia e cola gerados pelo Corban (sem intermediário).
- **Adicionado:** depois da carência sem pagamento, todas as telas, ações e a API (HTTP 402 `billing_blocked`) da empresa ficam bloqueadas até a confirmação. Falha na consulta nunca bloqueia; assinatura desligada não bloqueia.
- **Segurança:** tabelas fechadas para as empresas; mensalidades e recebimentos imutáveis (correção só por estorno com motivo); dados do recebedor só no banco, nunca no código.

### Simulador: escolher o banco e o prazo numa lista (30/10/2026)
- **Adicionado:** campo Banco no simulador, entre Convênio e Operação. A lista de tabelas mostra só as do banco escolhido, e "Todos os bancos" continua comparando entre bancos. O resultado também é filtrado pelo banco.
- **Alterado:** o prazo deixou de ser digitado. Agora é uma lista só com os prazos que as tabelas escolhidas têm na operação (uma linha "1 a 120" oferece todos esses meses).
- Vale também no painel de simulação do lead (Vendas). Não há mudança no banco de dados.

### Toda empresa tem a unidade Matriz (30/10/2026)
- **Corrigido:** a MAIS VALOR não conseguia cadastrar vendedor. A tela mostrava "Não foi possível concluir… avise o supervisor" e o banco recusava com `active_matrix_required`. O vendedor sem filial vai para a Matriz da empresa, mas a Matriz só tinha sido criada para as empresas existentes em 21/09, e a MAIS VALOR é de 08/10.
- Migration `20261030203710_org_matrix_branch_v1`: cria a Matriz das empresas que ainda não têm (repete o preenchimento de 21/09) e faz toda empresa nova nascer com a Matriz. Só acrescenta; nada é alterado.
- A tela de vendedor passa a explicar o motivo se ainda faltar Matriz, em vez do erro genérico.

### Tabela da Bevicred do Daycoval Gov. Acre e arquivo salvo de novo no Excel (30/10/2026)
- **Adicionado:** a importação de tabelas lê também o layout da Bevicred do Daycoval Gov. Acre. Nesse layout as colunas são só "Comissão" (Total, Vista) e "Diferido" (Total, Mensal), e o tipo vem escrito em "Forma Contrato": Novo, Refin, Portabilidade, Refin da Portabilidade e Transferência. Por decisão do dono, Transferência entra como Compra de dívida. O convênio entra como "GOV ACRE".
- **Corrigido:** a MAIS VALOR abriu a tabela no Excel e salvou como .xlsx/.csv. O sistema tratava o arquivo como planilha comum, cobrava a coluna Banco e não mostrava onde escolher o banco. Agora a tabela é reconhecida pelo cabeçalho, em qualquer formato (HTML do portal, .xlsx, .xls ou .csv do Excel), e o seletor de banco aparece.
- Um CSV salvo pelo Excel em Windows-1252 passa a ler os acentos certos. Datas que viram horário no Excel ("2026-06-16T00:00") entram como o dia.
- Conferido com o arquivo real, que não foi gravado: 43 tabelas e 1.325 linhas, com 3 tabelas a 0%. A tabela do C6 continua dando 92 tabelas.
- Qualquer linha fora do padrão continua recusando o arquivo inteiro.

### Tabela mostra o repasse dos grupos pela regra do grupo (30/10/2026)
- **Corrigido:** o dono abriu uma tabela da MAIS VALOR e só aparecia a Empresa. As abas dos grupos e o "Resumo (À Vista)" mostravam apenas o valor gravado na planilha para cada grupo, e a planilha da Bevicred não tem coluna de grupo. Agora cada grupo mostra a coluna de referência dele × o "% distribuído", como o cálculo da proposta já fazia. Exemplo: Afiliado com "Coluna Empresa, 20%" numa tabela de 10,05% mostra 2,01%.
- Na Smart nada muda, porque os grupos usam "Coluna do próprio grupo, 100%". Um grupo sem regra continua mostrando a coluna como foi digitada. A conta é feita em decimal exato, sem ponto flutuante.
- Testes: `tests/unit/table-values.test.ts` (+1). Conferido localmente: Empresa 10,05% e grupo com Coluna Empresa 20% resulta em 2,01%.

### Importar a tabela de comissão da Bevicred (30/10/2026)
- **Adicionado:** a importação de tabelas aceita a tabela de comissão do portal da Bevicred do jeito que ela é baixada: uma página HTML salva com extensão .xls, em ISO-8859-1, com duas linhas de título. O sub (ex.: MAIS VALOR no C6) não precisa converter o arquivo. Qualquer outro HTML com nome .xls continua recusado.
- **O que entra:** só o que a Bevicred paga ao sub: "Comissão Bevicred Vista" vira À vista e "Diferido Total" vira Diferido. As colunas "Comissão Banco" são o dinheiro da Bevicred e ficam de fora.
  - Conferência: "Comissão Total" precisa ser igual a Vista + Diferido, senão o arquivo é recusado.
  - Se vier "Diferido Mensal" diferente de zero ou "Forma Contrato" preenchida, o arquivo é recusado e nada se perde em silêncio.
- **De onde vem cada campo:**
  - O prazo no fim do nome (ex.: "108X") sai do nome da tabela. Prazo "1 a 108" vira faixa.
  - Uma faixa de taxa (portabilidade) fica sem taxa única.
  - "Descrição Banco" vira o código no banco, e "Data de Alteração" vira a vigência inicial.
  - Convênio e tipo de contrato saem de palavras fixas do nome: INSS; REFIN DA PORTABILIDADE, PORTABILIDADE, REFIN ou NOVO. Um nome fora dessas regras recusa o arquivo.
- **Adicionado:** o arquivo não traz o banco, então a prévia pede para escolher um banco já cadastrado. A escolha vai pelo id, lido com o acesso da empresa.
- **Alterado:** a prévia mostra os valores da empresa (ex.: 10,05%) em vez de só a contagem.
- Testes: `tests/unit/bevicred-table.test.ts` (4), com dados fictícios. Conferido com a tabela real da MAIS VALOR, só local e não versionada: 268 linhas viram 92 tabelas e 1.124 linhas de prazo, sem duplicidade e com um código de banco por tabela. Importação local de ponta a ponta em rascunho deu certo.

### Importar relatório de comissão em PDF (28/10/2026)
- **Adicionado:** Financeiro > Importar relatório lê PDF com texto (relatórios do Banco Valor), no navegador, com o mesmo leitor de tabela da importação de tabelas (sem OCR, sem adivinhar). Título com coluna de contrato e de valor; o bloco "TOTAL..." do banco fecha a tabela; cada célula vai para a coluna na ordem dos títulos (números alinhados à direita), célula longe de todo título recusa o arquivo.
- **Adicionado:** vários arquivos do mesmo pagamento de uma vez (Valor: à vista + bônus): mesmas colunas exigidas; o valor de um contrato é somado entre arquivos, em centavos; linhas do mesmo arquivo nunca se somam (duplicidade continua aparecendo). Impressão digital do lote = hash dos arquivos.
- **Alterado:** linha com valor 0,00 é pulada (não pagou nada), em vez de travar o arquivo.
- Testes: `tests/unit/receipt-pdf.test.ts` (5). Conferido com os 16 PDFs do Valor de ago–out: totais iguais aos do banco (outubro: 842,95 à vista + 682,36 bônus; o PDF do bônus diz 682,37, 1 centavo de arredondamento do banco).

### Filtro de data de Contratos no horário de Brasília (28/10/2026)
- Corrigido (dono: filtro de 01/10 a 27/10 "não bateu"): o "De/Até" de Contratos comparava o dia de cadastro em UTC; contrato cadastrado depois das 21h caía no dia seguinte. Agora usa o dia em Brasília. O filtro continua sendo por data de cadastro (a Visão geral conta por "pago ao cliente"; clicar no número dela abre Contratos filtrado por essa data).

### Publicar tabelas de uma vez (27/10/2026)
- Adicionado (dono: "outra pessoa que não tiver uma IA vai clicar 16x?"): na importação de planilha, "Publicar já ao importar" com o início da vigência (vem da coluna Vigência Inicial; desmarcado = rascunho, como antes); em Cadastros > Tabelas, com rascunhos nos filtros, faixa "Publicar todas (N)" com uma data e confirmação. Tudo ou nada: cada tabela passa pelas mesmas regras de publicar uma (administrador/gerente, só rascunho, data obrigatória e perto de hoje). A importação devolve os rascunhos que tocou (`version_ids`). `20261028011018_bulk_publish_tables_v1`, teste `bulk-publish-tables-contract.sql` (12).

### Vendedor interno (27/10/2026)
- Adicionado (dono: "vendedor Trafego Pago - Smart Promotora, a comissão fica toda para a Smart"): no cadastro de vendedor, "Vendedor interno (da própria empresa, ex.: tráfego pago)". Não tem CPF/CNPJ próprio (o CNPJ da empresa já é de outro vendedor e documento não repete); celular e e-mail ficam opcionais; não aparece como "Cadastro incompleto"; selo "Interno" na ficha. Vendedor comum continua exigindo CPF/CNPJ, celular e e-mail. `20261027054411_internal_seller_v1`, teste `internal-seller-contract.sql` (7).

### Lista "Não Perturbe SP" do Lemit e barra de impressão alinhada (24/10/2026)
- Adicionado (dono: o Lemit publica o "Não Perturbe SP" como arquivo de ~16 milhões de telefones; escolheu guardar só o DDD 68): Vendas > Não perturbe > "Importar lista do Lemit" (administrador). O arquivo (.zip como vem do Lemit, ou .csv) é lido no computador e só os telefones dos DDDs escolhidos são enviados, com a data de validade; importar de novo substitui a lista anterior do Lemit; marcações à mão e listas de banco não mudam; o número só conta a partir da validade. No lead: "Não Perturbe SP (lista do Lemit de dd/mm)" ou "entra no Não Perturbe SP em dd/mm". Banco: ~2 MB para o DDD 68. `20261024203819_lemit_dnd_list_v1`, testes `lemit-dnd-list-contract.sql` (13) e `lemit-list.test.ts`.
- Corrigido (dono: "esteticamente fora da centralização"): a barra da impressão fica numa linha, com controles da mesma altura.

### Impressão por vendedor (21/10/2026)
- Adicionado (dono: "falta uma opção de impressão por vendedor"; escolheu as duas): na impressão do lote, o campo "Vendedor" imprime só a folha de uma pessoa; em Relatórios > "Comissões pagas por vendedor", um vendedor ou "Todos os vendedores" no período (uma folha por vendedor). Só tela, sem migration.

### Testes de tela em dia (21/10/2026)
- Corrigido (pedido do dono): os testes automáticos de tela do CRM e do simulador e mais 6 testes antigos seguem as telas atuais (simulador por convênio/operação, tarefas do lead, arquivos por área de arrastar, bônus dobrado, frequência diária do vendedor). Local: 59 passam; os 2 da NASP pulam onde o banco NASP não existe.

### Relatórios de pagamento de comissão profissionais (21/10/2026)
- Alterado (dono: "relatório de comissão... muito amador"; modelos aprovados por imagem antes): impressão do lote em A4 deitado (paisagem, escolha do dono) só com o documento (sem a tela): folha 1 com o resumo do lote (beneficiário, CPF/CNPJ, PIX ou conta, contratos, valor, total por extenso, assinaturas) e uma folha de demonstrativo por pessoa (empresa pagadora com CNPJ, beneficiário, pagamento, contratos com cliente/banco/convênio/produto/liberado/pago ao cliente/comissão, total por extenso, assinaturas). Opções: lote completo, só o resumo, só os demonstrativos, ou o demonstrativo de uma pessoa.
- Adicionado: "Relatório de comissões pagas" por pessoa e período (Repasse > pessoa), para o financeiro e para a própria pessoa.
- Alterado: a tela do lote mostra cada pessoa num bloco com a tabela dos contratos.
- `20261021041405_payout_reports_v1` (`payout_account_report`, `payout_batch_detail` com empresa e dados de pagamento); valor por extenso em `src/lib/money-words.ts`.

### Ranking de vendas e painel da equipe, com modo TV (21/10/2026)
- Adicionado (plano fase 2; dono escolheu: a equipe toda vê o ranking): Vendas > Ranking. Por período (hoje, 7 dias, mês, ano) e por produção paga (valor liberado dos pagos ao cliente) ou digitada (cadastrados, sem cancelados/recusados): pódio, tabela por vendedor com contratos e % da meta do mês, total, ticket médio, meta da equipe, funil (leads → digitados → pagos) e últimos pagos ao cliente. Comissão e repasse nunca aparecem. "Modo TV" ocupa a tela e atualiza a cada minuto. Corretor externo não vê. `20261020225536_sales_ranking_v1`, teste `sales-ranking-contract.sql`.

### Relatório de comissão: a prévia mostra todas as linhas (20/10/2026)
- Alterado (dono: "por que a tela só mostra 5 contratos?"): a prévia da importação mostrava só 5 linhas de amostra; agora mostra todas (até 1.000), com rolagem e a contagem "Prévia: X linha(s)".

### Relatório de comissão: aviso antes de importar (20/10/2026)
- Adicionado (dono: "pq o sistema não avisou? ... o arquivo possui X contratos e os contratos não podem ser importados porque não possuem vendedor"): ao escolher a coluna do contrato, a tela confere cada número do arquivo com a mesma regra da importação e diz quantos estão prontos e, por grupo, os que têm pendência (sem vendedor, sem comissão calculada, já recebida, não encontrado, repetido), com o link para os contratos sem vendedor. O botão vira "Importar mesmo assim" quando há pendência. No relatório importado, a linha "Sem comissão calculada" diz quando o contrato está sem vendedor. `20261020202219_receipt_file_check_v1`, teste `receipt-file-check-contract.sql`.

### WorkBank: "PREF. RIO BRANCO APO" usa a tabela de Efetivo (20/10/2026)
- Corrigido (dono: "é a mesma para efetivos"): a importação do relatório WorkBank recusava os aposentados da Prefeitura de Rio Branco ("Tabela não encontrada"); agora usam a tabela "PROSESP - Pref. Rio Branco - Efetivo".

### Importação de contratos atualiza a etapa dos que já existem (20/10/2026)
- Alterado (pedido do dono, relatório WorkBank da PROSESP: 4 contratos "Em análise" no Corban já estavam CONCRETIZADO no banco): ao importar, um contrato que já existe segue a situação do relatório, só para frente ("Em análise" e "Pendência" podem trocar). Paga, Cancelada e Recusada nunca mudam; CANCELADA no arquivo cancela um contrato ainda não pago; contrato Pago com CANCELADA no arquivo vira aviso para conferir. Valores, vendedor e comissão nunca mudam pelo arquivo. A prévia mostra "vai mudar de X para Y"; a mudança fica no histórico da esteira como "Pelo relatório do banco". Só tela, sem migration (`src/lib/imports/report-move.ts`, teste `report-move.test.ts`).

### Vendas (CRM), fase 1: tarefas, etapas da empresa, leads parados e "Não perturbe" (20/10/2026)
- Adicionado (pedido do dono: "profissionalizar esse CRM", depois do comparativo com o mercado): tarefas por lead (ligação, WhatsApp, visita, e-mail, outro), com data, responsável e resultado ao concluir; "Registrar contato" grava um contato já feito com o resultado e pode marcar o próximo. O próximo contato do lead é a tarefa aberta mais próxima; os retornos marcados antes viraram tarefas. A tela Hoje mostra "Minhas tarefas".
- Adicionado: etapas da empresa (Vendas > Etapas, supervisor) dentro de Novo, Em contato e Negociando; o quadro mostra as colunas da empresa. Proposta, Ganho e Perdido continuam fixos (seguem a proposta).
- Adicionado: Leads parados (supervisor): leads com vendedor sem movimento há N dias e sem tarefa à frente; passar para outro vendedor ou devolver para a fila. Lead passado para outro vendedor leva as tarefas abertas.
- Adicionado (dono: "o que mais se usa é o telefone no Não perturbe"; os bancos mandam lista): lista "Não perturbe" da empresa, com marca no lead, cadastro de um número e importação da lista do banco (só a coluna de telefone sai do computador). O quadro e o lead avisam; o lead sai da fila; nada é bloqueado. A consulta ao Lemit entra na mesma lista quando houver a documentação.
- Migration `20261020163941_crm_followup_v1` (ADR-0062); teste `crm-followup-contract.sql` (38 verificações).

### Data de "hoje" em Brasília, segurança fina e testes em dia (19/10/2026)
- Corrigido (achado nos testes, dono aprovou): o banco roda em UTC; entre 21h e meia-noite de Brasília, "hoje" já era amanhã em 30 funções (mover para Paga sem data gravava amanhã, data paga de amanhã era aceita, lançamentos de repasse/financeiro podiam ficar com data de amanhã). Essas funções agora rodam no fuso de São Paulo; a conta bancária nova usa a data de Brasília (`20261020031521_sao_paulo_today_v1`, teste `sao-paulo-today-contract.sql` que falha se uma função voltar a ler "hoje" sem o fuso).
- Segurança: anon não executa mais 5 funções internas nem lê as tabelas de termos (nenhuma era alcançável na prática); `pay_account_in_batch` confere a permissão por conta própria (`20261020031458_grants_hygiene_v2`).
- Testes: os 81 contratos SQL passam no banco local recriado (9 desatualizados corrigidos: data de Brasília, vendedor diário por padrão, grupo obrigatório, fixtures próprias; os que precisam de migration em /tmp documentam o `docker cp`).

### Lote de pagamento: detalhes de cada contrato pago (17/10/2026)
- Alterado (pedido do dono: detalhar os contratos pagos dentro de cada valor; escolheu a opção 1): no lote de pagamento (tela e Excel), cada contrato mostra banco, convênio, produto (tipo de contrato), valor liberado ao cliente e data em que foi pago ao cliente. O Excel ganhou essas colunas e "Pago em parte".
- Adicionado: o pagamento do saldo ("Saque do saldo", ainda não usado em 17/10) lista os contratos que o valor pagou, dos mais antigos para os mais novos, com "pago em parte"; a soma bate com o valor pago. Só leitura, nada é gravado (ADR-0061, `20261017190216_payout_batch_contract_details_v1`).

### Dashboard: cada número abre só os contratos dele (17/10/2026)
- Corrigido (pedido do dono: "Esteira agora" mostrava a esteira inteira e não só as 2 pendências): os números de "Esteira agora" abrem a Esteira filtrada pela situação (`/app/propostas?estado=`), com a aba da etapa marcada.
- Corrigido: "Contratos parados além do prazo da etapa" abre só os parados (`/app/propostas?atrasado=1`), não mais a Operação inteira.
- Corrigido: "Banco não pagou há mais de 30 dias" abre só os pagos ao cliente há mais de 30 dias (antes listava todos os que esperam o banco).
- Corrigido: "Recebido dos bancos" abre a Conciliação só com o recebido no período escolhido (`?de=&ate=`).
- Corrigido: "Sem vendedor" e "Sem banco" abrem só os contratos sem vendedor ou sem banco; os filtros de Contratos ganharam essas opções.

### Corretor externo: extrato sem pagamento desfeito e sem "Sugerir melhoria" (14/10/2026)
- Alterado (pedido do dono: "essas informações só abrem brecha para questionamentos"): no Extrato, quem não é do financeiro não vê o pagamento desfeito nem os 2 lançamentos dele (pagamento e ajuste); vê os pagamentos feitos e os estornos. O financeiro continua vendo tudo.
- Alterado: o corretor externo (portal) não tem mais o botão "Sugerir melhoria"; a página e o envio também recusam (só os usuários da empresa sugerem).

### Banco local de teste recriado (14/10/2026)
- Adicionado `scripts/f0/rebuild-local.sh`: recria o banco local de teste do zero (baseline de produção + migrations; pula e lista as migrations de dados da Smart). Seed de teste não liga o vendedor ao usuário antes de ele ser membro da empresa (falhava em banco novo). Sem mudança em produção.

### Relatório de comissão marca o contrato como pago ao cliente (14/10/2026)
- Alterado (pedido do dono: o contrato da Dandara só liberou o repasse depois de mexer na esteira, embora o banco já tivesse pago a comissão): ao confirmar um relatório de comissão, cada contrato do relatório que ainda não estava em "Paga" vai para "Paga" (pago ao cliente) com a data em que o banco pagou, e a parte do vendedor é liberada na hora (o pagamento continua manual no Repasse). Só contratos com vendedor e comissão calculada; os outros ficam como estão e aparecem no quadro "Conferir" da tela do relatório. Relatório de estorno não muda contrato. A esteira registra "Pago ao cliente pelo relatório de comissão <arquivo>". Os 2 contratos PROSESP que já tinham a comissão recebida e continuavam em análise (Acerto da Produção 8 e 10) foram passados para pago ao cliente: R$ 176,00 e R$ 150,00 liberados aos vendedores. Migrations `20261014162354_commission_report_marks_paid_v1` e `20261014162359_commission_report_paid_backfill_v1` (aplicadas em produção; ADR-0060), contrato `tests/security/commission-report-marks-paid-contract.sql` (7/7); `seller-credit` e `commission-receipts` ajustados à regra nova.

### Contratos: comissão recebida lançada à mão (14/10/2026)
- Adicionado (pedido do dono: Gratificação "a que a empresa vai receber deverá ter a opção % ou R$ e basicamente sempre será manual"; base escolhida contrato por contrato): na setinha de Contratos, "Alterar/Ver comissão", o administrador lança a comissão recebida de um contrato (Gratificação ou outra) como % sobre o líquido, % sobre o bruto ou R$, com motivo; o contrato é recalculado na hora e o lançamento aparece com "Remover" (com motivo). Substitui o que a tabela diz para essa comissão naquele contrato; a parte do vendedor continua programada na tabela. Histórico do contrato mostra cada lançamento; os lançamentos nunca são alterados nem apagados. Recusado em contrato recusado/cancelado ou já pago ao vendedor; se a nova conta não fecha (repasse acima do recebido), nada é gravado. Antes de valer, os 22 contratos calculados em produção foram recalculados sem gravar com o motor novo: resultado idêntico. Migration `20261014053535_manual_received_commission_v1` (aplicada em produção, md5 conferido; ADR-0059), contrato `tests/security/manual-received-commission-contract.sql` (16/16).

### Comissão: Gratificação (14/10/2026)
- Adicionado (pedido do dono, "igual ao Bônus"): tipo de comissão "Gratificação", paga uma vez, em todas as telas que listam as comissões (grupos, tabelas, importação de tabelas, cálculo e contratos). Os 5 grupos da Smart (Balcão, Parceiro, Corretor, Call Center, Afiliado) ganharam nova versão da regra com a Gratificação igual ao Bônus de cada um; depois, a pedido do dono, também os 4 grupos da MAIS VALOR (Corretor, Balcão, Afiliado, Parceiro), igual ao Bônus de cada um (`20261014052220_commission_gratification_mais_valor_v1`, md5 conferido). Importação inteligente de tabelas reconhece a coluna "Gratificação". Migration `20261014052051_commission_gratification_v1` (ensaiada sem gravar, aplicada em produção 14/10/2026, md5 conferido).

### Repasse: Lotes de pagamento (13/10/2026)
- Adicionado (pedido do dono, como no NASP): cada "Confirmar pagos" vira um lote. Repasse > "Lotes de pagamento": data, quantidade, valor total, conta que pagou, comprovante, quem pagou e situação (Pago, Desfeito, Desfeito em parte). O lote mostra cada pessoa paga com os contratos (ADE, cliente, valor por contrato), Excel e Imprimir/PDF, e "Desfazer lote" (administrador, com motivo) desfaz todos os pagamentos ainda pagos de uma vez, pelo mesmo caminho do "Desfazer pagamento". Pagamento de uma pessoa só vira um lote dela. Pagamentos antigos agrupados em 7 lotes (quem pagou, data, comprovante e minuto), entre eles o de 06/10 com 9 vendedores e os dois de 13/10 (um desfeito). Ensaiada em produção sem gravar. Migration `20261014000452_payout_batches_v1` (aplicada em produção, md5 conferido; ADR-0058), contrato `tests/security/payout-batches-contract.sql` (16/16).

### Pagar vendedores: QR Code só dos marcados (13/10/2026)
- Corrigido (dono: com 5 de 6 marcados, "Pagar com QR Code" mostrou os 6): a sequência de QR Codes passa a ter só os vendedores marcados, fixada ao abrir; o botão mostra quantos ("Pagar marcados com QR Code (5)") e fica desligado sem nenhum marcado. O QR Code de uma linha não marcada abre sozinho, sem entrar na sequência.

### Repasse: Desfazer pagamento (13/10/2026)
- Adicionado (pedido do dono: pagou 5 vendedores no Corban, R$ 1.009,48, sem fazer o PIX): botão "Desfazer pagamento" nos repasses pagos da conta de cada pessoa, só para administrador, com motivo. Nada é apagado: o repasse fica "Pagamento desfeito" (quem, quando, motivo), os lançamentos que ele fechou voltam a ficar abertos, um crédito "Pagamento desfeito" anula o débito do pagamento no extrato, e a saída da conta bancária da empresa é cancelada com o motivo no histórico. Só o último pagamento da pessoa, e não se a saída já foi conciliada com o extrato do banco. Os contratos voltam a "não pago ao vendedor". Migration `20261013230214_payout_reversal_v1` (aplicada em produção 13/10/2026, md5 conferido; ADR-0057). Usado nos 5 pagamentos de 13/10 (R$ 1.009,48): desfeitos, saldo e valor a pagar de volta, saídas do banco canceladas, contrato `tests/security/payout-reversal-contract.sql` (17/17).

### Importação PROSESP: situações ANDAMENTO e CONFERÊNCIA (13/10/2026)
- Corrigido (dono: "os dois estão em análise"): na planilha WorkBank (PROSESP), as situações "ANDAMENTO" e "CONFERÊNCIA" entram como Em análise no banco. Antes eram recusadas com "Etapa não reconhecida".
- Corrigido: na conferência da importação de contratos, uma situação não reconhecida aparecia como "Automática" (o rótulo de quando a planilha não tem etapa). Agora a tela mostra o texto da planilha. Teste em `tests/unit/contract-import.test.ts`.

### PROSESP: novo de 12 meses no Governo do Acre - Temporário (13/10/2026)
- Adicionado (decisão do dono: "são novos de 12 meses, 8%"): a planilha de produção PROSESP (WorkBank) trouxe contratos novos de 12 meses, recusados na conferência ("Prazo 12 fora da tabela (4 a 5, 6 a 8)"). A tabela "PROSESP - Governo do Acre - Temporário" ganhou vigência nova desde 01/01/2026 com linha de novo para 12 meses igual à de 6 a 8 meses (8% à vista sobre o líquido; repasse Balcão 4, Corretor 3, Parceiro 3, Call Center 2, Afiliado 0,8). A vigência anterior fica no histórico. As linhas antigas da PROSESP têm origem "converted", que a função de repasse não aceita: a linha nova vai como "manual". Ensaiada em produção sem gravar. Migration `20261013194510_prosesp_temporario_novo_12_v1` (aplicada em produção 13/10/2026, md5 conferido).

### NASP: base da comissão por tipo (13/10/2026)
- Corrigido (regra do dono: novo e refinanciamento sobre o líquido, compra de dívida sobre o bruto): a API de contratos gravava só o bruto (como valor liberado), então linha sobre o líquido calculava sobre o bruto (refinanciamento pagaria a mais). Agora `valor_liberado` (bruto) vira o valor do contrato e `valor_liquido_cliente` o valor liberado (sem ele, o bruto; líquido acima do bruto é recusado). Catálogo: as duas linhas de compra de dívida ainda sobre o líquido (Governo "COMPRA NORMAL" e Prefeitura "Normal - Efetivo / Pensionista") ganharam vigência nova desde 01/01/2026 sobre o bruto; contratos já cadastrados mantêm o cálculo. Ensaiada em produção sem gravar. Migration `20261013055148_nasp_commission_base_v1` (aplicada em produção 13/10/2026, md5 conferido), contrato `tests/security/api-contracts-contract.sql` (31/31).

### NASP: compra de dívida nas tabelas Temporário e Comissionado (13/10/2026)
- Adicionado (decisão do dono: "igual ao novo, a comissão é no bruto"): o primeiro envio do NASP pela API trouxe 4 contratos Pagos certos e 1 compra de dívida recusada (table_not_found), porque as tabelas Temporário e Comissionado só tinham novo e refinanciamento. As 8 tabelas (4 Governo do Acre, 4 Prefeitura de Rio Branco) ganharam nova vigência desde 01/01/2026 com linha de compra de dívida igual à do novo (6% nas de 4 a 7 meses, 10% nas demais, mesmo repasse por grupo), com base de cálculo no bruto. A vigência anterior fica no histórico; contratos já cadastrados mantêm o cálculo. Ensaiada em produção sem gravar antes. Migration `20261013054347_nasp_compra_divida_lines_v1` (aplicada em produção 13/10/2026, md5 conferido).

### NASP Prefeitura: tabela Normal (13/10/2026)
- Adicionado (pedido do dono: mesma regra de comissão recebida e repassada do Governo do Acre): tabela "NASP - Pref. Rio Branco - Prefeitura Normal - Efetivo / Pensionista", com novo, refinanciamento e compra de dívida (no Governo são três tabelas com a mesma regra), prazo 24 a 84, sem taxa nem imposto, comissão à vista 10% sobre o líquido, repasse Balcão 5%, Corretor 4%, Parceiro 4%, Call Center 2,5%, Afiliado 1%, vigência desde 01/01/2026. A API de contratos acha a tabela pelo nome do NASP "Prefeitura Normal - Efetivo / Pensionista". Ensaiada em produção sem gravar antes de aplicar. Migration `20261013052608_nasp_rio_branco_normal_table_v1` (aplicada em produção 13/10/2026, md5 conferido).

### API de contratos: correspondências do NASP e nomes de migrations (13/10/2026)
- Adicionado (aprovado pelo dono): correspondências de tabela da API de contratos na Smart: NASP "Normal - Efetivo / Pensionista" + refinanciamento = "NASP - Gov. Acre - REFIN - NORMAL"; + compra_divida = "NASP - Gov. Acre - COMPRA NORMAL". Conferido em produção: todas as tabelas do NASP (Gov. Acre e Prefeitura) acham a tabela do Corban para novo e refinanciamento; sem tabela no Corban: "Prefeitura Normal - Efetivo / Pensionista" e compra de dívida fora da Normal do Governo. Migration `20261013050209_nasp_table_aliases_smart_v1` (aplicada em produção 13/10/2026, md5 conferido).
- Corrigido: 4 arquivos de migration com nome provisório de setembro (`20261009_component_commissions_v1`, `20261010_tenant_contract_types_v1`, `20261011_post_seller_factors_fk_indexes_v1`, `20261012_smart_commercial_import_v1`) pareciam pendentes, mas estão aplicados em produção desde 21/09/2026 (md5 idêntico). Renomeados para as versões aplicadas (`20260921001600`, `20260921001605`, `20260921001611`, `20260921003829`); assim um banco recriado do zero aplica na ordem certa.

### API de contratos para o NASP (12/10/2026)
- Adicionado: `POST /api/v1/contracts` (ADR-0056). Outro sistema (primeiro: NASP) envia o estado completo do contrato a cada mudança de etapa; o Corban cria o contrato na primeira vez e depois acompanha ADE, valores, prazo, tabela, tipo, vendedor (se não tinha) e etapa. Mão única. Contrato localizado pelo `external_id` do remetente; chamada com `sequencia` menor ou igual à última aplicada não muda nada; contrato que já existe com o mesmo banco + ADE é ligado, não duplicado. Etapas NASP convertidas no Corban; pago, recusado ou cancelado não muda mais pela API (cancelamento depois de pago vira anotação no contrato). Tabela pela correspondência cadastrada ou pelo nome terminado em " - <tabela>" no banco; vendedor pelo nome do agente (não achado: sem vendedor e aviso). Ficha do cliente só preenche o que está vazio. Valores lidos como decimal exato (texto até o banco). Chave nova com uso "Contratos" em Configuração > API; a chave age como o administrador que a criou. Descrição em `/api/v1/openapi.json`. Migration `20261013045254_api_contracts_v1` (aplicada em produção 12/10/2026, md5 conferido), contrato `tests/security/api-contracts-contract.sql` (30/30).

### Custo da Vercel: menos montagens (09/10/2026)
- Alterado (aprovado pelo dono): o ciclo de cobrança da Vercel gastou o crédito de US$ 20 com montagem de versões (103 h de CPU, máquina Elastic que sobe até 30 vCPUs); o uso real do sistema custou ~US$ 0,37. O dono trocou a máquina de montagem para Basic (2 vCPUs). `vercel.json` ganhou `ignoreCommand`: commit que só muda documentação (`.ai/`, `*.md`) não monta versão. A atualização do CURRENT-TASK passa a ir no PR da própria entrega (metade dos merges).

### Código da tabela no banco automático (09/10/2026)
- Corrigido: o "código da tabela no banco" (que liga a Fator Price às tabelas) só tinha sido preenchido nas tabelas Daycoval existentes em 08/10; tabela criada ou importada depois (de qualquer empresa, MAIS VALOR inclusive) ficava sem ele e a importação de fatores não a achava. Agora é preenchido sozinho ao criar ou renomear (código do sistema terminando no número, ex. day-bev-745031, ou nome começando por ele, ex. "745031 - ..."); código digitado nunca é trocado. Campo "Código da tabela no banco" na tela da tabela para conferir ou corrigir. Tabelas sem código receberam pela mesma regra (35 FINTECH, pelo número do código). Migration `20261009052702_table_bank_code_auto_v1` (aplicada em produção 09/10/2026, md5 conferido; 114 tabelas com código), contrato `tests/security/table-bank-code-auto-contract.sql` (6/6).

### Velocidade: servidor das telas em São Paulo (09/10/2026)
- Alterado (aprovado pelo dono): as funções da Vercel passam a rodar em São Paulo (`gru1`, `vercel.json`), ao lado do banco (Supabase `sa-east-1`), em vez de Washington (`iad1`). Cada consulta ao banco deixa de cruzar Washington ↔ São Paulo (~0,13 s de ida e volta). Sem mudança de dados, endereço, login ou variáveis. Para voltar: remover `regions` do `vercel.json`.

### Velocidade: conferência de acesso uma vez por tela (09/10/2026)
- Alterado (dono: cliques demoram): a conferência de cada tela (usuário, empresa, termos, permissões, módulos) rodava de novo no menu, na página e em cada parte (painel, janelas), 6 consultas em fila a cada vez. Agora roda uma vez por tela (cache do React por pedido) e as 4 consultas independentes (empresa, termos, permissões, módulos) vão juntas. Medido local no painel de um lead: conferência de 4 vezes para 1; consultas ao banco de 41 para 32 (as restantes em paralelo). Regras e permissões iguais. Sem mudança no banco de dados.

### Contratos: canceladas e recusadas escondidas; formulários sempre POST (09/10/2026)
- Alterado (MEL-2026-0001, pedido do dono): em Contratos, canceladas e recusadas ficam escondidas por padrão; o botão "Mostrar canceladas e recusadas (N)" traz de volta (e "Esconder" esconde); escolhendo Cancelado ou Recusado no filtro Situação elas aparecem. Os totais do topo somam só o que está na lista.
- Segurança: o formulário de login (e outros enviados por JavaScript: definir senha, vendedor, pagar em lote, recalcular, Fator Price) não tinha método; se enviado antes de a página carregar, o navegador mandava os campos no endereço (GET), inclusive a senha. Agora todos são POST; as caixas de busca de lista ficam GET de propósito. Teste unitário garante que nenhum formulário volte a ficar sem método.

### Sugerir melhoria (08/10/2026)
- Adicionado (pedido do dono): "Sugerir melhoria" no menu de todas as telas (perto de Sair). Tipo (melhoria, erro, dúvida), título e descrição; a tela de origem vai junto; aviso para não colocar CPF nem dados de clientes. Gera protocolo (MEL-2026-0001). Cada usuário vê as suas; o administrador da empresa, todas da empresa; nenhuma empresa vê a de outra. Em /platform, "Solicitações de melhoria" de todas as empresas: situação (Recebida, Em análise, Aprovada: vai ser feita, Não será feita (com motivo), Entregue) e resposta que a empresa vê. Histórico de cada mudança; nada é apagado; até 20 pedidos por usuário por dia. Migration `20261009040423_improvement_requests_v1` (aplicada em produção 09/10/2026, md5 conferido), contrato `tests/security/improvement-requests-contract.sql` (13/13).

### Contratos: Associar proposta (08/10/2026)
- Adicionado (pedido do dono): botão "Associar proposta" em Contratos: banco, nº da proposta/ADE e/ou CPF, nome do cliente e vendedor. Quando o contrato chega ao Corban (qualquer layout de importação, cadastro, portal), o vendedor da associação entra sozinho, no lugar do vendedor da planilha (decisão do dono), com histórico no contrato; a importação avisa "Vendedor da proposta associada". Achado no mesmo banco pelo nº (ADE) e, sem nº, pelo CPF só para contrato novo (contratos antigos do cliente não mudam). Contrato que já existe com o nº recebe o vendedor na hora (recalculado). Cada associação vale uma vez; cancelar pede motivo e não apaga. Lista com aguardando, usadas e canceladas. Migration `20261009025438_proposal_seller_links_v1` (aplicada em produção 08/10/2026, md5 conferido), contrato `tests/security/proposal-seller-links-contract.sql` (10/10).

### Contratos: setinha de alterações rápidas, totais e etiquetas (08/10/2026)
- Adicionado (pedido do dono): em cada contrato da lista, uma setinha abaixo da caixinha abre um menu (Alterar vendedor, Alterar/Ver comissão ou Cadastrar comissão, Dados do contrato, Alterar ADE, Documentos, Observações, Abrir contrato completo); cada opção abre uma janela sobre a lista com o contrato escrito no topo (cliente, ADE, valor, prazo) e volta para a mesma lista e filtros. "Cadastrar comissão" mostra o motivo de não ter calculado e o campo que resolve (vendedor, linha da tabela) ou o cadastro a corrigir. Marcados: "Trocar vendedor" em vários de uma vez (cada um recalculado; contrato pago pede motivo). Totais líquido e bruto dos contratos filtrados. Etiquetas na linha: pago/não pago ao vendedor, físico (pendente, recebido, no banco), pendência. Alterar ADE: função nova (ADE de outro contrato recusada; número anterior continua achando o contrato nos relatórios; antes → depois no histórico). Migration `20261009015632_contract_ade_edit_v1` (aplicada em produção 08/10/2026, md5 conferido), contrato `tests/security/contract-ade-edit-contract.sql` (9/9).

### Esteira: "Antes da fila" em cartões, cancelar com confirmação clara (08/10/2026)
- Corrigido (dono): a tabela larga obrigava a rolar e escondia o cliente na hora de cancelar. Cada proposta virou um cartão (cliente, valor, parcela, prazo, situação e botões juntos, sem rolagem lateral). "Cancelar" abre logo abaixo a pergunta com cliente, valor, prazo, parcela e data, o motivo e "Sim, cancelar" / "Voltar". Sem mudança no banco de dados.

### Layout de importação de contratos Hope (08/10/2026)
- Adicionado (pedido do dono): em Esteira > Importar planilha, layout "Hope" para o relatório "BuscaContrato". NumeroContrato = ADE; Tabela = nome da tabela Hope; TipoContrato ("Contrato Novo", "COMBO" = Refin/Portabilidade); StatusBancoCliente "PAGO AO CLIENTE" = pago, com a data de DataStatusBancoCliente. Colunas de comissão, bônus e diferido do sistema da promotora, a empresa (NomeCorretor), o banco e o telefone mascarado são ignorados; o vendedor é escolhido no contrato. Parcela 0 vira "não informada" (vale para todos os layouts). Status diferentes de "PAGO AO CLIENTE" são recusados até serem mapeados. Sem mudança no banco de dados.

### Venda fechada vai até a fila; Esteira mostra "Antes da fila" (08/10/2026)
- Corrigido (dono testou e a proposta não aparecia na Esteira): "Venda fechada: enviar para a esteira" (painel de Vendas) e "Enviar para a esteira" (Simulações) criam a proposta, preparam o checklist de documentos do banco e, sem documento obrigatório faltando, já mandam para a Fila de digitação. Faltando documento ou sem lista de documentos do banco, a mensagem diz o que falta.
- Adicionado: na Esteira, bloco "Antes da fila" com as propostas em rascunho, documentos pendentes ou prontas para digitação, com o próximo passo (preparar documentos, anexar, enviar) e "Cancelar" com motivo. Cancelar não apaga: a proposta fica cancelada no histórico, o motivo vira anotação do contrato e o lead volta para Negociando. Migration `20261008200952_cancel_proposal_before_queue_v1` (aplicada em produção 08/10/2026, md5 conferido), contrato `tests/security/cancel-proposal-before-queue-contract.sql` (8/8).

### Vendas: lead no painel lateral (08/10/2026)
- Adicionado (pedido do dono): no quadro de Vendas, o card abre o lead num painel à direita, sem sair do quadro (filtros mantidos; fechar volta ao quadro). Abas: Resumo (dados, próximo contato, etapa, histórico, vendedor), Simular (o simulador dentro do painel, com o cliente do lead), Ficha do cliente (cadastro para alterar e salvar ali) e Propostas (as simulações gravadas do cliente = propostas negociadas, com "Venda fechada: enviar para a esteira", que cria a proposta preenchida pela simulação; o lead passa para Proposta como antes). Lead sem cliente: a aba pede o CPF e cadastra ou liga o cliente. Todas as ações do painel voltam para ele (retorno só para telas de Vendas). "Pegar próximo lead" e "Cadastrar lead" abrem o painel. Botão "Simular" no topo de Vendas e "Simulador" no menu de Vendas. A página do lead continua, com as mesmas abas. Sem mudança no banco de dados.

### Simulador: escolher a tabela (08/10/2026)
- Adicionado (pedido do dono): campo "Tabela" ao lado de convênio e operação. Padrão "Todas as tabelas"; a lista segue o convênio e a operação escolhidos e mostra só tabelas com fator (perfil de fator ou coeficiente). A mesma tabela do banco vendida por várias promotoras é uma opção só (mesmo código, mesmo fator); o resultado mostra uma linha por promotora. Cliente deixa de ser obrigatório para simular (só para gravar). Sem mudança no banco de dados.

### Campo de arquivo visível em todas as telas (08/10/2026)
- Corrigido (pedido do dono): o mesmo campo de arquivo (botão "Escolher arquivo", "ou arraste aqui" e o nome do arquivo escolhido) em documentos do cliente e da proposta, portal do corretor, extrato bancário, importar recebimentos, importar contratos, importação inteligente e base antiga. Versão compacta (`FileDrop compact`) onde o espaço é pequeno. Sem mudança no banco de dados.

### Campo de arquivo visível em Fatores (08/10/2026)
- Corrigido (pedido do dono): o campo de anexar planilha em Fatores era só um texto pequeno e passava despercebido. Agora é uma caixa com botão "Escolher arquivos do computador", "ou arraste aqui" e o nome dos arquivos escolhidos (componente `FileDrop`). "Agendado" mostra só quantos dias e até quando. Sem mudança no banco de dados.

### Importar Fator Price do banco (08/10/2026)
- Adicionado: em Cadastros > Fatores, "Importar Fator Price do banco": escolhe banco e convênio, envia uma ou mais planilhas (uma aba por tabela, uma linha por dia útil), confere na tela (código, dias, prazos, fator de hoje e as tabelas do sistema que recebem, por promotora; tabelas que ficam sem fator) e importa. O fator fica no código da tabela no banco e vale para todas as promotoras que vendem a tabela (regra do dono). Um perfil diário por código e um fator publicado por dia; importar de novo não muda nada; fator diferente para o mesmo dia vira nova revisão. Sábado, domingo e feriado não têm fator: o simulador avisa e não mostra a tabela. Tabelas ganham o campo "código da tabela no banco", preenchido para as tabelas Daycoval (código day-bev-NNNNNN ou nome começando pelo número). Migration `20261008141157_factor_price_import_v1` (aplicada em produção 08/10/2026, md5 conferido; 79 tabelas Daycoval com código), contrato `tests/security/factor-price-import-contract.sql` (10/10).

### Simulador por fator e tela de Fatores (08/10/2026)
- Adicionado: o simulador começa pelo convênio e pela operação, simula por valor ou por parcela (parcela = valor × fator; valor = parcela ÷ fator, cortado no centavo), compara todas as tabelas do convênio e mostra só as que têm fator valendo (fator diário da data, fator fixo publicado ou coeficiente da linha da tabela), a melhor primeiro. Refin e portabilidade recebem o saldo devedor e mostram o troco. "Usar esta" grava a simulação do cliente (o servidor recalcula; nada da tela é confiado) e ela vira proposta como antes. Migration `20261008060304_simulator_offers_v1` (ainda não aplicada em produção), contrato `tests/security/simulator-offers-contract.sql` (11/11).
- Adicionado: na tela de Fatores, "Valendo hoje" por perfil, alerta de perfil diário sem fator para hoje, datas agendadas, histórico de publicações, ativar e desativar perfil (desativado o simulador não usa; o histórico fica) e data de hoje já preenchida. O fator é lido como decimal exato (até 10 casas), nunca como número de ponto flutuante.

### Vendas: encerrar e excluir campanha (08/10/2026)
- Adicionado: na campanha (admin/gerente), "Encerrar campanha" (leads em aberto vão para Perdido com o motivo "Campanha encerrada", com histórico; proposta e venda ficam) e "Excluir campanha" (só se nenhum lead virou proposta ou venda; digita o nome para confirmar; apaga campanha, leads, histórico e importações; clientes ficam). Os dois ficam no histórico da equipe. Migration `20261008044621_crm_campaign_delete_close_v1` (aplicada em produção 08/10/2026, md5 conferido), contrato `tests/security/crm-campaign-delete-close-contract.sql` (11/11).

### Aceite dos termos de uso na tela (08/10/2026)
- Adicionado: o administrador da plataforma publica cada versão dos termos (texto aprovado pelo advogado) em /platform; enquanto nenhuma versão estiver publicada nada muda. Publicada uma versão, a empresa que não a aceitou vai para /termos em qualquer tela: o administrador lê e aceita em nome da empresa; os demais usuários aguardam. O aceite guarda empresa, versão, usuário, data e hora, IP, navegador e o SHA-256 do texto, e não pode ser alterado nem apagado; versão nova pede novo aceite. A plataforma mostra quais empresas aceitaram. Migration `20261008035818_terms_acceptance_v1` (aplicada em produção 08/10/2026, md5 conferido; nenhuma versão publicada), contrato `tests/security/terms-acceptance-contract.sql` (15/15).

### Plataforma: nova empresa com administrador (07/10/2026)
- Adicionado: em /platform (administrador da plataforma), "Nova empresa": nome, CNPJ, nome, e-mail e senha do primeiro administrador (senha digitada na tela, pedir nova no primeiro acesso). O login é criado confirmado e `bootstrap_organization_admin` cria a empresa com papéis, módulos e etapas padrão e a auditoria; se falhar, o login é removido. CNPJ repetido e e-mail que já tem login são recusados; nome parecido pede confirmação. O administrador cria a equipe e os vendedores da empresa dele. Sem mudança no banco de dados.
### Revisão de segurança entre empresas (07/10/2026)
- Segurança: teste de isolamento com uma segunda empresa (`tests/security/tenant-isolation-sweep.sql`): nenhuma leitura de outra empresa; 5 funções pulavam a recusa para quem não é da empresa (distribuição de leads, "recebe leads", meta do vendedor, etapa da esteira, repasse); corrigidas (ADR-0052, migration `20261008024337_caller_role_null_check_v1` aplicada em produção 07/10/2026, md5 conferido; contrato `caller-role-null-contract.sql`). Tipos de contrato próprios de outra empresa não aparecem para quem está em duas empresas.

### Repasse de 11/09 na conta C6 (07/10/2026)
- Corrigido em produção (decisão do dono): o repasse de R$ 800,00 do contrato 131259, pago em 11/09/2026 fora do Corban e lançado no financeiro em 07/10, saiu da conta C6. Só a conta do lançamento, com histórico; saldo da C6 inalterado (anterior ao saldo inicial). Migration `20261008005436_fabiola_payout_c6_v1` (md5 conferido).

### Movimentações por conta bancária (07/10/2026)
- Adicionado: Financeiro > Contas bancárias > "Ver movimentações": o que entrou e saiu da conta no período, com saldo dia a dia, totais e "Baixar Excel", para conferir com o extrato do banco (o saldo segue o mesmo cálculo do saldo da conta). Filtro "Conta bancária" em Contas a pagar e receber. Só leitura; sem mudança no banco de dados.

### Conta bancária nos recebimentos de comissão e nos repasses (07/10/2026)
- Adicionado: "Conta que recebeu" ao importar relatório de comissão e ao registrar recebimento à mão; "Conta que pagou" em Pagar vendedores (lote) e Pagar agora. Opcional; vem marcada a última conta usada. O lançamento do financeiro passa a dizer a conta, com histórico (de / para); valores e datas não mudam.
- Corrigido em produção (decisão do dono): os recebimentos de comissão e os repasses já lançados da Smart, sem conta, foram para a conta C6, com histórico. Migration `20261008001318_fin_bank_account_receipts_payouts_v1` (aplicada em produção 07/10/2026, md5 conferido; 33 recebimentos e 11 repasses na C6), contrato `tests/security/fin-bank-account-contract.sql` (11/11).

### Layout de importação FINTECH CORBAN (07/10/2026)
- Adicionado: layout "FINTECH CORBAN" em Importar contratos, para o relatório de produção do banco. Id = nº do contrato no banco; a tabela vem do IdTableComissao (Id Tabela Principal guardado nas tabelas do FINTECH); ValorLiquido / ValorOperacao / ValorParcela, Prazo, cliente (CPF, nome, nascimento, celular); "FINALIZADA / PAGA" = pago ao cliente na DataFinalização. Status desconhecido não é adivinhado. Colunas da equipe do banco e de controle ficam de fora; o vendedor é informado no contrato. Sem mudança no banco de dados.

### Faixa de valor nas tabelas (07/10/2026)
- Alterado: a faixa de valor de uma linha de tabela compara com o valor liberado quando a comissão é sobre o líquido, e com o valor do contrato quando é sobre o bruto (ADR-0051). Os 13 contratos da PROSESP com faixa continuam na mesma linha.
- Adicionado: a importação de tabelas lê "Valor Inicial" e "Valor Final"; o modelo e a exportação têm as duas colunas, e tabelas com faixa passam a ser exportadas. Linha sem taxa ou coeficiente é aceita. Migration `20261007194442_table_amount_ranges_v1` (aplicada em produção 07/10/2026, md5 conferido), contrato `tests/security/table-amount-ranges-contract.sql` (9/9).

### FINTECH CORBAN: 35 tabelas (07/10/2026)
- Adicionado: 35 tabelas do FINTECH CORBAN na Smart, produção própria, sem IR e sem imposto, a partir da exportação do banco: FGTS (BFFUNDO, FLEX, FIXO e J17 - FIXO), CLT Privado (C e C-Seguro) e INSS (Novo, Port + Refin, Portabilidade Pura e Entrada). 61 linhas com faixa de prazo e de valor; base bruta onde o banco diz "Valor Bruto", líquida no resto; repasse Corretor 65%, Parceiro 80%, Balcão 50%, Call Center 25%, Afiliado 10% do que o banco paga. Migration `20261007170241_fintech_corban_tables_v1` (aplicada em produção 07/10/2026, md5 conferido), contrato `tests/security/fintech-corban-tables-contract.sql` (14/14).
- Próximo passo combinado: a importação de tabelas passar a ler Valor Inicial / Valor Final e a faixa da linha líquida comparar com o valor liberado.

### Bevicred: testar conexão (07/10/2026)
- Adicionado: Configuração > Bevicred, só para o administrador da Smart. O botão "Testar conexão Bevicred" pede o token à Bevicred com o código de parceiro e a chave guardados como segredo na Vercel e mostra só se conectou ou o erro; o token é descartado e nada é lido nem gravado (ADR-0050).

### Mensagem de senha recusada: mínimo 12 (07/10/2026)
- Corrigido: a mensagem de senha inválida (Equipe e acesso ao portal) dizia "8 a 72 caracteres"; o mínimo é 12 desde #94. Agora diz "no mínimo 12 caracteres (até 72)".
- Dado corrigido em produção, com aprovação do dono: o e-mail de login de uma corretora externa estava digitado errado; trocado no Auth (usuário e identidade), mesma conta, vínculo e histórico. Feito direto no banco, não em migration, porque o e-mail é dado pessoal e não vai para o repositório.

### Portal do corretor externo: Meus contratos (06/10/2026)
- **Adicionado:** o portal vira "Meu portal": Previsto, Liberado, Recebido no mês e Propostas aguardando; "Meus contratos" com todos os contratos em que ele é o vendedor, inclusive os digitados pela empresa (marcados assim), com a situação e a parte dele (aguardando cliente/banco, liberado, recebido); botão Ver meu extrato. O detalhe abre também contratos digitados pela empresa. "Propostas enviadas" mostra só as que aguardam ou foram recusadas.
- Migration `20261006223312_seller_contracts_v1` (aplicada em produção) (função de leitura `public.seller_contracts`). Teste de contrato `seller-contracts-contract.sql`.

### Acesso ao portal: senha de 12 e nova tentativa (06/10/2026)
- **Corrigido:** criar acesso de vendedor falhava na 2ª tentativa com erro genérico: a 1ª (senha recusada pelo login) deixava o convite pendente. Agora, se o convite pendente é do mesmo vendedor, a nova tentativa segue e cria o login; se é de outro acesso, a mensagem explica.
- **Alterado:** senha digitada no Corban passa a ter no mínimo 12 caracteres (o mínimo que o login de produção exige; antes a tela aceitava 8 e o login recusava). Dica no campo e mensagem de senha fraca com a regra.

### Meu painel de vendedor (06/10/2026)
- **Adicionado:** quem está ligado a um vendedor e não é só vendedor (gerente, administrador, supervisor, operador) ganha no topo da Visão geral o seletor "Visão geral | Meu painel de vendedor", que abre o painel do vendedor com os números só dele. Sem migration.

### Vendedor ligado a usuário da equipe (06/10/2026)
- **Adicionado:** na ficha do vendedor, "Acesso ao sistema": ligar o vendedor a um usuário que já existe na equipe, de qualquer papel (gerente, administrador, supervisor, vendedor), ou desfazer a ligação. Quando o e-mail do vendedor é de alguém da equipe, a tela sugere ligar em vez de criar outro login. O papel não muda; a produção do vendedor conta como da pessoa (meta). Uma pessoa, um vendedor.
- Migrations `20261006202214_seller_user_link_v1` (aplicada em produção) e `20261006202249_link_manager_sellers_v1` (aplicada; liga GERDEAN e FRANCISCO JUNIOR) (`set_seller_user` aceita qualquer papel ativo e recusa `user_already_linked`). Teste de contrato `seller-user-link-contract.sql`.

### Contas a pagar: parcelas no mesmo mês (06/10/2026)
- **Adicionado:** campo "Intervalo" no lançamento: Todo mês, A cada 15 dias, A cada 7 dias ou A cada X dias; vale para repetir e para parcelar (ex.: 2 vezes a cada 15 dias, 3 vezes a cada 10 dias). "Quantos meses" vira "Quantas vezes". Migration `20261006200923_fin_interval_days_v1`, aplicada em produção (`fin_create_entry` ganha `p_interval_days`, padrão = 1 mês).

### Painel do vendedor (06/10/2026)
- **Adicionado:** a Visão geral do vendedor (perfil de agente ligado a um cadastro de vendedor) vira o painel dele, pensado para o celular (modelo F): meta do mês em anel, quanto vai ganhar (previsto, liberado para o próximo pagamento, recebido no mês), pendências no banco e últimos contratos com a parte dele. Só os números dele; nada da empresa. Agente sem cadastro de vendedor continua com o painel do operador.
- Migration `20261006200125_seller_dashboard_v1` (aplicada em produção) (função de leitura `public.seller_dashboard`). Teste de contrato `seller-dashboard-contract.sql`.

### Dados: folha de pagamento relançada (06/10/2026)
- **Dados:** a "Folha de Pagamento" lançada como 3 parcelas de R$ 477,46 (parcelamento por engano) foi cancelada, com motivo no histórico, e relançada como R$ 1.432,40 por mês em 4 meses (07/10/2026 a 07/01/2027), a pedido do dono. Migration `20261006192830_fix_payroll_entry_v1` (aplicada em produção).

### Contas a pagar: repetir x parcelar (06/10/2026)
- **Corrigido:** o campo "Parcelas" dividia o valor; o dono queria repetir (salário). Agora "Como lançar": Uma vez, Repetir todo mês (mesmo valor) ou Parcelar (dividir o valor), com "Quantos meses" e exemplo na tela. Migration `20261006192321_fin_repeat_entries_v1`, aplicada em produção (`fin_create_entry` ganha `p_repeat`, padrão = parcelar como antes).

### Painel do operador (06/10/2026)
- **Adicionado:** a Visão geral de quem não vê o financeiro vira o painel do operador (modelo C): Na esteira, Parados há 3+ dias, Pendências no banco (com prazo vencido), Pagos no mês; "Precisa de você" (pendência vencida e contratos parados, mais antigos primeiro); esteira por etapa; metas do mês (o vendedor vê só a própria). Sem comissão nem dinheiro da empresa; o que cada um vê segue o escopo do perfil. Sem migration.

### Painel do dono (06/10/2026)
- **Adicionado:** a Visão geral, para quem vê o financeiro, vira o painel do dono (modelos A + D + B + E): período Hoje/7 dias/Mês/Ano comparado com o período equivalente; Produção paga, Comissão prevista, Recebido dos bancos e Fica na empresa; "Precisa da sua atenção" (banco atrasado 30+ dias, divergência, vendedores a pagar, comissão desatualizada, pago sem cálculo, esteira atrasada); produção por dia ou mês; vendedores; cartões por banco (ticket médio, falta receber); esteira agora. Todo número abre os contratos por trás dele. Os outros perfis continuam com a tela atual.
- **Adicionado:** Contratos ganha os filtros "pagos ao cliente entre" e "aguardando comissão do banco" / "comissão divergente".
- Migration `20261006184724_owner_dashboard_v1` (aplicada em produção) (função de leitura `public.owner_dashboard`, só financeiro). Teste de contrato `owner-dashboard-contract.sql` (somas batem com os contratos).

### Documentos padrão e mais de um arquivo por documento (06/10/2026)
- **Adicionado:** tipos "RG ou CNH" e "Extrato de consignação". Lista padrão publicada em todos os bancos/convênios da Smart Promotora sem lista: Contracheque, RG ou CNH, Comprovante de endereço, Extrato bancário, Selfie, Extrato de consignação, Outros, **todos opcionais** (cada dono marca obrigatório por banco em Cadastros > Documentos por banco). Migration `20261006180841_standard_documents_v1` (aplicada em produção).
- **Alterado:** no contrato, cada documento mostra os arquivos já anexados e o botão "Adicionar outro arquivo".

### Dados: recebimento da comissão do contrato 131259 (06/10/2026)
- **Dados:** comissão HOPE do contrato 131259, R$ 1.900,00 à vista, recebida em 11/09/2026 (valor e data informados pelo dono). Registrada pela mesma função do "Registrar recebimento". Migration `20261006163219_receipt_hope_131259_v1` (aplicada em produção).

### Contrato sem repasse fica concluído (06/10/2026)
- **Alterado:** contrato em que o vendedor recebe R$ 0,00 (produção própria, grupo Smart Promotora), já pago ao cliente e com a comissão do banco recebida, aparece como "Concluído · sem repasse" em vez de "liberado, a pagar". Nenhum pagamento de R$ 0,00 é registrado. Filtro "Repasse ao vendedor" ganha "Sem repasse" e "Concluído (pago ou sem repasse)".
- Migration `20261006162112_no_payout_concluded_v1` (aplicada em produção) (só a função `private.contract_credit_state`, estado novo `no_payout`; nenhum dado muda). Simulado na produção: só os 11 contratos de produção própria mudam.

### Repasse: pagar vendedores em lote com QR Code PIX (06/10/2026)
- **Adicionado:** cartão "Pagar vendedores" na tela Repasse (quem pode aprovar pagamentos): lista de quem tem valor a pagar, com o valor exato que o sistema registra, a chave PIX (copiar) ou os dados da TED e o favorecido. QR Code PIX com o valor e PIX copia e cola (BR Code do Banco Central, gerado no Corban, sem integração bancária), navegação Anterior/Próximo e aviso para conferir o nome no banco. Planilha Excel da lista. "Confirmar pagos" registra só os marcados, com data e comprovante opcional, como o Pagar agora.
- **Segurança/dinheiro:** migration `20261006154254_payout_batch_v1` (aplicada em produção): `private.pay_now_amount` (o valor que o Pagar agora pagaria hoje, sem gravar), `public.payout_pay_list` e `public.pay_account_now_checked` (recusa com `amount_changed` se o valor mudou desde a lista). Nunca a própria conta. Teste de contrato `payout-batch-contract.sql`.
- Dependência nova: `qrcode` (MIT).

### Contratos: recalcular comissões em lote (06/10/2026)
- **Adicionado:** na tela Contratos, caixa de seleção em cada linha e barra "Recalcular selecionados" (marcar todos da página, marcar desatualizados). Cada contrato é recalculado pela mesma função do botão Recalcular do contrato; os que não podem (vendedor já recebeu, sem vendedor, sem linha na tabela…) aparecem listados com o motivo, e os outros seguem. Até 300 por vez.
- **Adicionado:** etiqueta "Comissão desatualizada" e filtro "Só comissão desatualizada" (financeiro): o vendedor do contrato ou o grupo dele mudou depois do cálculo.
- Sem migration.

### Cadastro de vendedor não perde os dados no erro (06/10/2026)
- **Corrigido:** quando o banco recusava o cadastro (ex.: favorecido sem CPF/CNPJ), a tela recarregava e apagava tudo. Agora o formulário continua com o que foi digitado e mostra a mensagem logo acima do botão.
- **Alterado:** ao marcar "favorecido", nome e CPF/CNPJ do favorecido e a chave PIX (ou banco, agência e conta, em TED) passam a ser pedidos antes de enviar.

### Repasse: Diário como padrão (06/10/2026)
- **Alterado:** vendedor novo vem com "Recebe o repasse: Diário" (formulário, cadastro sem o campo e padrão da coluna). Na tela Repasse, "Fechar período" já abre em Diário. Migration `20261006135519_seller_daily_payout_default_v1` (aplicada em produção) (só o padrão; nenhum vendedor muda).

### Vendedores: repasse diário (06/10/2026)
- **Dados:** todos os vendedores da Smart Promotora passam a "Recebe o repasse: Diário" (pedido do dono). Só esse campo; extratos, créditos e pagamentos não mudam. Novos vendedores continuam com o padrão Mensal. Migration `20261006135024_smart_sellers_daily_payout_v1` (aplicada em produção).

### NASP – Governo do Acre: Refinanciamento com a comissão do Novo (05/10/2026)
- **Adicionado:** as 4 tabelas Temporário e Comissionado do NASP Gov. Acre ganham a linha Refinanciamento igual à de Novo (6% ou 10% à vista no líquido, mesmo repasse por grupo), numa vigência v2 a partir de 01/01/2026; a v1 fica no histórico. Efetivo (Normal/REFIN/COMPRA) e Prefeitura de Rio Branco já tinham Refinanciamento e não mudam.
- Migration `20261005235551_nasp_acre_refin_lines_v1` (aplicada em produção); teste de contrato `tests/security/nasp-acre-refin-contract.sql`.

### Importação PROSESP: PROPOSTA vira a ADE (05/10/2026)
- **Alterado:** no layout PROSESP (WorkBank), a coluna PROPOSTA passa a ser a ADE e CONTRATO vai para a observação. O relatório de comissão da PROSESP ("Acerto da Produção") identifica o contrato pela PROPOSTA; com a ADE pelo CONTRATO a conferência não casava sozinha.
- **Dados:** migration `20261005224329_prosesp_workbank_proposal_numbers_v1` grava a PROPOSTA como segundo número (identidade) dos 10 contratos PROSESP importados em 05/10/2026. Só acrescenta; nada é alterado ou apagado.

### Importação PROSESP: situação "CR CLIENTE" = Pago (05/10/2026)
- **Alterado:** na importação de contratos, a situação "CR CLIENTE" do relatório WorkBank passa a ser lida como Pago ao cliente (data = OPERAÇÃO). Sem migration.

### Repasse alterado: só o Administrador vê e altera (05/10/2026)
- **Segurança:** o vendedor e o corretor do portal não enxergam mais o valor "pela regra". `proposal_commission_mine` devolve só o valor a pagar; o vendedor não lê mais as linhas de comissão direto da tabela; a "Comissão prevista" do portal soma o valor a pagar (antes somava a regra e mostrava o valor cheio mesmo com repasse reduzido).
- **Alterado:** alterar o repasse do vendedor passa a ser só do Administrador (antes Administrador ou Gerente). Etiqueta "Alterado"/"Repasse alterado", coluna "Vendedor pela regra", "Ganho com alterações de repasse", filtro "Só repasse alterado" e o histórico da alteração aparecem só para o Administrador. Outros perfis do financeiro veem o valor a pagar como o valor do vendedor.
- Migration `20261005204135_payout_override_admin_only_v1` (funções e políticas; nenhum dado alterado). Testes de contrato atualizados.

### Importação de contratos: layout PROSESP (relatório WorkBank) (05/10/2026)
- **Adicionado:** layout "PROSESP (WorkBank)" na importação de contratos. Lê o relatório "Gestão de Créditos" como vem: aceita a linha de título acima do cabeçalho; PRODUTO cortado em 20 caracteres vira o nome da tabela PROSESP; CONTRATO é a ADE; PROPOSTA vai para a observação; OPERAÇÃO (única data do relatório) vale como "Pago ao cliente em"; REPASSE, COMISSÃO, FÍSICO, BANCO, DIGITADOR e AGENTE são ignorados de propósito (vendedor se informa no contrato).
- **Alterado:** a etapa "CONCRETIZADO/CONCRETIZADA" passa a ser lida como Pago em qualquer layout; o cabeçalho pode estar em qualquer uma das 5 primeiras linhas.
- Sem migration. Testes unitários com valores fictícios.

### Importação de contratos: arquivo da NASP direto (.csv) e ficha do cliente (03/10/2026)
- Adicionado: a importação aceita .csv (";" ou ",", UTF-8 ou Windows-1252) além de .xlsx. O layout NASP conhece as colunas do relatório "contratos pagos" da NASP: Operação → tipo, Fase (credito_liberado = Paga), Data da liberação → pago ao cliente em, Qtd parcelas, Valor líquido pago / Valor bruto liberado, Agente → vendedor, Saldo por dentro / Quitação externa → saldo devedor; colunas de valor que não usamos (comissão, mensalidade, IOF, valor final) ficam ignoradas de propósito e listadas na tela.
- Adicionado: a planilha completa a ficha do cliente — dados pessoais (nascimento, sexo, estado civil, naturalidade, mãe, pai, RG, órgão, UF, expedição, WhatsApp), endereço, conta bancária e matrícula (no convênio da tabela). Só preenche o que estiver vazio; endereço só se o cliente não tiver; conta e matrícula só se ainda não existirem. Valor ruim nesses campos vira aviso, nunca recusa o contrato. Contrato já existente não muda, mas a ficha do cliente é completada. O modelo para baixar ganhou essas colunas (opcionais).
- Sem banco novo: nacionalidade, escolaridade, PIS, cônjuge, PEP, analfabeto, cargo, lotação, salário e admissão ainda não têm campo no Corban (proposta separada).

### Tabelas NASP – Prefeitura de Rio Branco (03/10/2026)
- Adicionado (dados): 4 tabelas NASP – Pref. Rio Branco, ativas, digitais, vigência 01/01/2026, cada uma com linhas Novo e Refinanciamento, juros 0%, sem faixa de valor, comissão à vista sobre o líquido: Prefeitura Temporário 4–7 e Prefeitura Comissionado 4–7 (6%), Prefeitura Temporário 8–18 e Prefeitura Comissionado 8–24 (10%). Repasse igual ao das NASP – Gov. Acre (decisão do dono). Migração `20261004004850_nasp_rio_branco_tables_v1` aplicada em produção (md5 conferido, 4 tabelas e 8 linhas conferidas); contrato SQL `nasp-rio-branco-tables-contract.sql` (11 checagens).
- Alterado: na importação de contratos, a coluna Tabela casa primeiro com o nome inteiro, depois com a última parte do nome ("Temporário (4 a 7 meses)" = Gov. Acre; "Prefeitura Temporário (4 a 7 meses)" = Rio Branco), depois com o final do nome.

### Tabelas NASP – Governo do Acre e importação de contratos por planilha (02/10/2026)
- Adicionado (dados): 7 tabelas NASP – Gov. Acre, todas ativas, vigência 01/01/2026, digitais, uma linha por tabela para toda a faixa de prazo, sem faixa de valor: Temporário 4–7 e Comissionado 4–7 (6%), Temporário 8–18, Comissionado 8–24, Normal Efetivo/Pensionista 24–84 (Novo), REFIN – NORMAL 24–84 (Refinanciamento) e COMPRA NORMAL 24–84 (Compra de Dívida), todas 10%. Juros 0% onde a lista diz 0% e vazio onde diz "—". Repasse (decisão do dono): 10% → Balcão 5, Call Center 2,5, Afiliado 1, Corretor 4, Parceiro 4; 6% → Balcão 3, Call Center 1,5, Afiliado 0,6, Corretor 2, Parceiro 2. Migração `20261002122145_nasp_acre_tables_v1` aplicada em produção (md5 conferido, 7 tabelas publicadas conferidas); contrato SQL `nasp-acre-tables-contract.sql` (10 checagens).
- Adicionado: tela Esteira → "Importar planilha" (`/app/propostas/importar`) com o layout NASP. Baixar modelo (colunas, listas de Tipo/Etapa/Tabela e aba com as tabelas do banco em vigor) → Conferir (cada linha contra tabelas, faixa de prazo, equipe e clientes; nada gravado) → Importar (só sem erros). Cliente achado pelo CPF ou criado; mesmo banco + ADE, ou sem ADE o mesmo cliente + tabela + prazo + valor, não duplica. Etapa da planilha aplicada pelo mesmo mover da esteira (Paga exige "Pago ao cliente em"). Coluna faltando não recusa; coluna de valor desconhecida recusa; outras colunas desconhecidas são listadas como ignoradas. Sem vendedor a comissão espera o vendedor no contrato, como no cadastro pela tela.

### Tabela PROSESP – Pref. Rio Branco – Efetivo (01/10/2026)
- Adicionado (dados): tabela publicada com vigência 18/06/2026, digital, uma linha só: Novo, 24 a 36 meses, R$ 300 a R$ 15.000, 7% à vista sobre o líquido. Repasse: Balcão 3,5%, Corretor 4%, Parceiro 4%, Call Center 1,75%, Afiliado 0,7%. Coluna "Mensalidade" da planilha ignorada (decisão do dono). Migração `20261002020947_prosesp_rio_branco_table_v1` (md5 conferido); conferido local: R$ 5.000 líquido = R$ 350,00 de comissão.

### Esteira simples (01/10/2026)
- Adicionado: Kanban com arrastar e soltar (mouse, teclado e celular) para qualquer coluna, inclusive Paga, Recusada e Cancelada (estas mostram os últimos 7 dias). Soltar em Paga pede só a data (hoje já preenchida).
- Adicionado: no modo tabela, cada linha tem a lista de etapas e "Salvar".
- Alterado: a proposta vai de qualquer etapa para qualquer etapa (voltar, reabrir), no contrato, na tabela e no Kanban. Observação e prazo da pendência são opcionais. Todo movimento entra no histórico.
- Segurança: única trava de dinheiro — contrato Pago com comissão recebida do banco ou repasse ao corretor não sai de Paga; tirar de Paga só administrador ou gerente. Migração `free_pipeline_moves_v1` (RPC `move_case_to_stage`; `move_operational_case` continua como atalho por estado). Contrato SQL: 20 checagens.

### Saldo devedor e dados de origem (01/10/2026)
- Adicionado: em Nova proposta, Editar contrato e portal do corretor, quando o tipo não é Novo: "Saldo devedor (R$)", "Banco de origem" e "Nº do contrato de origem" (opcionais). Só registro: a comissão segue Bruto ou Líquido conforme cada linha da tabela (decisão do dono). Editar esses campos entra no histórico e não recalcula a comissão.
- Alterado: a mensagem "Contrato atualizado" diz o que recalcula e o que não.
- Banco: migration `contract_origin_details_v1` (colunas em `proposals_v2`; `create_direct_proposal` e `submit_broker_proposal` ganham `p_details`, com valor padrão, então as chamadas antigas seguem funcionando). Contrato `tests/security/contract-origin-details-contract.sql` (9 checagens). Teste de tela.

### Banco → Tipo de contrato → Tabela (30/09/2026)
- Alterado: Nova proposta, Editar contrato, Simulação e portal do corretor escolhem Banco, depois Tipo de contrato, depois Tabela; cada lista filtra a seguinte e só aparece a vigência em vigor de cada tabela. O mesmo banco por promotoras diferentes aparece como "Bevicred - Daycoval", "Efetivamais - Daycoval" (ADR-0049).
- Corrigido: contrato com tabela que tem Novo e Refinanciamento no mesmo prazo não calculava a comissão ("há mais de uma linha da tabela"). O tipo de contrato agora fica no contrato e o cálculo usa a linha do tipo; editar um contrato sem comissão tenta calcular na hora; recálculo mantém a linha usada.
- Adicionado: em Cadastros > Bancos, "Vendas por promotora" com o IR retido de cada "Promotora - Banco" (em branco = 0%). O IR do banco vale para a produção própria.
- Removido: `src/lib/proposals/table-options.ts` (lista antiga "Banco e tabela").
- Banco: migration `contract_type_and_origin_ir_v1`. Contrato `tests/security/contract-type-origin-ir-contract.sql` (17 checagens). Testes de tela atualizados para os três passos.

### Comprovante opcional no Pagar (29/09/2026)
- Alterado: no "Pagar" da conta de repasse, o comprovante é opcional (pedido do dono: transcrever o ID do PIX dava trabalho). Em branco, o pagamento fica registrado como "Sem comprovante informado", com data e quem pagou. Migration `pay_now_optional_proof_v1` (só a checagem do comprovante em `pay_account_now`).

### Pagar o corretor em um passo (29/09/2026)
- Adicionado: na conta de repasse de cada pessoa, "Pagar" ao lado do saldo: data, comprovante (ID do PIX) e o botão "Pagar R$ X". O saldo é baixado, o pagamento fica no extrato e entra no financeiro da empresa. Sem fechar período e sem aprovação de outra pessoa (ADR-0048); fica registrado quem pagou, quando e o comprovante. Ninguém paga a própria conta.
- Alterado: "Lançamento avulso" virou "Outros lançamentos: vale, bônus, desconto", recolhido e com o aviso "não é pagamento" (o dono quase lançou um vale achando que pagava).
- Banco: migration `pay_account_now_v1`; o cálculo do extrato de uma conta saiu de `close_payout_period` para `private.close_payout_account`, usado pelos dois (mesma regra). Contrato `tests/security/pay-account-now-contract.sql` (16 checagens); contratos antigos de repasse seguem passando. Teste de tela.

### Registrar recebimento no contrato (29/09/2026)
- Adicionado: no quadro de comissão do contrato, "Registrar recebimento" (tipo à vista, diferido ou estorno; valor; data em que caiu; parcela opcional do diferido; observação), para quem aprova o financeiro. Para banco sem relatório ou dinheiro visto na conta antes do relatório.
- Regra: entra pelo mesmo caminho do relatório do banco, como um "Lançamento manual" de uma linha da fonte pagadora do contrato (promotora parceira quando a produção é via promotora, senão o banco): compara com o esperado do cálculo (sem tolerância; diferença vai como divergente para a Conciliação), recusa repetido (mesmo tipo e parcela), estorno acima do recebido fica divergente (como no arquivo), lança no financeiro da empresa e libera o crédito do vendedor como qualquer recebimento. Tudo ou nada.
- Banco: migration `manual_commission_receipt_v1` (`register_manual_receipt`, security invoker: cada etapa confere as permissões de quem registra). Contrato `tests/security/manual-commission-receipt-contract.sql` (17 checagens). Teste de tela.

### Senha: mínimo 8 e troca no primeiro acesso opcional (29/09/2026)
- Alterado: senha digitada no Corban aceita de 8 a 72 caracteres (era 10), decisão do dono; a mesma regra em Equipe, acesso do corretor ao portal e "Criar senha" (`PASSWORD_MIN` em `src/lib/team.ts`). O Supabase pode ter regras próprias; a recusa diz o motivo.
- Alterado: "Pedir nova senha no primeiro acesso" (e "no próximo acesso", ao redefinir) vem desmarcado; o dono marca quando quiser. O gerente criado em produção ficou preso nesse passo porque a senha escolhida por ele esbarrava nas regras do Supabase.

### Motivo da senha recusada (29/09/2026)
- Corrigido: ao criar acesso ou redefinir senha, quando o serviço de login recusava a senha (regras de senha do projeto no Supabase: tamanho, tipos de caractere, senha vazada), a tela dizia só "o serviço de login recusou". Agora diz o motivo e dá exemplo. Vale também para o acesso do corretor ao portal e para a pessoa escolhendo a própria senha no primeiro acesso.
- Teste de tela com as regras de senha forte ligadas no Supabase local (`E2E_STRONG_PASSWORDS=1`).

### Acesso criado com senha (29/09/2026)
- Alterado: em Equipe, "Criar acesso" com e-mail, perfil e senha (com "Mostrar senha"); a pessoa entra na hora, sem e-mail. "Pedir nova senha no primeiro acesso" vem ligado: no primeiro login nada abre antes de ela escolher a própria senha. Cada membro tem "Redefinir senha" (só para quem é só desta empresa; nunca a própria, nunca papel acima do seu).
- Alterado: na ficha do vendedor, "Acesso ao portal" também cria o acesso do corretor com e-mail e senha.
- Removido: convite por e-mail e "Reenviar" na tela Equipe (convites pendentes antigos continuam listados, com Cancelar; criar o acesso com o mesmo e-mail troca o convite). "Esqueci minha senha" continua.
- Banco: migration `member_access_with_password_v1` (ADR-0047). Contrato `tests/security/member-access-password-contract.sql` (19 checagens). Testes de tela: criar acesso, primeiro acesso com troca de senha, redefinir senha, recusas, e acesso do corretor ao portal.

### Link do convite e do "Esqueci minha senha" (29/09/2026)
- Corrigido: quem clicava no link do convite via "Este link é inválido ou expirou". O Supabase manda a sessão depois do `#` do link e o cliente do navegador (fluxo PKCE) ignora esse formato; a página "Criar senha" agora lê a sessão do link, valida no Supabase e limpa o endereço. Link já usado mostra "Este link já foi usado" (cada link vale uma vez).
- Corrigido: depois de criar a senha, uma segunda navegação simultânea podia mostrar "Acesso ainda não liberado" mesmo com o convite aceito; agora é uma navegação só, e a tela de acesso pendente manda para o app quem já está ativo.
- Alterado: "Esqueci minha senha" manda link que funciona em qualquer aparelho (pedido no computador, aberto no celular). "Reenviar convite" para quem já validou o e-mail manda o link de criar senha (antes não enviava nada).
- Testes de tela: convite de ponta a ponta (convidar, e-mail, criar senha, entrar na empresa, link repetido) e "Esqueci minha senha" em outro navegador (precisam de `E2E_MAIL_API`).

### Remoção de sobras (29/09/2026)
- Removido: telas `/app/operacional` (atalhos antigos, sem link), `/app/documentos` (o envio fica na ficha do cliente e no checklist da proposta) e `/app/leads` (só redirecionava para Vendas). A ação de envio de documento foi para `src/app/app/clientes/documentActions.ts` e sempre volta à ficha.
- Removido: coluna `commission_groups.calculation_basis` ("percentual da comissão recebida"), com a trava que forçava o valor. Desde 26/09 os valores de repasse são pontos da operação e nada lia a coluna. Backup em `backup_c6.commission_groups_calculation_basis` (fora da API), apagado só com aprovação do dono. `save_seller_group` igual, sem a coluna. Contrato `tests/security/drop-group-calculation-basis-contract.sql` (7 checagens).
- Mantido: Relatórios (decisão do dono, 29/09/2026).

### Data de início da vigência (29/09/2026)
- Adicionado: na tabela em rascunho, campo "Início da vigência" ao lado de Publicar. Vazio = começa hoje, como antes. A vigência anterior termina nessa data; data anterior a uma vigência já publicada é recusada. Nova função `publish_product_table_version(uuid, date)` (meia-noite de Brasília, até um ano à frente) que grava a data e chama a publicação de sempre na mesma chamada. Contrato `tests/security/table-version-start-date-contract.sql` (14 checagens) e teste de tela.
- Corrigido (testes): os contratos `group-value-rounding` e `prosesp-tables-publish` criam os próprios dados e passam num banco recém-reconstruído.

### Tabelas PROSESP publicadas (29/09/2026)
- Alterado: as 3 tabelas PROSESP do Governo do Acre (Comissionado, Efetivo, Temporário), importadas em 21/09 como rascunho sem data, são publicadas com vigência a partir de 01/01/2026 (meia-noite de Brasília), decisão do dono. Migration `prosesp_tables_publish_v1` segue as regras de `publish_product_table_version` (só rascunho, só com linhas, flag governada) e recusa estado inesperado. Contrato `tests/security/prosesp-tables-publish-contract.sql` (7 checagens).

### Documento na ficha e no checklist (28/09/2026)
- Corrigido: a única tela de envio de documento (Documentos) não estava em nenhum menu. Agora o documento é enviado direto na ficha do cliente (quadro Documentos) e em cada item do checklist da proposta ("Enviar arquivo" já liga o arquivo ao item).
- Alterado: situação dos itens do checklist em português (Falta, Anexado, falta validar, Validado...); a lista de documentos da ficha mostra tipo, versão e nome do arquivo.

### Repasse sem sobra de arredondamento (28/09/2026)
- Corrigido: 8 valores de repasse (PROSESP, Governo do Acre, Efetivo 24 e 36 meses, Corretor e Parceiro) estavam como 3,00000001 em vez de 3. Vieram da conversão de 26/09 (fatia 3/7 guardada com 6 casas: 7 × 42,857143 ÷ 100). A migration `group_value_rounding_v1` arredonda só valores convertidos a menos de 0,000001 de um número com 4 casas; versões publicadas continuam imutáveis (a guarda recusa). Tabelas estavam em rascunho, nada foi calculado com o valor errado. Contrato `tests/security/group-value-rounding-contract.sql` (9 checagens).

### Esteira no celular (28/09/2026)
- Alterado: no celular a Esteira mostra um cartão por proposta (cliente, etapa, banco e ADE, valor, vendedor, dias na etapa, alerta), sem a tabela larga que rolava para o lado. No computador nada muda.

### Corban instalável no celular (28/09/2026)
- Adicionado: manifesto de app e ícones. No celular, "Adicionar à tela inicial" (Chrome/Android) ou Compartilhar > "Adicionar à Tela de Início" (Safari/iPhone) instala o Corban com ícone próprio, abrindo em tela cheia na tela Hoje. Sem loja de aplicativos.

### Menu no celular (28/09/2026)
- Corrigido: no celular a barra de baixo tinha só Hoje, Dashboard, Clientes e Esteira; Vendas, Contratos, Metas, Financeiro e Sair não tinham como ser abertos. Agora a barra tem Hoje, Clientes, Vendas, Esteira e "Mais", que abre o menu completo com as subpáginas e o Sair.

### Revisão das telas do fluxo diário (28/09/2026)
- Corrigido: tabela de Contratos cabe na tela (coluna Margem cortada); proposta sem vendedor explica como corrigir a comissão; "Números no banco" sem código técnico; origem "legacy:2tech" aparece como "Base antiga (2tech)"; eventos da Equipe traduzidos; campo de meta sem valor de exemplo que parecia salvo; retorno na Hoje mostra o ano quando não é o ano atual.

### Documentos por banco (27/09/2026)
- Adicionado: Cadastros > Documentos por banco. Marque o que cada banco pede (obrigatório ou opcional) para um ou vários convênios dele de uma vez; cada salvar publica uma nova versão por banco+convênio. Na proposta, "Preparar checklist" traz essa lista.

### Tipos de documento padrão (27/09/2026)
- Adicionado: 16 tipos de documento de correspondente consignado (RG, CNH, comprovante de residência, contracheque, extrato do benefício, HISCON, saldo devedor, CCB...). Produção não tinha nenhum, então nenhum documento podia ser guardado.
- Corrigido: Documentos carregava todos os clientes numa lista; agora o campo Cliente é a busca por nome ou CPF.

### CRM de vendas (27/09/2026)
- Adicionado: menu Vendas com quadro por etapa (Novo, Em contato, Negociando, Proposta, Ganho, Perdido), arrastar para mudar a etapa, busca por nome, telefone ou CPF (CPF por POST).
- Adicionado: campanhas com planilha (XLSX/XLS/CSV lida no navegador), escolha das colunas, cliente existente ligado pelo CPF ou telefone sem duplicar, distribuição por fila, supervisor ou rodízio, resultado por vendedor.
- Adicionado: ficha do lead com colunas da planilha, histórico, anotação, próximo contato (aparece na Hoje), WhatsApp e Simular (cadastra o cliente pelo CPF e abre a simulação).
- Alterado: Proposta e Ganho seguem a proposta do cliente (criada, paga; recusada ou cancelada volta para Negociando). A fila de leads sem dono não é mais listada para o vendedor: ele pega o próximo.
- Removido: a lista antiga de leads (`/app/leads` leva ao quadro).
- Adicionado (validação): botão Subir planilha na campanha e na lista de campanhas, arrastar o arquivo, e modelo em Excel (aba Leads com as colunas e aba Instruções).

### Ficha completa do cliente (25/09/2026)
- Dados pessoais (pais, RG, sexo, estado civil, naturalidade, WhatsApp, nascimento), dados bancários e várias matrículas por cliente com margem e acesso; senha da matrícula criptografada no cofre, mostrada só a quem pode editar e com registro de cada visualização.

### F7 — Portal do corretor (24/09/2026)
- Corretor com papel próprio envia propostas pelo portal (menu reduzido, pensado para celular); elas aguardam validação de outra pessoa antes de entrar na esteira e de ter comissão calculada.
- Recusa sempre com motivo, visível ao corretor; documentos anexados ficam no bucket privado, só para o corretor e a empresa.
- CPF que já é cliente: a proposta entra sem mostrar nem alterar o cadastro existente; a fila interna avisa "cliente já existe, carteira de X".
- Convite de portal a partir do cadastro do vendedor, já com o papel Corretor; alerta de validação pendente na tela Hoje.

### Visibilidade de comissão, limpeza de documentos e testes (24/09/2026)
- Vendedor vê só a própria parte da comissão, só nas próprias propostas (ADR-0031); coluna antiga `expected_commission_amount` removida.
- 65 documentos da era ChatGPT removidos (ADR-0030); deploy consolidado em `docs/DEPLOY.md`.
- 17 contratos SQL antigos removidos; banco local com as mesmas permissões e dados de referência de produção; correção de permissão da tela Equipe (supervisor, filial, escopo, papel personalizado).

### F6 — Repasse e conta corrente (24/09/2026)
- Conta corrente por pessoa com lançamentos imutáveis: comissão conciliada, estorno proporcional, vale/desconto parcelados, bônus, ajuste e pagamento.
- Fechamento periódico com limite de 30% de desconto do saldo negativo, ou conta interna com saque; aprovação sempre por outra pessoa; pagamento marcado com comprovante.
- Correção: vendedor sem login é o originador da própria venda e não herda a hierarquia de quem digitou.

### F5 — Recebimento e conciliação (24/09/2026)
- Importação de relatórios de comissão (à vista, diferido, estorno) por banco ou promotora, com modelo de colunas salvo.
- Conferência linha a linha contra a comissão congelada (tolerância zero), vínculo manual por ADE, ignorar com motivo, confirmação com lançamento imutável.
- Conciliação por contrato, aceite de divergência com motivo, recebido no cartão da proposta, alertas financeiros no Hoje.

### F5 passo 0 — Limpeza de modelos antigos (24/09/2026)
- Removidos (aprovação do dono): modelo de rede/canais, snapshots de rota, sub-regras e supervisões, políticas de repasse por componente, `profiles`, pipeline de importação antigo, eventos/evidências/casos financeiros antigos e hub de integrações, com suas telas e testes.

### F1 — Design system, casca, papéis (24/09/2026)
- Tokens, IBM Plex, componentes base, ponte de paleta: app inteiro claro e na cor da marca.
- Casca por jornada, navegação mobile, busca Ctrl+K, tela Hoje.
- Papéis e permissões por empresa (em produção); alcance dos dados e módulos por plano (prontos, aguardando produção).

### F0 — Saneamento (24/09/2026)
- Mapa real da operação v2 e ADR-0027 (reset de produto).
- Manifesto md5 + script verificado para as 21 migrations que existem só em produção.
- Playwright (desktop + mobile) com testes de rotas públicas.
- Seed guardado da empresa fictícia de teste.
- LF forçado para scripts shell; saídas locais do graphify e do Playwright ignoradas.

### Adicionado — 26/09/2026 (Commercial Model V3)

- Migration preparada `20261002_commercial_model_v3_foundation_v1` (aditiva; não aplicada): `contract_types`, `national_agreement_templates` (27 governos/DF + 26 prefeituras de capitais), catálogo do tenant (`organization_banks/providers/agreements`, `commission_groups`), rota V3, `commercial_conditions` + comissão/participações por grupo, `save_commercial_condition`, `create_simulation_for_condition`.
- Política de repasse (`payout_policies/versions/items`, versões imutáveis, base bruta/líquida, override rastreável) e Origem da Produção Própria/Terceiro (doc V3 §19.3/§20), na mesma migration ainda não aplicada.
- `/app/comercial`, importação CSV/XLSX com uma coluna por grupo de comissão e prévia sem gravar, simulação por condição, configuração V3, testes unitários e harness SQL rollback-only.

### Segurança — 26/09/2026

- Corrigido teto de comissão: era a SOMA dos grupos; agora é POR GRUPO (grupos são vendedores alternativos, como no exemplo do doc V3).
- Unicidade de nomes por `lower(btrim(name))` (espaços não burlam duplicidade); condições congeladas após publicar; comissão e participações só supervisor+; sem Float.
- Teste de arquitetura `worker-hardening` alinhado com os importadores reais do admin client (deriva pré-existente, módulos server-side).
### Segurança — 18/09/2026

- Preparada, mas deliberadamente não aplicada, a migration de policies legadas → membership. O gate A/B exige identidades autenticadas reais em ambiente controlado.
- Confirmado banco vazio: 0 auth users, 0 organizations e 0 memberships; nenhum dado artificial foi inserido no projeto principal.

- Adicionado e aplicado `organization_memberships_v2` como fundação tenant V2 aditiva, preservando o legado.
- `organization_memberships` usa RLS e leitura autenticada apenas do próprio membership ativo; mutações não são concedidas ao papel `authenticated`.
- Helper V2 `is_active_organization_member` usa SECURITY INVOKER.
- Aplicada e versionada `optimize_membership_rls_auth_initplan` após advisor do Supabase apontar reavaliação de `auth.uid()` por linha.
- Advisor pós-correção mantém apenas alerta do helper legado `get_user_organization_id()`; não foi removido ainda para não quebrar policies legadas.

### Performance — 18/09/2026

- Aplicada e versionada migration aditiva com índices para FKs legadas de contracts/import_jobs/profiles. O advisor deixou de reportar FKs sem índice; avisos de índices ainda não usados são esperados em banco vazio.

### Documentação — 18/09/2026

- Baseline vivo do Supabase, plano Tenant/Auth/Membership V2 e contrato de teste de isolamento adicionados.


### Adicionado

- `docs/NEXT-VERSION-NOTES.md` — notas de breaking changes do Next.js 16.3.4, com base na documentação local (`node_modules/next/dist/docs/`).
- `.ai/BRIEFING-RETOMADA.md` — briefing para retomada entre sessões de IA.

### Alterado

- Estrutura de pastas consolidada em `src/app/` — removida pasta `app/` da raiz (boilerplate do `create-next-app`); movidos `globals.css` e `favicon.ico` para `src/app/`. Resolve ADR-0009.
- `tsconfig.json` corrigido: alias `@/*` agora aponta para `./src/*` (antes apontava para `./*`).

### Corrigido

- Import quebrado `./globals.css` em `src/app/layout.tsx` — o arquivo CSS estava em `app/` da raiz; agora está em `src/app/`.

---

## [0.1.1] — 2026-09-11 — Fundação de documentação para IAs

### Adicionado

- `CORBAN-ENTERPRISE-MEMORIA-MASTER-v1.1.md` — fonte de verdade conceitual revisada
- `CORBAN-CURRENT-STATE.md` — estado real do repositório
- `/.ai/RULES.md` — regras operacionais para IAs
- `/.ai/MASTER-CONTEXT.md` — contexto mínimo para IAs
- `/.ai/DECISIONS.md` — registro de decisões arquiteturais (10 ADRs aceitas + 7 pendentes)
- `/.ai/CHANGELOG.md` — este arquivo

### Alterado

- Nome do arquivo de estado: `AI-FACTORY-CURRENT-STATE.md` → `CORBAN-CURRENT-STATE.md`
- Estrutura de pastas consolidada em `src/app/` (ADR-0009) — execução pendente

### Corrigido

- Unicidade de CPF agora é parcial (`WHERE deleted_at IS NULL`) — ADR-0005

### Segurança

- Nenhuma alteração

---

## [0.1.0] — 2026-09-11 — Documento master inicial (v1.0)

### Adicionado

- `CORBAN-ENTERPRISE-MEMORIA-MASTER.md` v1.0 — visão inicial do produto
- Definição de multi-tenant
- Definição de RBAC inicial
- Roadmap com 14 fases
- Regra de Ouro (10 perguntas)

---

## [0.0.1] — 2026-09-09 — Setup inicial do repositório

### Adicionado

- `create-next-app` com Next.js 16.3.4
- TypeScript + Tailwind CSS 4
- Supabase instalado (`@supabase/ssr`, `supabase-js`)
- Estrutura inicial de auth (`middleware.ts`, `server.ts`)
- Página de login em `src/app/login/page.tsx`
- `PROJECT_CONTEXT.md` (desatualizado — será substituído)
- `AGENTS.md` (apenas aviso do Next 16)
- `CLAUDE.md` (aponta para `AGENTS.md`)
- Commit inicial no GitHub

---

# FIM

## 18/09/2026 — Vertical Slice V0 adversarial hardening
- Fixed invalid PL/pgSQL delimiters discovered during integrated review.
- Added FK-path indexes across Catalog, Proposal, Document Vault and Pipeline.
- Enforced same-customer PIX/account integrity and one primary account/PIX per customer.
- Made customer timeline and operational events append-oriented for privileged maintenance paths.
- Bound Proposal to Simulation customer/table snapshot; Proposal requires published table version and freezes commercial evidence after draft.
- Made customer document evidence immutable by version.
- Added linked-evidence validation, privileged waiver guard and transactional documents-ready digitization gate.
- Separated platform administrator authority from tenant admin; tenant provisioning is audited and platform-only.
- No staged vertical-slice migration was applied to the live database.


## 18/09/2026 — Autonomous Vertical Slice execution
- Reconciled `CORBAN-CURRENT-STATE.md` with V2 code/live evidence.
- Added `/app/simulacoes` with tenant-scoped customer + published-table simulation creation.
- Added proposal detail page with commercial snapshot, checklist readiness and operational state.
- Added `/app/documentos` read-only private-vault view; upload intentionally remains blocked until Storage RLS is live.
- Expanded `/app/operacao` to show digitization queue and operational cases.
- Added server-side CPF checksum validation and retained masked CPF list display.
- Prepared, but DID NOT APPLY live, `20260918_vertical_slice_domain_workflow_v0.sql`: one proposal per simulation, selected simulation immutability, proposal state graph, atomic simulation→proposal, checklist snapshot preparation, transactional send-to-digitization.
- Prepared, but DID NOT APPLY live, `20260918_document_storage_rls_v0.sql`: private 15 MiB document bucket, tenant/customer path isolation, authenticated SELECT/INSERT only, no evidence overwrite/delete.
- Added post-apply SQL contract `tests/security/vertical-slice-workflow-contract.sql`.
- Removed the earlier non-atomic UI path for simulation→proposal; current Preview fails closed until the transactional RPC is deployed.
- Vercel build confirmed success through commit `3718b230`.
- Live read-only inventory confirmed catalog/domain data is empty (0 banks/routes/tables/published versions/document types/stages/clients/simulations/proposals); no seed/data mutation was performed.
- Supabase advisors rechecked: 0 security ERROR; existing leaked-password WARN; platform service-role-only INFO; performance unused-index INFO expected on fresh/empty database.


## 18/09/2026 — Workflow/Storage live + document flow
- Applied authorized live migrations `vertical_slice_domain_workflow_v0` and `document_storage_rls_v0`.
- Executed `vertical-slice-workflow-contract.sql` successfully.
- Adversarial review caught checklist fail-open; committed/applied `vertical_slice_workflow_fail_closed_patch` so no published template or zero checklist items can mark a proposal ready.
- Connected Simulation→Proposal to atomic live RPC.
- Connected Proposal→prepare checklist and Proposal→digitization to live transactional RPCs.
- Implemented private document upload with tenant/customer path, MIME/size validation, SHA-256 duplicate detection and version metadata.
- Implemented proposal evidence linking and supervisor+ validation in application.
- Added app error boundary.
- Prepared (not applied) Operational State Machine and RBAC hardening migrations + post-apply contracts.
- Vercel build SUCCESS confirmed through `c9136e5f`.


## 18/09/2026 — Operational state machine + RBAC live
- Applied authorized `operational_state_machine_v0` and `rbac_hardening_v0`.
- Both post-apply SQL contracts passed.
- Supabase advisor identified callable SECURITY DEFINER role helper; applied corrective `rbac_helper_exposure_patch`, removing direct authenticated/anon EXECUTE while preserving RLS use.
- Connected Mesa UI to transactional operational transitions.
- Manual PAID remains prohibited; financial truth is not inferred from operational clicks.
- Added tenant readiness diagnostics at `/app/configuracao`.
- Confirmed live data gate: no banks/tables/checklists/stages/simulations/proposals exist, so no truthful E2E can be fabricated.

### Adicionado — 18/09/2026 (execução LONG-RUN, blocos A–G)
- Migrations espelho (já live) do contrato de integração: catálogo de adapters, bindings, execution ledger, guards de segredo/contrato, mapeamentos canônicos, imutabilidade de raw rows e `dedupe_financial_evidence_insert_policy`.
- Adapter `2tech/busca_contrato_file` (`src/lib/imports/twotech.ts`), contrato canônico (`canonical.ts`) e motor de conflitos (`conflicts.ts`).
- Runner de testes unitários sem novas dependências (`npm run test:unit`, 31 testes) e contratos SQL `integration-contract-v1-contract.sql` e `financial-reversal-paths-contract.sql`.
- Tela de lote: linhagem (adapter/contrato/schema), conflitos entre lotes/fontes do mesmo tenant e evidência de origem por linha.

### Segurança — 18/09/2026 (execução LONG-RUN)
- Comissão e financeiro ocultos para papéis abaixo de supervisor no lote, dashboard, proposta e `/app/financeiro` (gate no servidor sobre RLS).
- PREPARADAS, NÃO APLICADAS: `20260919_financial_reversal_paths_v1`, `20260919_revoke_excess_table_privileges_v1`, `20260919_import_batch_adapter_lineage_v1`.

### Corrigido — 18/09/2026
- Tipagem de `exceljs` (`Buffer`) em `xlsx.ts`; `package-lock.json` sincronizado com `exceljs` já declarado no `package.json`.

### Adicionado — 19/09/2026 (LONG-RUN parte 2)
- Pipeline genérico `prepareImport` (`src/lib/imports/pipeline.ts`) com erros explícitos; a action de ingestão o utiliza e rejeita mesmo arquivo já importado em outra fonte.
- Calculadora exata de comissão esperada (`src/lib/commission`), validada contra `numeric` do Postgres; política RBAC central `atLeast()` (`src/lib/rbac.ts`).
- Harnesses SQL rollback-only: `financial-reversal-behavior-rollback.sql` (57 checagens) e `reconciliation-cases-hardening-rollback.sql` (10).
- Auditoria `docs/audits/AUDIT-2026-09-19-TENANT-RESOLUTION-AND-LIVE-BLOCKERS.md`.

### Corrigido — 19/09/2026
- `parseHtmlTable` falhava com tabelas de menos de 3 colunas; matcher TS agora compara instituição sem diferenciar caixa (como o SQL).
- Modelo de reversão (partial reversals) e lock de concorrência reescritos (migration preparada).

### Segurança — 19/09/2026
- PREPARADAS, NÃO APLICADAS: `20260919_restore_rbac_helper_execute_v1`, `20260919_fix_digest_search_path_v1`, `20260919_reconciliation_cases_write_hardening_v1`, `20260919_financial_reversal_paths_v1` (reescrita), `20260919_import_batch_adapter_lineage_v1` (reescrita).
- JÁ APLICADA externamente (ChatGPT): revogação de TRUNCATE/REFERENCES/TRIGGER (`20260919_revoke_excess_table_privileges_v1`).

### Adicionado — 19/09/2026 (LONG-RUN parte 3)
- `/app/financeiro`: lista de casos com filtros e `/app/financeiro/casos/[id]` com ledger ORIGINAL → REVERSÕES → SALDO LÍQUIDO, evidência/fonte/referência, reversão parcial/total via RPC e resolução humana (só status + justificativa; resolved_by/at do banco). Valores como texto decimal (sem float).
- `src/lib/finance/ledger.ts`, `prepareImport` com detecção de formato por conteúdo, `conflict-persist.ts`, vetores de comissão (60 aleatórios vs Postgres, 0 divergências).
- Harnesses SQL rollback-only: E2E financeiro (44), tenant A/B adversarial (19), conflitos (24), helper+lineage (32).
- Auditorias `docs/audits/AUDIT-2026-09-19-SECURITY-DEFINER.md` e `AUDIT-2026-09-19-E2E-LIVE-BLOCKERS.md`.

### Segurança — 19/09/2026 (PREPARADAS, NÃO APLICADAS)
`20260919_rbac_helper_security_invoker_v1`, `20260919_import_batch_adapter_lineage_v1` (reescrita: schema private), `20260919_financial_read_rbac_v1`, `20260919_fix_import_matching_uuid_aggregate_v1`, `20260919_import_apply_rls_v1`, `20260919_import_identity_case_normalization_v1`, `20260919_import_conflicts_v1`.
LIVE (aplicadas pelo ChatGPT): `revoke_excess_table_privileges_v1`, `restore_rbac_helper_execute_v1`, `fix_digest_search_path_v1`, `financial_reversal_paths_v1`, `reconciliation_cases_write_hardening_v1`.

### Corrigido — 19/09/2026
- Ingestão rejeita mesmo arquivo já importado em outra fonte; extensão do arquivo não decide mais o parser (conteúdo decide).

### Adicionado — 20/09/2026 (closure wave)
- `/organizacao` (seleção explícita de organização), `resolveActiveMembership`/`scopeToOrganization`, `/app/leads`, executor de integrações outbound com adapter fake, harnesses SQL rollback-only (E2E financeiro agora com colunas/multi-org, leads 29, resolução 17).
- Auditoria `docs/audits/AUDIT-2026-09-20-CLOSURE-WAVE.md`.

### Segurança — 20/09/2026 (PREPARADAS, NÃO APLICADAS)
`20260920_column_security_and_tenant_derivation_v1`, `20260920_reconciliation_resolution_immutability_v1`, `20260920_leads_v1` (+ `20260919_import_conflicts_v1` ainda pendente).
Achados: leitura por agent de colunas econômicas; role NULL contornando `not in` nos readers privados (corrigido antes de aplicar); nota/autor/data de resolução reescritos com status inalterado; refresh órfão de caso resolvido; 9 funções com `limit 1` de membership.

### Adicionado — 21/09/2026 (operational integration wave)
- Executor outbound reescrito sobre `RunRepository` (Supabase + gêmeo em memória), contrato de provider com `CapabilityManifest`, gate de evidência, redactor, logger whitelist, provider fake roteirizado (11 comportamentos), registro de homologação, `/app/integracoes`.
- Harnesses: `integration-runs-rollback.sql` (111), `operational-e2e-rollback.sql` (Lead→…→Reconciliation com todas as roles).
- Auditoria `docs/audits/AUDIT-2026-09-21-OPERATIONAL-INTEGRATION-WAVE.md`; contrato de homologação `docs/integrations/2TECH-BUSCACONTRATO-HOMOLOGATION.md`.

### Segurança — 21/09/2026 (PREPARADAS, NÃO APLICADAS)
`20260921_integration_run_state_machine_v1`, `20260921_operational_pipeline_write_hardening_v1`.
Achados: esteira gravável por qualquer membro (forjar histórico / caso `paid`); ledger de integração sem máquina de estados; payload bruto de provider legível por todo membro; segredo persistível em metadata/artefato/erro.

### Adicionado — 22/09/2026 (worker + scheduler + governed retry/cancel)
- `src/lib/integrations/{worker,worker.server,metrics}.ts`, rota `POST /api/integrations/dispatch` (Bearer, desabilitada sem segredo), ações de servidor `retryRun` / `cancelRun` / `reexecuteRun`, UI `/app/integracoes` com Nova tentativa / Cancelar / Nova execução, RunRepository com `enqueue` / `listDispatchable` / `reexecute`.
- Harness `tests/security/worker-governance-rollback.sql`; testes unitários `worker.test.ts` (21).
- Auditoria `docs/audits/AUDIT-2026-09-22-WORKER-GOVERNANCE-WAVE.md`; deploy do worker em `docs/integrations/WORKER-DEPLOYMENT.md`.

### Segurança — 22/09/2026 (PREPARADA, NÃO APLICADA)
`20260922_worker_governance_v1`: corrige `transition_operational_case` (regressão do hardening LIVE), governa escrita de `proposals_v2` e `customer_timeline_events`, adiciona enqueue/dispatch/reexecução.

### Adicionado — 23/09/2026 (regressão LIVE + prova do worker + prontidão de scheduler)
- Dispatch como função pura (`handleDispatchRequest`), guard do fake por allow-list, despacho escopado por adapter, orçamento de tempo do ciclo, histórico de tentativas, erros classificados na UI de operação e de integrações, linhagem visual (execução original / nova execução / motivo).
- Testes: `worker-hardening.test.ts` (arquitetura, dispatch auth, matriz do guard, backpressure/starvation, cancel vs fencing, histórico, repositório real sobre ponte RPC, contrato RPC×SQL).
- SQL: harnesses rodados contra o estado LIVE sem preludes; novos `worker-dispatch-hardening-rollback.sql` e `proposal-paid-evidence-rollback.sql`.
- Docs: `docs/audits/AUDIT-2026-09-23-LIVE-REGRESSION-AND-CLOSURE.md`, `docs/PILOT-GAP-ANALYSIS.md`, seção de scheduler em `docs/integrations/WORKER-DEPLOYMENT.md`.

### Segurança — 23/09/2026 (PREPARADAS, NÃO APLICADAS)
`20260923_worker_dispatch_hardening_v1`, `20260924_confirm_paid_replay_v1`. Achados: starvation de dispatch por adapters irrecuperáveis; histórico de tentativas apagado no retry; mensagem de falha "secreta" travava o run; replay de PAID não idempotente.

### Adicionado - 24/09/2026 (onda de prontidao para piloto)
- Equipe (`/app/equipe`): convidar, reenviar/cancelar convite, alterar perfil, desativar/reativar acesso, trilha de auditoria. Fluxo de convite completo: `/auth/definir-senha`, `/auth/confirm`, aceite no `/access-pending` e `/organizacao`.
- Menu por perfil, dashboard piloto (leads, integracoes com atencao, conciliacoes pendentes, estados `indisponivel`), politica central `canViewCommission`, rotulo `LOCAL / TESTE`, painel de prontidao do worker, `GET /api/health`.
- Testes: `team-access-rollback.sql` (131), `pilot-e2e-rollback.sql` (45), unit 171. Runbook de ativacao e modos de falha do worker/scheduler em `docs/integrations/WORKER-DEPLOYMENT.md`.

### Seguranca - 24/09/2026 (PREPARADA, NAO APLICADA)
`20260925_team_access_lifecycle_v1`. Achado: nao havia caminho governado para gerir equipe e o e-mail de convite nao tinha handler no app.

### Adicionado - 24/09/2026 (fechamento do piloto, onda 2)
- Recuperacao de senha (`/login/recuperar`), historico de tentativas por execucao, painel "Precisa da sua atencao", rotulos da esteira, cache do health, dashboard sem consultas fora do perfil, simulacao via RPC (com fallback temporario).
- Runbooks: `docs/runbooks/AUTH-AND-INVITE-RUNBOOK.md`; cadencia do worker em `docs/integrations/WORKER-DEPLOYMENT.md`.
- Testes: unit 189, `simulation-governance-rollback.sql`, `pilot-e2e-v2-rollback.sql` (39), `membership-policy-merge-rollback.sql` (12); regressao LIVE: equipe 83, paid replay 15.

### Seguranca - 24/09/2026 (PREPARADAS, NAO APLICADAS)
`20260926_simulation_governance_v1` (simulacoes forjaveis com comissao arbitraria) e `20260927_membership_select_policy_merge_v1` (advisor WARN de performance).

### Adicionado - 25/09/2026 (fechamento do piloto, onda 3: 1 operador real)
- Feedback humano por codigos, upload com verificacao de bytes, busca, menu por perfil, dashboard do operador, rotulos de proposta/simulacao, botoes anti duplo clique, validacao de CPF.
- Worker: sweep de runs orfaos antes de listar. Documentos: `docs/pilot/*` (checklist, setup do Owner, guias do operador e do supervisor), auditoria da onda 3.
- Testes: unit 211; `revoked-actor-dispatch-rollback.sql` (6 bug / 22 corrigido); chain E2E LIVE 35.

### Seguranca - 25/09/2026 (PREPARADA, NAO APLICADA)
`20260928_revoked_actor_dispatch_v1`: starvation do dispatch por runs de ator revogado CONFIRMADA.

### Adicionado - 25/09/2026 (onda 4: implantacao e tenant)
- `/app/catalogo` (rotas, tabelas, versoes, checklists, etapas padrao) e `/app/configuracao` (status da configuracao); rota de plataforma para o catalogo de referencia; bootstrap de organizacao com CNPJ e guarda de nome parecido; env fail-closed; `npm run preflight`; limite de upload 4 MB.
- Docs: `docs/deployment/*` (variaveis, auth/SMTP, runbook de implantacao, rollback, drift), `docs/pilot/SMART-HUMAN-ACCEPTANCE-TEST.md`, `SMART-PILOT-INCIDENTS.md`.
- Testes: unit 229; `catalog-publish-rollback.sql` 40/40.

### Seguranca - 25/09/2026 (PREPARADA, NAO APLICADA)
`20260929_catalog_publish_v1`: publicar tabela/checklist era impossivel sem SQL; INSERT permitia versao ja publicada.

### Adicionado — 20/09/2026 (Next wave V3, preparado)

- CEP automatico no cadastro/edicao de cliente (rota `/api/cep`, ViaCEP, sem chave); passo a passo em `/app/comercial`.
- Migrations preparadas (nao aplicadas): `20261004_commercial_bulk_import_v1` (importacao atomica), `20261005_ai_import_metering_v1` (memoria de mapeamento + creditos/metering de IA), `20261006_action_center_v1` (Central de atencao); harnesses rollback-only.
- Biblioteca `src/lib/ai-import` (provider-agnostic, adapter Gemini sem chave) e `src/lib/attention-rules.ts`; pagina `/app/atencao`.
- Auditoria e desenho da integracao de payout: `docs/audits/AUDIT-2026-09-20-NEXT-WAVE-V3.md`.


### Alterado — 20/09/2026 (reestruturação de produto V1)
- Menu principal reorganizado por áreas de negócio.
- Adicionados hubs CRM, Operacional, Cadastros e Relatórios usando módulos já existentes.
- Nenhum DDL, dado real, secret ou regra financeira alterados.
- Protocolo de tripla revisão e economia de Claude registrado em RULES/CLAUDE-LONG-RUN.
- Roadmap consolidado em `docs/PRODUCT-UX-RESTRUCTURE-V1.md`.


### Auditado — 20/09/2026 (pré-Wave B)
- Schema LIVE revisado em modo somente leitura.
- Confirmado reuso possível de commercial_entities/relationships/channels, network_split_rule_versions e commission_rule_components.
- Lacunas registradas: vendedor/perfil comercial e fatores versionados.
- Nenhuma DDL aplicada; Claude não utilizado.


### Preparado — 20/09/2026 (Seller/SUB + Fatores)
- `20261007_seller_commercial_profile_v1.sql`: Grupo de Vendedor ≠ Grupo de Comissão, cadastro PF/PJ/SUB e regra SUB versionada.
- `20261008_commercial_factors_v1.sql`: fatores daily/fixed, batches versionados e resolver para CRM.
- Dois contratos SQL adicionados.
- Ambos executados rollback-only sem erro; zero persistência.
- Publicação financeira/configuração protegida por RPC; inserts autenticados começam em draft.
- Vercel READY; Claude não utilizado.
- Aguardando autorização explícita para DDL LIVE.


### LIVE — 20/09/2026 (Seller/SUB + Fatores)
- Aplicadas `seller_commercial_profile_v1` e `commercial_factors_v1`.
- Contratos pós-apply passaram.
- Security advisor sem WARN/ERROR novo.
- UI de Vendedores/SUB e Fatores adicionada; importação de fatores CSV/XLSX inicial disponível.
- Nenhum Claude utilizado.


### Preparado — 20/09/2026 (Componentes + Tipos de Contrato)
- Preparada camada component-aware de comissão: À Vista, Diferido, Bônus 1/2/3, Plástico e Seguro fixo.
- Suporte preparado para % e R$, regras por Grupo de Comissão, desconto/imposto e escopo organização/banco/convênio/tabela.
- Preparado gerenciamento tenant-aware de Tipo de Contrato com flags de esteira/comissão.
- Preparado pacote de índices das novas FKs de Seller/SUB/Fatores.
- Três contratos rollback-only passaram; zero persistência.
- Claude não utilizado.


### LIVE — 20/09/2026 (Componentes + Tipos de Contrato)
- Componentes de comissão, tipos tenant-aware e índices adicionais aplicados LIVE.
- Refin/Portabilidade incluído no catálogo global.
- Contratos pós-apply passaram; security advisor sem WARN/ERROR novo.
- UI de Tipos de Contrato e regras por componente iniciada.
- Claude não utilizado.


### Preparado — 20/09/2026 (Smart Commercial Import V1)
- Parser determinístico de planilha comercial adicionado.
- Modelo XLSX dinâmico passa a usar nomes reais dos Grupos de Comissão.
- RPC atômica preparada para catálogo/tabela/condições/componentes/fatores.
- Generic Repasse 1/2/3 é tratado como ambiguidade, não como grupo.
- 20261012 passou em rollback-only; zero persistência.
- Claude ainda não utilizado.


### LIVE/UX — 20/09/2026 (Smart Import)
- `smart_commercial_import_v1` aplicado LIVE.
- Contract pós-apply passou; security advisor sem WARN/ERROR novo.
- Tela guiada de importação inteligente adicionada.
- CSV/XLSX com prévia, perguntas condicionais e confirmação antes do RPC atômico.
- Repasse 1/2/3 legado nunca é associado silenciosamente a Grupo de Comissão.
- Tabela fica em rascunho após a carga.
- Claude não utilizado até este ponto.


### Estabilizado — 20/09/2026 (Smart Import build)
- Produção Vercel novamente READY.
- Experimento de cálculo econômico detalhado na prévia revertido após erro de build; core Smart Import preservado.
- Banco LIVE não sofreu rollback nem alteração adicional.
- Próximo trabalho transferido para Claude apenas por necessidade real de ambiente local: XLS legado/PDF + dependências + testes com arquivos reais.

### Adicionado — 20/09/2026 (Smart Import XLS + PDF)

- Leitura de `.xls` legado (`@e965/xlsx`) e de PDF com camada de texto (`unpdf`) para o Smart Commercial Import, reaproveitando o mesmo parser.
- Guardas de arquivo: formato por magic bytes, inspecao de zip, limites de tamanho/linhas/colunas, nome seguro.

### Segurança — 20/09/2026

- XLSX com mais de 1.000 linhas era cortado em silencio; agora recusado acima do teto. Coluna de dinheiro nao reconhecida recusa o arquivo. Datas de calendario invalidas recusadas.


### 19/12/2026 · Empresa e Unidade no cadastro de vendedores

Empresa somente leitura, matriz pelo tipo, unidades ativas da organização e consulta em Configuração. Sem alteração de esquema, permissões ou publicação. Validar em homologação antes da publicação.

19/12/2026 · Cadastro e edição de filiais ativas em Configuração. Nome e código por empresa, com validação de perfil e permissão, proteção da matriz e controle de edição concorrente. Sem exclusão ou migração. Tipos, três testes unitários, sete verificações do vendedor e simulação de gravação passaram. Próxima etapa em homologação com dois perfis e duas empresas.

### 19/12/2026 · Pessoas e fornecedores
Implementação isolada em codex/unidades-vendedores. Ver ADR de 19/12. Migração 20261219173000_fin_people_v1.sql preparada, sem aplicação em produção. PostgreSQL em memória com esquema mínimo e dados sintéticos, contrato de permissões e regressão de repasses, 64 testes selecionados, tipos, lint e renderização com fontes simuladas passaram. Lint usou detecção padrão de React. Testes reproduzíveis no arquivo tests/fixtures/fin-people-isolated.sql apenas em banco descartável vazio.
Homologar com o esquema integral, perfis reais, vendedor com conta alternativa, recebedor compartilhado, lote revertido e um pagamento manual já reconhecido. Validar também o filtro de envio do leitor do Gmail e o histórico sem atualizar comprovantes antigos. Sem publicação ou escrita em dados reais.

## 19/12/2026 — Repasse e cadastro de vendedores
Na branch codex/unidades-vendedores, acesso por seller_id, abertura explícita com validação da organização, atalhos de extrato, crédito e débito, filtros de contas e totais aprovados do período. Reutilizados os procedimentos existentes e mantida a aprovação por outra pessoa. Sem publicação.
Revisão de unidades, pessoas e fornecedores. Passaram 85 testes selecionados, verificação de tipos, lint e contrato de pessoas em banco isolado. Próximo passo em homologação com login e perfis distintos, conferir abertura concorrente, lançamentos e fechamento. Sem gravações em produção.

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


## 24/12/2026 — Matriz e filiais
Cadastro compartilhado com Configuração. Filtro de unidade na busca de vendedores, paginação e cadastro contextual. Preserva a matriz padrão e as permissões atuais. Sem migração de dados.

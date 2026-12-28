# CURRENT TASK — CORBAN SaaS (reset de produto)

**Atualização:** 07/11/2026 (auditoria 06/11 em produção pelo PR #209; Visão geral redesenhada no PR #210; visual "cores da empresa" em PR próprio). O histórico detalhado está no fim do arquivo; a seção "Estado (08/10/2026)" abaixo é antiga.
**Branch:** `main` (todas as entregas abaixo mergeadas e aplicadas em produção, md5 das migrations conferido).

## Estado (08/10/2026)
- Fase atual: **validação na operação real da Smart Promotora** e **primeira empresa cliente (piloto MAIS VALOR)**, sem cobrança. F11 (planos, cobrança, teste grátis, cadastro sozinho) espera essa validação.
- Entregas de 02 a 06/10/2026 (PR em bossprt/corban-saas):
  - #70–#77 tabelas NASP (Gov. Acre, Pref. Rio Branco, Refin igual ao Novo); importação de contratos por planilha com layouts NASP e PROSESP (WorkBank), CSV, ficha do cliente; PROPOSTA como ADE na PROSESP.
  - #74 repasse alterado só para o Administrador; #78/#79 repasse Diário (todos e padrão); #80 cadastro de vendedor não perde dados no erro.
  - #81 recálculo de comissão em lote; #82 pagar vendedores em lote com QR Code PIX; #83 contrato sem repasse fica concluído; #84 recebimento do 131259.
  - #85 documentos padrão por banco (opcionais) e mais de um arquivo por documento.
  - #86/#87/#90/#93 painéis: dono, operador, vendedor (celular) e "Meu painel de vendedor" para gerente/admin que vende.
  - #88/#91 contas a pagar: repetir x parcelar e intervalo em dias; #89 folha relançada em 4 meses.
  - #92 vendedor ligado a usuário da equipe de qualquer papel (GERDEAN e FRANCISCO JUNIOR ligados); #94 senha mínima 12 e nova tentativa de acesso ao portal.
  - #96 portal do corretor externo: "Meus contratos" (inclusive os digitados pela Smart), com a parte dele.
- Entregas de 07/10/2026:
  - Acesso da corretora externa (Fabiola): e-mail de login estava digitado errado; corrigido direto no Auth (dado pessoal, sem migration), senha redefinida pelo dono, login confirmado. #97 mensagem de senha recusada diz "mínimo 12".
  - #98 Bevicred: botão "Testar conexão" (Configuração > Bevicred, só admin da Smart), código de parceiro e API KEY como segredo na Vercel; conectou (ADR-0050). Fase 2 parada: a Smart não vende pela Bevicred; integração é para um futuro cliente, que precisará de credencial própria por empresa.
  - #99 FINTECH CORBAN: 35 tabelas / 61 linhas (FGTS, CLT Privado, INSS), produção própria, sem IR/imposto, repasse 65/80/50/25/10%. Tela de tabela mostra Valor Inicial e Valor Final.
  - #100 faixa de valor (ADR-0051): linha líquida compara com o valor liberado, bruta com o valor do contrato; importação de tabelas lê Valor Inicial / Valor Final e aceita linha sem taxa; exportação inclui tabelas com faixa.
  - #101 layout de importação de contratos FINTECH CORBAN (Id = ADE, tabela pelo IdTableComissao, FINALIZADA / PAGA = pago). Contrato 4184094 importado; comissão R$ 2.462,73 recebida e conciliada; Elves pago R$ 1.600,78.
  - #102 conta bancária nos recebimentos de comissão e nos repasses (importar relatório, recebimento manual, pagar vendedores); 33 recebimentos e 11 repasses antigos marcados na C6 (decisão do dono). #104 repasse de 11/09 (Fabiola, R$ 800,00) lançado e marcado na C6.
  - #103 Financeiro > Contas bancárias > Ver movimentações (saldo dia a dia, Excel) e filtro por conta em Contas a pagar e receber.
- Entregas de 07–08/10/2026 (multiempresa):
  - #106 revisão de segurança entre empresas (ADR-0052): RLS em 92 tabelas, storage por pasta da empresa, chave de serviço só após verificação; teste `tests/security/tenant-isolation-sweep.sql` (empresa B lê todas as tabelas e chama todas as funções com ids da A). Achado e corrigido: 5 funções pulavam a recusa para quem não é da empresa (`caller_role_in ... not in`); tipos de contrato próprios filtrados pela empresa ativa.
  - #107 /platform > Nova empresa: o administrador da plataforma cria a empresa e o login (e-mail e senha) do primeiro administrador; ele cria equipe e vendedores.
  - 08/10/2026 00:21: empresa **MAIS VALOR** criada pelo dono (7 papéis, 15 módulos, 8 etapas, admin sem outra empresa). Admin criado sem "pedir nova senha no primeiro acesso": orientar a trocar pelo "Esqueci minha senha".
  - #109 aceite dos termos de uso na tela: a plataforma publica cada versão (texto do advogado, imutável, SHA-256); sem versão publicada nada muda; publicada, a empresa que não aceitou vai para /termos (admin aceita em nome da empresa, demais usuários aguardam); aceite com usuário, data/hora, IP, navegador e hash, imutável; versão nova pede novo aceite. Em produção: nenhuma versão publicada ainda.
  - Rascunho dos Termos de Uso e Política de Privacidade (documento Claude Docs "Corban — Termos de Uso e Política de Privacidade (rascunho)", privado do dono): 10 seções + lista para o advogado. Fornecedor por enquanto SMART PROMOTORA LTDA; depois a empresa de projetos MicroSaaS (troca = nova versão dos termos).
  - #111 Vendas: "Encerrar campanha" (leads em aberto → Perdido "Campanha encerrada", com histórico) e "Excluir campanha" (só sem proposta/venda, nome digitado; clientes ficam), no histórico da equipe. Campanha "teste" (13 leads) excluída pelo dono em 08/10/2026 01:59; clientes intactos (1.165). Resta 1 lead manual em Negociando criado às 02:00 (provável teste do dono).
  - #113 simulador por fator (ADR-0053): convênio e operação primeiro, simula por valor ou por parcela (parcela = valor × fator; valor = parcela ÷ fator, cortado no centavo), compara todas as tabelas do convênio com fator valendo (diário da data, fixo publicado ou coeficiente da linha), melhor primeiro; refin/portabilidade com saldo devedor e troco; "Usar esta" grava a simulação recalculada no servidor. Tela de Fatores: "Valendo hoje", alerta de diário sem fator, agendados, histórico, ativar/desativar. Migration `20261008060304_simulator_offers_v1` (md5 conferido). Em produção: 0 fatores cadastrados; o simulador não mostra tabelas até o dono cadastrar.
  - #115 importar Fator Price do banco (ADR-0054): fator pelo código da tabela no banco, vale para todas as promotoras (Bevicred, Efetivamais...); conferência na tela antes; um fator publicado por dia útil; sábado, domingo e feriado sem fator. Migration `20261008141157_factor_price_import_v1` (md5 conferido); 79 de 83 tabelas Daycoval com código (sem: 4 AUTORREGULAÇÃO). Dono importou 4 planilhas Daycoval Gov. Acre em 08/10: 33 tabelas, 660 dias (08/10 a 06/11/2026), 2.500 fatores, conferidos 100% contra as planilhas. Sem fator: Portabilidade 784961–784969 e 794324 (indisponíveis, decisão do dono) e AUTORREGULAÇÃO.
  - #116/#117 campo de arquivo visível (botão, arrastar, nome) em Fatores e nas outras 8 telas de envio (`FileDrop`).
  - #118 simulador: campo "Tabela" (padrão Todas; segue convênio e operação; só tabelas com fator; mesma tabela do banco = uma opção); simular sem cliente (cliente só para gravar).
  - #120 Vendas: lead no painel lateral sobre o quadro (abas Resumo, Simular, Ficha do cliente, Propostas); "Venda fechada: enviar para a esteira" cria a proposta preenchida pela simulação e o lead vai para Proposta; lead sem cliente pede CPF; ações voltam ao painel (só caminhos de Vendas); "Simulador" no menu de Vendas e botão "Simular" no topo. Sem mudança no banco.
  - #122 "Venda fechada" cria a proposta, prepara o checklist do banco e, sem documento obrigatório faltando, envia para a Fila de digitação; Esteira com bloco "Antes da fila" (rascunho, documentos pendentes, pronta) e "Cancelar" com motivo (não apaga; motivo vira anotação; lead volta para Negociando). Migration `20261008200952_cancel_proposal_before_queue_v1` (md5 conferido). Teste do dono (Maria das Graças): proposta criada às 15:08 e cancelada pelo dono às 20:38 com motivo "era teste" (não apagada; lead voltou para Negociando; sem repasse).
  - #123 layout de importação de contratos Hope (relatório BuscaContrato): ADE = NumeroContrato, tabela pelo nome, "PAGO AO CLIENTE" = pago na DataStatusBancoCliente; colunas de comissão da promotora ignoradas; parcela 0 = não informada (todos os layouts). Contrato 143413 importado pelo dono em 08/10: corretor alterado (comissão calculada: Hope 15% = R$ 772,08, imposto 6%, corretor 9,16% = R$ 471,48), recebimento manual de R$ 772,08 em 05/10 na C6 conciliado; repasse alterado para 10% (ajuste +R$ 43,24 = R$ 514,72, aprovado, não pago).
  - #125 Esteira: "Antes da fila" em cartões (sem rolagem lateral); "Cancelar" abre confirmação abaixo do cartão com cliente, valor, prazo, parcela e data, motivo, "Sim, cancelar" / "Voltar" (pedido do dono: perdia o cliente de vista ao rolar).
  - #127 Contratos: setinha abaixo da caixinha de cada contrato com menu de alterações rápidas em janela sobre a lista (Alterar vendedor, Alterar/Ver comissão ou Cadastrar comissão com o motivo e o campo que resolve, Dados do contrato, Alterar ADE, Documentos, Observações, Abrir contrato); trocar vendedor de vários marcados; totais líquido e bruto dos filtrados; etiquetas (pago/não pago ao vendedor, físico, pendência). Alterar ADE: `20261009015632_contract_ade_edit_v1` (md5 conferido; ADE repetida recusada; número anterior continua achando o contrato nos relatórios).
  - #128 Associar proposta (ADR-0055): banco, nº/ADE e/ou CPF, nome, vendedor; o contrato que chega (qualquer importação, cadastro, portal) recebe o vendedor associado no lugar do da planilha (decisão do dono), pelo nº no mesmo banco ou, sem nº, pelo CPF só para contrato novo; contrato que já existe com o nº recebe na hora; uso único; cancelar com motivo. `20261009025438_proposal_seller_links_v1` (md5 conferido).
  - #130 Sugerir melhoria: botão no menu de todas as telas; tipo (melhoria, erro, dúvida), título, descrição, tela de origem; protocolo MEL-AAAA-NNNN; cada usuário vê as suas, admin da empresa todas da empresa; /platform → "Solicitações de melhoria" (situação + resposta; "Não será feita" exige motivo); histórico imutável; até 20/dia por usuário. `20261009040423_improvement_requests_v1` (md5 conferido).
  - #132 MEL-2026-0001 (primeira solicitação, do dono): Contratos esconde canceladas e recusadas por padrão, botão "Mostrar canceladas e recusadas (N)"; respondida como Entregue em 09/10. Segurança: login e outros formulários enviados por JavaScript passaram a POST (antes, enviados antes de a página carregar, iam como GET com a senha no endereço); teste unitário garante. Não dá para ver nos registros da Vercel (acesso recusado) se isso ocorreu em produção: orientado o dono a trocar a senha por precaução.
  - #134/#135 velocidade (dono: cliques demoravam): causa medida = telas montadas em Washington (iad1) com o banco em São Paulo (~0,13 s por consulta) e a conferência de acesso (6 consultas em fila) repetida 4+ vezes por tela. Agora a conferência roda 1 vez por clique (cache do React) com as consultas independentes em paralelo (local: 41 → 32 consultas no painel do lead), e as funções da Vercel rodam em São Paulo (`vercel.json` regions gru1; produção confirmada gru1::gru1). Reversão: remover `regions`.
  - #138 código da tabela no banco preenchido sozinho ao criar/importar/renomear tabela (número no fim do código do sistema ou no início do nome; código digitado é mantido) e campo na tela da tabela; antes só as Daycoval de 08/10 tinham (a MAIS VALOR não conseguiria importar a Fator Price). `20261009052702_table_bank_code_auto_v1` (md5 conferido; 114 tabelas com código: 79 Daycoval + 35 FINTECH). Conferido 09/10: as outras entregas valem para todas as empresas (mesmos 15 módulos), exceto o teste da Bevicred (só Smart) e os layouts de contratos, que exigem o banco com o mesmo nome (NASP, PROSESP, FINTECH CORBAN, Hope; FINTECH também os nomes das tabelas).
  - Custo da Vercel (09/10): ciclo ~20/09–20/10 com crédito Pro de US$ 20 esgotado e US$ 1,60 sob demanda; quase tudo é montagem de versões (103 h de CPU, máquina Elastic até 30 vCPUs); o uso do sistema ~US$ 0,37. Dono trocou para Basic (2 vCPUs); `vercel.json` `ignoreCommand` pula montagem quando só muda documentação; CURRENT-TASK atualizado no PR da entrega. Medir o tempo de montagem na Basic (se > ~10 min, Standard). Sugerido ao dono definir teto em Spend Management. Dono definiu teto de US$ 30 no Spend Management (pausa desligada) em 09/10.
- Entregas de 12/10/2026:
  - #141 API de contratos para o NASP (ADR-0056, migration `20261013045254_api_contracts_v1` aplicada em produção 12/10, md5 conferido): `POST /api/v1/contracts`; respostas às 9 perguntas da oferta do NASP no PR. Depois de aplicar: criar a chave de uso "Contratos" (admin da Smart), cadastrar as correspondências de tabela "Normal - Efetivo / Pensionista" + refinanciamento → "NASP - Gov. Acre - REFIN - NORMAL" e + compra_divida → "NASP - Gov. Acre - COMPRA NORMAL" (com aprovação do dono), conferir os nomes dos agentes do NASP contra os vendedores do Corban.
  - 13/10: merge #141 e rota no ar (401 sem chave, OpenAPI com /contracts). Correspondências "Normal" cadastradas (`20261013050209_nasp_table_aliases_smart_v1`, md5 conferido). Tabela "Prefeitura Normal - Efetivo / Pensionista" criada com a regra da Normal do Governo (novo, refin e compra de dívida; `20261013052608_nasp_rio_branco_normal_table_v1`, md5 conferido). Dono já entregou a chave "Contratos" e a lista de agentes ao NASP (13/10). 13/10: primeiro envio do NASP: 4 contratos Pagos (vendedor achado, comissão calculada) e 1 compra de dívida recusada (table_not_found); compra de dívida adicionada às 8 tabelas Temporário/Comissionado (igual ao novo, base bruto; `20261013054347_nasp_compra_divida_lines_v1`, md5 conferido); NASP reenvia. Regra do dono 13/10: novo e refinanciamento sobre o líquido, compra de dívida sobre o bruto. Corrigido (`20261013055148_nasp_commission_base_v1`, md5 conferido): API grava bruto como valor do contrato e líquido como valor liberado; COMPRA NORMAL e compra da Normal da Prefeitura passam ao bruto. 4 migrations de 21/09 com nome provisório renomeadas para a versão aplicada (não havia nada pendente em produção).

- 13/10: planilha de produção PROSESP: 6 de 10 linhas OK; novo de 12 meses criado na PROSESP Gov. Acre Temporário (8%, `20261013194510_prosesp_temporario_novo_12_v1`, md5 conferido). "Automática" era o rótulo do Corban para etapa não reconhecida; as situações reais eram ANDAMENTO e CONFERÊNCIA, agora Em análise no banco (dono). A tela mostra o texto da planilha quando não reconhece.

- 13/10: "Desfazer pagamento" no repasse (ADR-0057, `20261013230214_payout_reversal_v1`, md5 conferido): os 5 pagamentos de 13/10 (R$ 1.009,48, sem PIX) foram desfeitos; saldos de volta; o dono paga de novo quando fizer o PIX.

- 13/10: QR Code só dos marcados (#149). Lotes de pagamento (ADR-0058, `20261014000452_payout_batches_v1`, md5 conferido): lista, detalhe com contratos, Excel, PDF e "Desfazer lote"; 7 lotes antigos. Até o merge da tela, a confirmação em lote antiga cria um lote por pessoa.

- 14/10: tipo de comissão "Gratificação" (igual ao Bônus nos grupos da Smart; `20261014052051_commission_gratification_v1`). Ativada também na MAIS VALOR a pedido do dono (4 grupos, `20261014052220_commission_gratification_mais_valor_v1`).

- 14/10: comissão recebida lançada à mão por contrato (setinha > Alterar/Ver comissão; % líquido, % bruto ou R$; ADR-0059, `20261014053535_manual_received_commission_v1`). Para a Gratificação render repasse ao vendedor, a tabela precisa ter os valores dos grupos na coluna Gratificação.

- 14/10: confirmar relatório de comissão passa os contratos do relatório para pago ao cliente e libera o repasse (ADR-0060); contratos sem vendedor ou sem comissão calculada ficam no quadro "Conferir" do relatório.
- 17/10: Dashboard — cada número abre só os contratos dele (Esteira agora por situação, parados além do prazo, banco há mais de 30 dias, recebido no período, sem vendedor/sem banco). Só tela, sem migration.
- 17/10: lote de pagamento mostra banco, convênio, produto, liberado e data paga ao cliente de cada contrato (tela e Excel) e lista os contratos de cada saque do saldo (mais antigos primeiro, "pago em parte"; ADR-0061, `20261017190216_payout_batch_contract_details_v1`; teste `payout-batch-contract-details.sql` 7/7).
- 19/10: "hoje" em Brasília nas 30 funções que liam a data (antes UTC: entre 21h e 24h virava amanhã); anon sem execução/leitura sobrando; `pay_account_in_batch` com checagem própria; 81/81 testes SQL locais.
- 20/10: CRM fase 1 (tarefas por lead, registrar contato, etapas da empresa, leads parados, lista "Não perturbe" com importação do banco; ADR-0062). Pendente: consulta Lemit (aguarda documentação da API), plano para ficar à frente da StormFin/New Corban.
- 20/10: importação de contratos atualiza a etapa dos que já existem (só para frente; Paga nunca muda; valores/vendedor/comissão nunca mudam).
- 20/10: relatório de comissão confere o arquivo antes de importar (prontos x sem vendedor/sem comissão/já recebido/não encontrado).
- 21/10: ranking de vendas e painel da equipe com modo TV (plano fase 2). Próximas fases do plano: WhatsApp oficial, oportunidades de refin/portabilidade, discadora, bancos; Lemit aguarda documentação.
- 21/10: relatórios de pagamento de comissão em A4 (resumo do lote, demonstrativo por pessoa, relatório por pessoa e período).
- 24/10: lista "Não Perturbe SP" do Lemit (só DDD 68, importada pela tela, substitui a anterior). Consulta por CPF do Lemit (completar cadastro) aguarda o dono gerar a chave; a chave é digitada só na tela.
- 27/10: vendedor interno (sem CPF/CNPJ próprio, celular e e-mail opcionais) para canais da própria empresa; criar "TRAFEGO PAGO - SMART PROMOTORA" no grupo Smart Promotora (produção própria, comissão toda da Smart) depois do merge.
- 27/10: tabelas do Banco Valor (Valor Financiamento) importadas em rascunho: 16 tabelas (8 em Prefeitura de Rio Branco, 8 em Governo do Acre), À Vista até 6% e o resto Bônus, imposto 6%, vendedores após o imposto (Parceiro/Corretor 55%, Balcão 50%, Call Center 25%, Afiliado 10%). Publicar com início 01/01/2026 pelo novo "Publicar todas" depois do merge. Depois: lançar os contratos do Valor de set/out; relatórios do Valor vêm em PDF (importação de relatório só lê XLSX/CSV).
- 27/10: publicar tabelas em lote (na importação e na lista de Tabelas).
- 27/10: Banco Valor: 16 tabelas publicadas (início 01/01/2026). Relatórios do Valor conferidos: agosto (11) e setembro (8) estão no legado 2tech e já foram pagos aos vendedores (não viram proposta); lançadas como propostas pagas as que faltavam: 4 de setembro e 6 de outubro (5 sem vendedor; 519709 com vendedor pela "Associar proposta"). Pendente: o dono definir o vendedor das 9 sem vendedor; registrar o recebimento do Valor (relatório vem em PDF; importação de relatório só lê XLSX/CSV).
- 28/10: filtro De/Até de Contratos no dia de Brasília.
- 28/10: importação de relatório lê PDF e aceita à vista + bônus juntos (soma por contrato). Dono definiu vendedor das 9 propostas do Valor. Próximo: dono importa os PDFs de setembro e outubro em produção (linhas do legado 2tech ficam "Não encontrado" e devem ser ignoradas: já pagas); tarifa TED de R$ 8 por relatório não entra no recebimento.
- 30/10: MAIS VALOR (sub da Bevicred no C6) recebe 100% da tabela Bevicred. Repasse por grupo, só sobre a comissão à vista e a gratificação, sem diferido: Afiliado 20% da comissão, Parceiro 50% da comissão, Balcão 5% da gratificação, Corretor 47,5% da gratificação. A gratificação recebida varia por contrato e é digitada na proposta. Os grupos já se cadastram em Comercial > Grupos. Construído: a importação de tabelas lê a tabela da Bevicred do jeito que vem do portal. Depois do merge, a MAIS VALOR importa com os usuários dela (banco C6, base a confirmar com ela).
- 30/10: #171 em produção. A MAIS VALOR importou 92 tabelas Bevicred (C6 Bank) e os grupos dela estão com "Coluna Empresa" (Afiliado 20% à vista, Parceiro 50% à vista, Corretor 47,5% gratificação, Balcão 0%, por decisão dela). Ainda não tem vendedores nem propostas. Correção: a tela da tabela passa a mostrar o repasse de cada grupo pela regra do grupo.
- 30/10: #172 em produção. A MAIS VALOR mandou a tabela Bevicred do Daycoval Gov. Acre, salva como .xlsx. Construído: o leitor reconhece a tabela da Bevicred em qualquer formato e lê o layout do Daycoval. Transferência entra como Compra de dívida, por decisão do dono. Depois do merge, ela escolhe o banco Daycoval na tela e importa (43 tabelas).
- 30/10: #173 em produção. A MAIS VALOR não salvava vendedor porque a empresa não tem Matriz (criada só no preenchimento de 21/09). Correção #174: migration `20261030203710_org_matrix_branch_v1` aplicada em produção em 30/10. A MAIS VALOR agora tem a Matriz e toda empresa nova nasce com ela. Ela pode cadastrar os vendedores.
- 30/10: #174 em produção (Matriz). Pedido do dono: o simulador ganha o campo Banco e o prazo passa a ser uma lista com os prazos que as tabelas têm. Construído e conferido na tela local.
- 30/10: #175 em produção (simulador). 02–03/11: pedido do dono, cobrança da mensalidade da MAIS VALOR (R$ 399,90, vence todo dia 3 a partir de 03/11, carência de 5 dias corridos, depois bloqueia todos os usuários). Spec `docs/superpowers/specs/2026-11-02-cobranca-mais-valor-design.md`, plano `docs/superpowers/plans/2026-11-03-cobranca-mensalidade.md`. Construído: migration `20261103054431_billing_v1` (contrato `tests/security/billing-contract.sql`, 22 verificações), Pix estático gerado pelo Corban, tela /mensalidade, aviso no app, bloqueio de telas, ações e API (402), /platform > Cobrança com Recebido/Estornar. Conferido na tela local com dados fictícios. 03/11: migration aplicada em produção (aprovação do dono); recebedor Pix (dados do dono, só no banco) e assinatura da MAIS VALOR gravados (R$ 399,90, dia 3, carência 5, início 11/2026). Mensalidade nov/2026 criada (MAISVALOR202611, bloqueia a partir de 09/11). Tabelas fechadas para authenticated/anon conferidas. O dono confirma o recebimento em /platform > Cobrança.
- 03/11: pedido do dono, a Gratificação é paga separada da comissão e digitada à mão; contratos com Gratificação davam divergência no relatório de comissão. Construído (aprovação do dono 03/11): migration `20261103155956_gratification_receipt_apart_v1` (ADR-0063, contrato `tests/security/gratification-receipt-apart-contract.sql`, 21 verificações). O recebimento à vista espera a comissão sem a Gratificação; a Gratificação é registrada à parte no contrato (Registrar recebimento > Gratificação); a parte do vendedor, supervisor e gerente na Gratificação é creditada só quando ela é recebida. Contratos já creditados com a Gratificação junto ficam no jeito antigo. Relatórios à vista em rascunho são conferidos de novo; recebimentos já confirmados não mudam (divergência aberta: aceitar com motivo na Conciliação). Conferido na tela local com dados fictícios; suíte de segurança local sem regressão (as 26 falhas antigas de dados de teste locais são as mesmas antes e depois). 03/11: #177 mergeado e migration aplicada em produção (aprovação do dono), versão 20261103155956, md5 das 6 funções igual ao local; nenhum contrato no jeito antigo; as 21 linhas do relatório à vista em rascunho passaram a conferir. Depois de confirmado o relatório (21 recebimentos conferidos, 13 contratos creditados, 8 sem repasse), o dono viu contrato com Gratificação ainda não recebida como "concluído · sem repasse". Construído (aprovação do dono 03/11): migration `20261103161732_gratification_pending_v1`, só exibição: contrato com Gratificação em vigor sem recebimento conferido mostra "aguardando Gratificação" (lista de contratos, ficha, filtro novo; sai de "Concluído"). Contrato teste com 28 verificações. 03/11: #179 mergeado e aplicado em produção (aprovação do dono), versão 20261103161732, md5 igual ao local; 6 contratos aguardando Gratificação (o 15162 entre eles). Contrato 15178: Gratificação recebida R$ 80,00 contra 6% (R$ 81,60), depois corrigida para R$ 80,00, continuava aguardando (recebimento divergente). Construído (aprovação do dono 03/11, "faça o sistema aceitar sozinho"): migration `20261103164924_receipt_auto_accept_corrected_v1`: recebimento divergente sem resolução é aceito pelo sistema quando o contrato é recalculado e o esperado fica igual ao recebido (resolução "Aceito pelo sistema...", com o usuário que corrigiu); roda uma vez para os já divergentes (em produção, só o 15178). Contrato teste com 37 verificações. 03/11: #181 mergeado e aplicado em produção (aprovação do dono), versão 20261103164924, md5 igual ao local; 15178 aceito pelo sistema, deixou de aguardar Gratificação; nenhum recebimento divergente em aberto; 5 contratos aguardando Gratificação.
- 03/11: pedido do dono, cadastrar os contratos do Valor Financiamento pelo PDF do relatório de comissão (o banco não manda outro arquivo). Construído (aprovação do dono 03/11, "escolhendo a tabela em cada linha"): layout "Valor Financiamento (PDF)" em Propostas > Importar contratos (ADR-0064). O produto do relatório diz o convênio ("CONSIG. EMPRESTIMO RIO BRANCO I" = Prefeitura de Rio Branco, tabelas Empréstimo); cada linha lista as tabelas que servem (tipo e prazo) e o dono escolhe a tabela e o vendedor; entram como pagas na data do crédito ao cliente; o mesmo nº não duplica. Produto sem layout (ex.: Governo do Acre) recusa o arquivo. Sem mudança no banco. Conferido com os 2 PDFs reais (5 contratos lidos certos, nada gravado) e na tela local com PDF fictício (3 cadastrados como pagos, reenvio mostra "já no Corban"; dados de teste apagados).
- 03/11: #183 mergeado e em produção. Sondagem só de leitura da API Bevicred com as 2 credenciais da MAIS VALOR (Sub e MAIS VALOR): ambas conectam; produção por banco (Sub: 59 no C6; MAIS VALOR: 12 no Daycoval), produção sintética diária, incentivos pagos, físicos pendentes. Plano aprovado: chaves por empresa na tela, esteira com Sincronizar e conferência (ficha do cliente só preenche campos vazios, decisão do dono), comissão recebida sempre com confirmação, automático diário depois. Construído (aprovação do dono 03/11, etapa 1): credenciais Bevicred por empresa em Configuração > Bevicred para o administrador de qualquer empresa (ADR-0065), migration `20261103235839_bevicred_credentials_v1` (contrato `tests/security/bevicred-credentials-contract.sql`, 17 verificações); chave no Vault, nunca volta à tela; Salvar e testar, Testar, Trocar chave. O teste antigo só da Smart (segredo na Vercel) sai: a Smart cadastra a chave pela tela. Conferido na tela local com chave fictícia (Bevicred recusou, erro na tela; linha apagada). 03/11: migration aplicada em produção (aprovação do dono), versão 20261103235839, md5 das 3 funções igual ao local; tabela e funções fechadas para authenticated, RLS ligada.
- 04/11: o dono viu os layouts de importação da Smart na MAIS VALOR. Correção (aprovada): `layoutsFor` mostra layout de banco só se a empresa tem o banco cadastrado (mesmo nome que a importação procura) e Bevicred só com credencial. Sem mudança no banco de dados.
- 04/11: layout Efetiva Mais para a Smart (aprovação do dono 04/11, ADR-0067). Relatório BuscaContrato (mesmo do Hope): banco da coluna "Banco", tabelas só da promotora Efetivamais (a Smart tem Daycoval pela Bevicred e pela Efetivamais com os mesmos códigos), pelo nome e depois pelo código no começo do nome. Situação por "StatusProposta"; data de pagamento só em contrato pago. Contrato com ADE na base antiga da 2tech fica de fora (todas as planilhas e PDF). Hope passa a ler "StatusProposta" também. Sem migration. Conferido na tela local com dados fictícios: 2 cadastrados (Paga com data, Em análise sem data), 1 da base antiga de fora, banco não cadastrado e tabela de outra rota com erro, nova conferência "já no Corban"; dados de teste apagados.
- 04/11: financeiro da empresa revisado por agente especialista (só leitura). Primeira entrega (aprovação do dono 04/11, imagem aprovada): Alterar lançamento em aberto pela função `fin_update_entry` que já existia, com motivo; histórico na linha; pagar várias de uma vez; totais clicáveis, visões em botões, formulário mais curto, abas reordenadas. Sem migration. Conferido na tela local com dados fictícios (lançar 3 repetidos, alterar valor e vencimento, histórico com antes e depois, pagar 2 de uma vez, desfazer baixa na visão de pagos); dados de teste apagados. Próximas etapas sugeridas, a aprovar: desfazer conciliação e voltar linha ignorada (migration); bloquear desativar conta do plano em uso; histórico do saldo inicial; aviso de linhas puladas e conta diferente no OFX; juros, multa, desconto, pagamento parcial e comprovante.
- 04/11: etapa 1 da revisão do financeiro (aprovação do dono 04/11, imagem aprovada): desfazer conciliação do extrato e voltar linha ignorada. Migration `20261104202734_fin_undo_reconciliation_v1` (ADR-0068): `fin_unmatch_line`, `fin_restore_line`, `fin_match_line` anota se pagou o lançamento e a conta anterior, nova `fin_statement_line_events`. Aplicada no banco local; contrato do financeiro 42/42 (11 checagens novas), varredura de isolamento e A/B adversarial sem falha; conferido na tela local com dados fictícios (conta volta em aberto, tarifa cancelada, linha ignorada volta); dados de teste apagados. Produção: migration aplicada em 04/11 (aprovação do dono), versão 20261104202734, funções, RLS e permissões conferidas.
- 04/11: etapa 2 da revisão do financeiro (aprovação do dono 04/11, imagem aprovada): conta do plano com lançamento em aberto não desativa; saldo inicial da conta bancária com motivo e histórico. Migration `20261104204438_fin_account_history_v1` (ADR-0069). Banco local: contrato do financeiro 50/50 (8 checagens novas), isolamento e A/B sem falha; o teste de fuso só acusa `start_online_simulation` no banco local (em produção passa). Conferido na tela local com dados fictícios (sem motivo recusa, com motivo grava antes e depois; desativar 4.4 com conta em aberto recusado); dados de teste apagados. Produção: migration aplicada em 04/11 (aprovação do dono), versão 20261104204438; 2 contas existentes com registro inicial, RLS, permissões e fuso conferidos.
- 04/11: etapa 3 da revisão do financeiro (aprovação do dono 04/11, imagem aprovada): avisos ao importar extrato OFX (conta do arquivo diferente da escolhida, lançamentos não lidos) com confirmação, e contagem de lidos, novos e já importados. Sem migration. Unitários 260/260 (2 novos). Conferido na tela local com OFX fictício (aviso de conta e de 2 linhas não lidas, importar mesmo assim, segundo arquivo com 1 novo e 1 já importado); dados de teste apagados. Próxima etapa sugerida, a aprovar: juros, multa, desconto, pagamento parcial e comprovante.
- 04/11: etapa 4 da revisão do financeiro (aprovação do dono 04/11, imagem aprovada): juros e multa, desconto, pagamento parcial (restante em aberto ligado) e comprovante na baixa. Migration `20261105003843_fin_settle_adjustments_v1` (ADR-0070): colunas `interest`, `discount`, `original_amount`, `remainder_of` em `fin_entries`; `fin_settle_entry` com valor pago, juros e desconto (devolve o id do restante); `fin_undo_settlement` devolve o valor original e cancela o restante em aberto; saldo, fluxo, DRE e conciliação pelo valor movimentado; bucket privado `fin-receipts`, tabela `fin_entry_receipts` e `fin_add_receipt`. Banco local: contrato do financeiro 66/66 (16 checagens novas), isolamento e A/B sem falha; fuso só acusa `start_online_simulation` no local. Unitários 260/260. Conferido na tela local com dados fictícios (R$ 2.000 vencido, pago R$ 1.046 com R$ 46 de juros e comprovante: restante R$ 1.000 em aberto, saldo −R$ 1.046, link do comprovante abre; desfazer volta R$ 2.000 e cancela o restante); dados e arquivo de teste apagados. Produção: migration aplicada em 04/11 (aprovação do dono), versão 20261105003843; função com fuso de São Paulo, anon sem acesso, RLS ligada, bucket privado com 2 políticas, nenhum lançamento existente alterado.
- 05/11: #195 em produção (migration `20261105204708_seller_signup_links_v1` aplicada antes do merge). Conferido em produção o lançamento de R$ 5.000 da Smart: o dono desfez a baixa e pagou de novo pela tela (12/10/2026, depois da abertura da conta C6 em 06/10); o saldo passou a descontar.
- 05/11: busca em Contas a pagar e receber (pedido do dono 05/11, imagem aprovada, presa à aba aberta): campo "Buscar" por descrição, fornecedor/cliente, documento e valor; respeita aba e filtros; caracteres da sintaxe do filtro são descartados (`src/lib/finance/search.ts`, 4 testes). Sem migration. Unitários 264/264. Conferido na tela local com dados fictícios (valor, documento, texto, aba sem resultado, texto malicioso sem efeito); dados de teste apagados. Limite: a busca diferencia acento ("ficticia" não acha "Fictícia"). #196 em produção 05/11.
- 05/11: busca sem acento (aprovação do dono 05/11): migration `20261106035526_fin_entries_search_text_v1` com `fold_text` (translate, imutável, sem extensão) e coluna gerada `fin_entries.search_text` (descrição + fornecedor/cliente + documento sem acento e em minúsculas); o app dobra o texto digitado igual e busca nessa coluna. Unitários 265/265. Conferido na tela local com dado fictício: "ficticia", "GRAFICA SAO" e "manutenção" acham "TESTE Manutenção fictícia / Gráfica São João"; dado de teste apagado. 05/11: migration aplicada em produção (aprovação do dono), versão 20261106035526; 223 lançamentos com search_text; anon sem acesso a fold_text.
- 06/11: correção da auditoria (G1, G2, E7) em /platform > Cobrança, branch `fix/plataforma-cobranca-valor`: valor da assinatura lido com `parseMoneyInput` ("399.90" não vira mais R$ 39.990,00), prévia "R$ X por mês" e confirmação antes de salvar; assinatura nova não começa em mês passado (banco recusa com `billing_starts_on_in_past`; existente mantém o seu primeiro mês); /platform mostra "Sem acesso" para quem não é administrador da plataforma. Migration `20261107043855_billing_starts_on_guard_v1` aplicada em produção em 07/11 antes do merge. Contrato `tests/security/billing-contract.sql` 27/27, unitários 272/272.
- 06/11: auditoria Financeiro/CRM/Vendedores (aprovação do dono 06/11), branch `fix/financeiro-crm-vendedores`: Conciliação calculada no banco (período em `received_on`, páginas, linha de totais); Financeiro > "A receber dos bancos" (todos os pagos sem recebimento à vista, qualquer idade, valor esperado, filtro por banco) com vários recebimentos numa confirmação só (tudo ou nada); números da home do Financeiro abrem a lista completa; novo lançamento não perde o que foi digitado no erro (valor zero com mensagem própria); período inválido no relatório de comissões por vendedor avisado no formulário; somas de dinheiro em centavos (financeiro da empresa, DRE, extrato, contas, Metas); tabelas do Financeiro e Metas rolam no celular; quadro de Vendas por coluna no banco (mais urgentes/novos primeiro, contagens reais); lead manual com CPF já aberto abre o existente; aviso duplicado no painel do lead; "Novo lead" no topo; Vendedores com busca (CPF não vai para a URL) e páginas; e-mails da equipe numa chamada; confirmação em Revogar (com mensagem de erro), Trocar link, Desativar acesso, Inativar e Recusar cadastro. Migration `20261107044307_finance_crm_queues_v1` (aplicada em produção em 07/11 antes do merge). Contrato `tests/security/finance-crm-queues-contract.sql` 25/25; unitários 271/271; tsc e lint limpos. Não feito aqui (área de outro agente): "Aprovar" para quem lançou e aprovação por grupo no Repasse; 404 da página de impressão.
- 06/11: auditoria do fluxo Vendas → Esteira → Contratos (E1 e itens graves do fluxo), branch `fix/fluxo-vendas-esteira-contratos`: nomes de situação únicos (`src/lib/contractStatus.ts`), filtro Situação de Contratos sem repetição e funcionando, "confirmada por evidência" só quando é; Venda fechada com vendedor e lead de origem (`close_lead_sale`), lead acompanha a própria proposta; aviso de falta de lista de documentos; links da ficha para lead, cliente e Repasse. Migration `20261107044031_lead_proposal_link_v1` aplicada em produção em 07/11 antes do merge.
- 06/11: Esteira e Contratos para o uso diário (auditoria G3, G4, E2, E6, E7, lentidão e celular), branch `fix/esteira-contratos-uso-diario` (depende do PR #204): listas, filtros, páginas e totais no banco (`pipeline_case_list`, `contract_list`), busca sem acento (Contratos, Esteira, Clientes), vendedor na Esteira, motivo obrigatório para Pendência/Recusada/Cancelada, prazo fora da tabela recusado, "Mover etapa" e cartões no celular em Contratos. Migration `20261107044229_contract_pipeline_lists_v1` aplicada em produção em 07/11 antes do merge.
- 06/11: filtro por prazo em Cadastros > Tabelas (pedido do dono 06/11, imagem aprovada com a coluna Prazos): campo "Prazo (meses)" (1 a 999; texto inválido é ignorado); a tabela entra quando alguma linha da versão mostrada cobre o prazo (term_min..term_max, ou term). Coluna "Prazos" ("12 a 120" ou um único prazo). `src/lib/commission/tableTerms.ts` (3 testes). Sem migration. Unitários 268/268. Conferido na tela local: 84 e 120 acham a tabela de 12 a 120, 999 não acha nada, "abc" é ignorado; nenhum dado de teste criado.
- 06/11: segurança do link de cadastro de vendedor (auditoria G1, G2, G4, E3, E6): CPF/CNPJ já em análise não substitui mais o pedido (recusa com mensagem neutra); limite por link 20/hora (era 30), teto de 200 mantido; "Recusar selecionados" e Recusar com confirmação; lista "Recusados nos últimos 30 dias" (nome, CPF, quem e quando); aviso do topo não passa para a próxima tela; pedido já decidido mostra "Este pedido já foi decidido". Migration `20261107043841_seller_signup_hardening_v1` aplicada em produção em 07/11 antes do merge. Contrato `seller-signup-contract.sql` 44/44.
- 06/11: segurança (auditoria comercial G1 e G2, aprovação do dono): Importar contratos só para quem tem `propostas.edit` além de criar contratos e clientes (Vendedor e Corretor externo não veem o botão nem a tela); busca na Bevicred e "lembrar vendedor/tabela" só para Administrador, Gerente ou papel com escopo "toda a empresa", conferido no servidor antes da chave de serviço. Validar documento: o banco recusa item do checklist criado já validado/dispensado e a troca do motivo da dispensa (a validação direta por vendedor já era recusada desde `20260918_rbac_hardening_v0`). Migration `20261107043958_document_validation_role_guard_v1` aplicada em produção em 07/11 antes do merge. Contrato `tests/security/document-validation-role-contract.sql` 15/15.
- 06/11: menu, navegação e páginas de erro (auditoria aprovada pelo dono): menu na ordem do dinheiro (Vendas · Esteira · Contratos · Financeiro · Repasse · Metas), "Dashboard" vira "Visão geral", barra do celular Hoje · Esteira · Contratos · Repasse; Central de atenção e Operação sob Hoje, Mensalidade (admin) e Plataforma (admin da plataforma) no rodapé do menu; Visão geral rotula "Dinheiro e contratos" com link para todos os alertas; páginas de erro com as cores do sistema, 404 e erro geral em português; /organizacao com uma empresa vai direto para /app; Operação pede confirmação em Rejeitado e Cancelar. Sem migration.
- 06/11: auditoria do financeiro, pagamento seguro do repasse (itens G1, D1, G2, E2, E9): "Pagar" na conta da pessoa mostra o valor exato que o banco grava (`payout_pay_now_amount`), pede confirmação e é recusado se o valor mudou; "Pagar vendedores" abre sem ninguém marcado, "Marcar todos" pula quem não tem PIX nem conta, confirmação com quantidade e total; confirmar o lote é uma chamada só, tudo ou nada, com a conta bancária na mesma transação (`pay_payout_batch`); "Marcar pago" pede a conta bancária e confirma; totais de lote (lista, detalhe, Excel) contam só os pagos, desfeitos à parte. Migration `20261107043940_payout_safe_payment_v1` aplicada em produção em 07/11 antes do merge.
- 06/11: contratos de cada comissão de vendedor (pedido do dono 06/11; depende do PR #202): "Ver contratos" em cada repasse (`/app/repasse/pagamento/[id]`, lote ou não) e em "Pagar vendedores"/"Pagar" antes de pagar, com a composição Soma dos contratos + outros lançamentos = Total pago (diferença mostrada); impressos e Excel do lote com rodapé separado. Migration `20261107044136_payout_breakdown_v1` aplicada em produção em 07/11 antes do merge. Contrato `payout-breakdown-contract.sql` 17/17; unitários 278/278.
- 07/11: auditoria 06/11 em produção pelo PR combinado #209 (#199 a #208). As 8 migrations foram aplicadas em produção antes do merge, nesta ordem: 20261107043841, 043855, 043940, 043958, 044031, 044136, 044229, 044307. Os arquivos foram renomeados para essas versões. Itens deixados para decisão do dono: cancelar cobrança criada por engano; os botões "Aprovar" do Financeiro que aparecem no Repasse; página 404 das impressões.
- 07/11: Visão geral redesenhada (direção "Demonstrativo" aprovada pelo dono, com a lista de parados da direção 2), branch `feat/visao-geral-demonstrativo`: pendências como frases com ação, resultado do período como conta que fecha, esteira com valor e atrasados, parados há mais tempo, vendedores e bancos em tabela, empresa nova com passo a passo; paleta clara em cinzas frios. Sem migration. Pesquisa de referências (Stripe, Mercury, Ramp, Linear, Attio, Conta Azul) e 3 maquetes antes de programar.
- 07/11: visual "cores da empresa", escolhido pelo dono entre maquetes (azul e laranja da Smart), branch `feat/visual-cores-empresa`. Tem cor principal e de destaque em variáveis, fonte Manrope, menu só com texto e Visão geral com gráficos em SVG (linha, rosca, meio círculo, degraus, barra por etapa). Sem migration. Próximo passo: cor e logo por empresa (migration em `organizations`, envio do logo e tela em Configurações), que depende da aprovação do dono.
- 10/11: zerar a comissão recebida num contrato (pedido do dono, contrato 2756344), branch `fix/comissao-manual-zerar`: marca `zeroed` em `proposal_manual_components`, migration `20261110170907_manual_commission_zero_v1` (aplicada em produção 10/11 com OK do dono). Mesmo dia: cores da Smart (#0b5fa8 / #f57c00) gravadas em produção com OK do dono; logo ainda vazia.
- 10/11: comissão zerada aparecia como "não calculada" (nenhuma linha gravada). Branch `fix/comissao-zerada-linhas`, migration `20261110194928_manual_commission_zero_lines_v1` aplicada em produção 10/11 com OK do dono. Dono recalculou o 2756344 pela tela (R$ 0 calculado).
- 10/11: comissão zerada ficava "aguardando comissão do banco". Branch `fix/comissao-zerada-sem-banco`, migration `20261110205134_zero_commission_skips_bank_v1` aplicada em produção com OK do dono; 2756344 agora "concluído · sem repasse".
- 10/11: tela para alterar/zerar a comissão recebida (janela Comissão + botão na página do contrato), branch `feat/comissao-recebida-tela`, só tela; no ar (#219).
- 10/11: Contratos mais rápido, branch `perf/contratos-lista-rapida`: `contract_payout_totals` calcula a situação do repasse numa consulta só (0,30 s → 0,07 s no banco, mesmo resultado). Migration `20261111000810_payout_totals_set_based_v1` aplicada em produção com OK do dono.
- 13/11: Plataforma em abas (Empresas, Cobrança, Melhorias, Documentos e termos), branch `feat/plataforma-abas`. Sem migration. "Ver de onde vem" nos totais de Contratos: imagem feita, dono decide depois (standby). Dono usa o Gmail para a Plataforma (o e-mail da Smart não é administrador da plataforma).
- 13/11: Importação do PDF "Prazos e Comissões" da Valor (Importação inteligente), branch `feat/valor-pdf-tabelas`. Sem migration. Pedido da M.S. CONSULTORIA LTDA (Valor; genéricos no Governo do Amazonas; "Gov Am" e convênio "M S Consultoria" inativados pelo dono). Testado local com o PDF real: 15 tabelas, 194 linhas.
- 13/11: PDF da Valor em vários convênios (caixas de marcar), branch `feat/valor-pdf-varios-convenios`. Sem migration. Testado local: 2 convênios marcados = 21 tabelas, 322 linhas.
- 13/11: Imposto (%) obrigatório na importação do PDF da Valor, branch `feat/valor-pdf-imposto`. Sem migration. Testado local: 6% gravado nas 322 linhas.
- 13/11: Desativar/Reativar tabelas (lista com caixas + botão na tabela), branch `feat/tabelas-desativar`. Sem migration. Em produção (OK do dono): 64 tabelas Valor antigas da M.S. arquivadas; regra Venda Loja v2 (coluna do próprio grupo 100%). Próximo (aprovado com imagem): contratos pelo PDF da Valor com vários produtos e tipo "Bônus" na baixa de comissões; "Pag.: 1" grudando na célula do PDF.
- 13/11: Contratos pelo PDF da Valor com vários produtos + "Pag.: 1" corrigido, branch `feat/valor-relatorios`. Sem migration. Testado local com o relatório real da M.S. (2 produtos, convênios sugeridos). Falta: tipo "Bônus" na baixa de comissões (precisa migration, PR próprio).
- 13/11: Baixa do Bônus separada do à vista (ADR-0073), branch `feat/recebimento-bonus`, migration `20261113203302_bonus_receipt_apart_v1` aplicada em produção em 13/11 com OK do dono (3 contratos Smart na lista legacy, nenhum rascunho). Extraquadro da M.S. no Governo de SP: planilha entregue; importação direta bloqueada pela trava de segurança (dar acesso de admin a outra empresa) — M.S. importa pela tela.
- 29/11: Revisão independente do Codex (somente leitura, cópia separada do código; nenhum arquivo alterado). Achado confirmado: Bônus baixado antes de um À vista com valor cheio contava o Bônus duas vezes. Correção na branch `fix/bonus-antes-avista-cheio`, migration `20261130045837_bonus_before_full_upfront_v1` (testada no banco local; aplicada em produção em 29/11 com OK do dono). Estorno maior que o recebido continua aceito como divergente (decisão do dono). Produção sem nenhum contrato afetado (consulta só leitura). Também em 17/11: fatores fixos da NASP (Gov. Acre e Pref. Rio Branco, 12 tabelas da Smart) gravados em produção com OK do dono.
- 13/11: Cartão só com tabela de cartão / empréstimo só com empréstimo na importação de contratos da Valor, branch `fix/valor-cartao-emprestimo`. Sem migration.
- 09/11: filtro Banco em Contratos dava erro (tempo limite em `contract_list`); correção na branch `fix/contratos-filtro-banco`, migration `20261109203411_contract_list_materialized_v1` aplicada em produção 09/11 com OK do dono.
- 08/11: PR #213 no ar (a Vercel não publicou o merge; o dono usou Promote to Production do preview 15829a1). Aba Clientes só com "Novo cliente" e busca, sem lista ao abrir (branch `feat/clientes-so-busca`, sem migration).
- 07/11: PR #212 mergeado. Cor e logo por empresa na branch `feat/cor-logo-empresa`: migration `20261107203756_org_branding_v1` (aplicada em produção 07/11 com OK do dono; estrutura conferida), tela Configurações > Aparência, cores e logo no menu. Contrato 14/14; unitários 311/311.
- 06/11: datas e horas no horário de Brasília (auditoria geral E5, financeiro E1, fluxo 5; depende dos PRs #202 e #205): módulo `src/lib/dates.ts` (hoje, mês, ano, agora e formatação com `America/Sao_Paulo`) usado nos padrões de data ("Fechar período até", "Marcar pago", Metas, fluxo de caixa, relatórios, Esteira "Paga", físico, retorno do lead, importações) e nos horários exibidos (ficha do contrato, Hoje, Operação, Atenção, Equipe, Validação, Portal). Sem migration. Unitários 284/284 (testes de 23:30, último dia do mês e do ano).
- 05/11: link de cadastro de vendedor (pedido do dono 05/11, imagem aprovada; aguardando aprovação; todas as partes do cadastro). Cadastros > Vendedores > Links de cadastro (um por grupo); página pública `/cadastro/<token>` com o formulário do vendedor sem os campos do administrador; fila "Aguardando aprovação" na lista; "Ver e aprovar" abre o cadastro preenchido. Migration `20261105204708_seller_signup_links_v1` (ADR-0072; também tira permissões padrão sobrando em `fin_entry_receipts`, sem exposição: RLS já bloqueava). Banco local: contrato novo `tests/security/seller-signup-contract.sql` 32/32, financeiro 70/70, higiene de permissões (2 funções públicas liberadas de propósito), isolamento (189 recusadas) e A/B 28/28. Unitários 260/260. Conferido na tela local com dados fictícios: link criado, envio pelo celular, fila, aprovação criou o vendedor com Pix e endereço e apagou os dados do pedido; dados de teste apagados. Produção: migration aplicada em 05/11 (versão 20261105204708, aprovação do dono).
- 04/11: fluxo de caixa (aprovação do dono 04/11, imagem aprovada): linha "Saldo em 01/01" (saldo inicial das contas + baixas antes do ano; sem filial escolhida), linha "Vencidos antes de AAAA" (em aberto de anos anteriores) e coluna "Saldo previsto". Migration `20261105030043_fin_cash_flow_opening_v1` (ADR-0071), função só de leitura `fin_cash_flow_opening`. Banco local: contrato do financeiro 70/70 (4 novas), isolamento (184 recusadas) e A/B sem falha. Unitários 260/260. Conferido na tela local com dados fictícios (saldo 01/01 R$ 4.000, vencida 2025 R$ 700, previsto no fim do ano R$ 6.800); dados de teste apagados. Produção: migration aplicada em 04/11 (versão 20261105030043, aprovação do dono).
- 03/11: #184 em produção; o dono cadastrou as 2 credenciais da MAIS VALOR (Mais Valor e SUB C6), ambas conectadas. Etapa 2 (aprovação do dono 03/11): layout "Bevicred (API)" em Propostas > Importar contratos (ADR-0066). Busca a produção sintética da Bevicred (7, 15 ou 30 dias, todas as credenciais da empresa), a mesma ADE fica com o status mais recente; cada linha usa o banco da linha. Tabela: escolha lembrada pela operação da Bevicred, senão o nome da tabela ("... WEB 108X" = tabela do Corban), senão o dono escolhe (fica lembrado) ou marca "Não importar". Vendedor: escolhido uma vez por código de parceiro e lembrado. Situação: Pago = Paga, CANCELADO = Cancelada, PENDENTE = Pendência, o resto = Em análise no banco (fixo; a sondagem só mostrou essas). Cancelado na Bevicred que não está no Corban não é cadastrado. Linha com erro (prazo 0, banco não cadastrado) fica de fora sem travar as outras. Ficha do cliente só nos campos vazios (nascimento, mãe, pai, RG, matrícula, telefone; endereço e conta vêm sem CEP/código de banco e ficam de fora). Configuração > Bevicred lista as escolhas lembradas (Esquecer). Migration `20261104013646_bevicred_links_v1` (contrato `tests/security/bevicred-links-contract.sql`, 10 verificações). Sondagem real (só leitura, nomes de campos e valores não pessoais): 30 dias = 31 linhas SUB e 36 MAIS VALOR (C6, Daycoval, ICRED, BB MAIS, Santander), ~1,5 s por dia consultado. Conferido na tela local com uma Bevicred falsa (BEVICRED_URL_DEV, só fora de produção) e dados fictícios: 2 cadastrados (tabela pelo nome e escolhida), cancelado e linhas com erro de fora, nova busca mostra "já no Corban" e as escolhas lembradas; dados de teste apagados. 03/11: migration aplicada em produção (aprovação do dono), versão 20261104013646, md5 da função igual ao local; tabela fechada para authenticated, RLS ligada.
- 03/11: #185 em produção. Pedido do dono, caminho mais curto: botão "Buscar na Bevicred" na Esteira (só para empresa com credencial Bevicred) abre a importação já buscando os últimos 7 dias; "Importar planilha" passa a "Importar contratos". Sem mudança no banco. Conferido na tela local com Bevicred falsa (credencial de teste apagada).

- 02/12: assistente de IA etapa 1 (ADR-0074; imagem e regras aprovadas pelo dono; plano aprovado pelo Codex, somente leitura) na branch `feat/assistente-ia-etapa1`: migration `20261203003522_ai_assistant_v1`, rota `/api/assistente`, janela "Assistente" e Configuração > Assistente de IA. Banco local: contrato 41/41 e concorrência ok; unitários 335/335; tela conferida com IA falsa. Dono trocou o modelo para Claude Haiku 5.5 (02/12), com 1 crédito = US$ 0,001. Dono cadastrou `ANTHROPIC_API_KEY` na Vercel (chave da JSB CORP, espaço padrão, vence 31/12/2027; crédito Max US$ 100/mês) e aprovou: migration aplicada em produção em 02/12 como `20261203003522_ai_assistant_v1` (md5 conferido) e merge. Assistente fica desligado até o administrador ligar a empresa e liberar usuários. Também registrado: 01-02/12 só dados em produção (sem PR): Hope atualizada pela planilha 2tech; contrato 159257 (Fabiola) pago e repassado em 01/12; vendedor interno "API OFICIAL TEMP 4106" com 6 contratos NASP da campanha WhatsApp; Daycoval Bevicred da Smart pela planilha de 19/11 (36 tabelas com versão nova, 10 criadas, 10 com código trocado, 17 desativadas, repasse 65/80/50/25/10 sem imposto); credencial Bevicred da Smart cadastrada pelo dono (conectou).
- 02/12: assistente só para a equipe (pedido do dono): papel admin, manager ou supervisor; agent (Vendedor, Corretor externo) fora da lista e recusado no banco. Migration `20261203013512_ai_assistant_staff_only_v1` aplicada em produção em 02/12 (md5 conferido), com OK do dono, e merge do #231. Corrigido também o limite de 4 dígitos nos campos de créditos (20.000 dava erro).
- 02/12: teste real do assistente com o dono logado (privacidade, recusa de cadastro e "A receber" R$ 885,55 conferidos). PR de ajustes: janela por cima da barra do celular, sem asteriscos, data de hoje na pergunta, regra contra afirmar o que a consulta não trouxe, consulta `resumo_financeiro` (owner_dashboard, financeiro.view) e `src/app/app/loading.tsx` + consultas do layout em paralelo. Sem migration. Medido em produção antes: clique 0,6-1,5 s sem aviso (Contratos 1,5 s, Visão geral 1,1 s, Repasse 1,0 s); Vercel gru1 e Supabase sa-east-1. Próximo, se o dono quiser: olhar Contratos e Visão geral uma a uma; avaliar `getClaims` no lugar de `getUser` (hoje o login é conferido duas vezes por clique: proxy e app).
- 02-03/12: velocidade de Contratos (dono pediu investigar; ~3,7 s em produção). Causa medida em produção (somente leitura): as regras de visibilidade (RLS) de contratos, esteira, cálculos e linhas de comissão rodavam funções por linha milhares de vezes (`contract_list` 3,2 s para 264 contratos / 2.737 linhas; `can_see_proposal_row` ~0,6 ms por chamada). PR `perf/contratos-visibilidade`: migration `20261203052153_proposal_visibility_fast_path_v1` (ADR-0075), mesmas regras com os conjuntos de empresas do usuário calculados uma vez (admin e escopo "toda a empresa" pulam a checagem por linha). Local, 264 contratos / 3.738 linhas: admin 37,9 s -> 0,24 s, vendedor 4,2 s -> 0,28 s, supervisor de equipe com financeiro 12,9 s -> 9,9 s (fica para depois; hoje só a MAIS VALOR tem esse perfil e ela não tem contratos). Contrato novo `tests/security/proposal-visibility-fast-path-contract.sql` 104/104 (compara cada perfil com a regra antiga); demais contratos com as mesmas falhas antigas com e sem a migration (banco local degradado); corrigido teste instável de ordem em `contract-pipeline-lists-contract.sql`. Codex (somente leitura): aprovado na 2a rodada. Dono aprovou: aplicada em produção em 03/12 como `20261203052153_proposal_visibility_fast_path_v1` (md5 conferido). Medido em produção: `contract_list` do admin da Smart 3,24 s -> 0,28 s (EXPLAIN com subplanos em hash, executados uma vez); página Contratos 3,7 s -> 0,64-0,85 s; Repasse 0,44-0,53 s; Visão geral 0,8-1,3 s. Admin vê os mesmos 264 contratos / 2.737 linhas; um vendedor vê os mesmos 6 contratos da regra antiga e nenhuma linha de comissão. Mergeado em 03/12 (PR #233).
- 03/12: velocidade de Contratos, segunda etapa (dono pediu). PR `perf/contratos-visibilidade-fase2`: migration `20261203131140_proposal_visibility_scoped_fast_path_v1` (ADR-0076), escopo own/team/branch calculado uma vez por consulta com `private.visible_proposal_rows()`, que devolve só contratos que o usuário já pode ver (a 1a versão expunha IDs de vendedores/usuários de outras filiais; trocada após o Codex). Contrato novo 212/212; contrato da etapa 1 104/104; demais contratos com as mesmas 16 falhas antigas com e sem a migration. Local: supervisor de equipe -> 0,05 s, Financeiro filial -> 0,18 s, vendedor -> 0,05 s (antes 0,2 a 16 s, variando). Codex (somente leitura): aprovado na 3a rodada. Aplicada em produção em 03/12 como 20261203131140 (md5 conferido); conferido em produção que 4 usuários de escopo próprio e 1 admin veem os mesmos contratos de antes (equipe/filial só na MAIS VALOR, sem contratos); vendedor da Smart (51 contratos) 16 ms. Falta: merge com OK do dono.
- 03/12: busca na Bevicred (dono). Primeira busca real da Smart: 2 contratos (um Daycoval sem tabela escolhida; um C6, banco não cadastrado). A API manda o nome da tabela do banco, diferente do nome da planilha de comissão da Bevicred; o dono decidiu associar uma vez e lembrar (já existia), sem casar por código. PR `fix/bevicred-opcoes-parceiro`: contrato da Bevicred só oferece/escolhe/lembra tabelas da promotora Bevicred (antes misturava a Efetivamais); `tableFitsLayout` com teste. Registrados também os ajustes de cadastro de 01-02/12. Falta: OK do dono para publicar; depois associar a tabela e o vendedor do contrato Daycoval e importar com OK.
- 04/12: falha de segurança em Novo contrato (dono pediu a correção). `create_direct_proposal` devolvia o contrato já existente com o mesmo banco + ADE a qualquer um que pudesse cadastrar, mesmo fora do seu escopo (a tela abria o contrato, que ficava bloqueado, mas o código interno e a existência vazavam). Conferido em produção (somente leitura) e no teste local. PR `fix/create-direct-proposal-duplicate-scope`: migration `20261204121818_direct_proposal_duplicate_scope_v1` (só o trecho do duplicado; o resto idêntico ao de produção, md5 do corpo antigo conferido): duplicado visível continua abrindo o contrato; fora do escopo recusa com `proposal_already_exists` (igual ao portal do corretor), sem código, e nada é criado. Novo contrato e importação de contratos mostram mensagem própria. A versão antiga de 10 parâmetros só repassa para esta. Contrato novo `tests/security/direct-proposal-duplicate-scope-contract.sql` 12/12 (antes da correção: 2 falhas, o vendedor recebia o código); contratos vizinhos passam, exceto `auto-calculate` e `broker-portal`, que falham em `submit_broker_proposal` (não mexido; banco local). Dono aprovou: aplicada em produção em 04/12 como 20261204121818 (md5 da função conferido igual ao local; anon sem execução). Mergeado em 04/12 (PR #236).
- 04/12: busca de contratos no portal do Banco Valor (dono). O portal Titan da Valor não exporta; a API interna do portal aceita login por senha pelo servidor (Keycloak, cliente `frontend-service`, testado com usuário falso e depois com o login real no Corban local). Decisões do dono: contratos vão para a Smart, sem vendedor (a equipe escolhe); ADE = código externo da operação (o do relatório de comissão); busca automática a cada 2 horas depois de validar as primeiras importações. Branch `feat/valor-portal-import`: migration `20261204145548_valor_portal_v1` (login no Vault, `valor_links`), Configuração > Banco Valor, layout "Banco Valor (portal)" na importação. Teste local real: conectou (66 operações para o acesso) e a busca de 30 dias trouxe 4 contratos pagos com ADE, status e valores corretos (sem tabelas no banco local, então todos pediram tabela). Data inicial por empresa (`import_from`; dono: nada de 07/2026 para trás, então 01/08/2026). Testes: `valor-portal-contract.sql` 28/28, unitários 347/347. Migration aplicada em produção como 20261204145548 (md5 conferido; anon/authenticated sem acesso; RLS ligado). Pendente: dono cadastrar o login da Smart e a data 01/08/2026, ligar as tabelas na primeira busca, e depois a busca automática.
- 04/12: PR #237 no ar; data inicial da Smart trocada para 01/10/2026 (dono). Branch `feat/valor-search-shortcut`: botão "Buscar na Valor" na Esteira (30 dias), buscas no topo do Layout; aviso de vendedor por CPF só com um único aviso do cliente no banco, e na Valor também pelo código da operação do portal (migration `20261205040012_proposal_seller_links_strict_v2`, teste 14/14 local; aplicada em produção com md5 conferido, anon sem acesso). Pendente, busca automática a cada 2 horas.

## Baixa automática por comprovante de Pix (em Ensaio desde 08/12/2026)
- Plano: `docs/superpowers/plans/2026-12-03-baixa-automatica-comprovantes.md`; decisão: ADR-0078. Migration `20261209004401_fin_payment_proofs_v1` em produção.
- Ligada em Ensaio: robô, chave "Comprovantes" e programa do Gmail (3x por dia) instalados; recebedores são aprendidos pelas respostas.
- "Desfazer" do "É pessoal" publicado em 08/12 (migration `20261209042348_fin_proof_undo_personal_v1`); falta ver o botão no Telegram do dono.
- Antes de "Valendo": 1 semana ou 10 comprovantes (a partir de 15/12). 09/12: dono decidiu não esperar amostra de Pix **devolvido** (nunca recebeu devolução); o programa já ignora e-mail de devolvido/estornado e para com aviso em Pix de recebedor cadastrado. LEIA-ME atualizado.

## Validado com o dono
- 06/10: contrato real do início ao fim; 2 contas bancárias no Financeiro; pagamento em lote de 9 vendedores (R$ 1.610,10) por QR Code PIX; contrato 131259 concluído.
- 07/10: login da corretora externa no portal; conexão Bevicred; tabelas FINTECH conferidas na tela antes de aplicar; importação do relatório FINTECH (4184094); pagamento do Elves confirmado.
- 07/10: saldo inicial da C6 R$ 12.946,53 em 06/10/2026 (tudo o que entrou e saiu antes, pelo sistema); saldo de R$ 5.604,26 bateu com o banco. Nada pendente em "Comissões e repasses a lançar".

## Pendente — com o dono (validação)
- MAIS VALOR: instalação marcada com a administradora para 10/10/2026. Estado em 09/10: 1 usuária (já entrou), nada cadastrado; nenhuma versão de termos publicada (não trava). Roteiro combinado: senha → equipe → grupos → bancos/convênios/promotoras → tabelas (importação) → vendedores (grupo, PIX) → contas bancárias (saldo inicial) → documentos por banco → fatores (se usar simulador) → contratos (layout novo se o banco não for NASP/PROSESP/FINTECH/Hope: pedir relatório de exemplo). Levar: planilhas de tabelas, lista de vendedores, contas, relatório de contratos por banco.
- Implantação da MAIS VALOR (o dono auxilia; só usuários dela configuram): primeiro acesso e troca de senha; grupos de comissão; bancos, convênios, promotoras; tabelas (importação, layout do banco dela se precisar); equipe; vendedores; contas bancárias e repasse; layout de importação de contratos do banco dela. Login de outra empresa não entra nela: para ajudar por dentro, o dono usa outro e-mail. Termos: rascunho pronto; falta o advogado aprovar, preencher CNPJ, endereço, DPO, prazos e foro, e o dono publicar a versão em /platform (depois o dono aceita pela Smart e a administradora da MAIS VALOR pela empresa dela).
- Fatores Daycoval Gov. Acre valem até 06/11/2026: importar a próxima Fator Price do banco antes disso. Outros bancos/convênios: sem fator ainda (simulador não mostra).
- Painel lateral de Vendas (#120): validar com o dono no uso real e ajustar o que ele pedir.
- Velocidade: dono sentir no uso real e apontar telas ainda lentas. Restante conhecido: nomes da equipe buscados um a um no Auth (`memberEmails`), verificação de sessão no proxy a cada pedido.
- Caixas de busca de lista (Contratos, Vendas) continuam GET de propósito: um CPF enviado antes de a página carregar vai no endereço (as telas ignoram). Avaliar se vale mudar.
- Sugerir melhoria: responder as solicitações em /platform. Depois, se o dono quiser: anexar print e aviso por e-mail quando a situação mudar.
- Contratos: dono vai pedindo novas alterações rápidas para o menu da setinha (entram como novos itens).
- Hope: mapear outros status do relatório (só "PAGO AO CLIENTE" conhecido) quando vier um relatório com eles.
- Bancos/convênios sem lista de documentos: "Venda fechada" deixa a proposta em "Antes da fila"; cadastrar em Cadastros > Documentos por banco.
- Consulta de dados do cliente por CPF em fornecedores (Promosys, Vanguard e outros): decisão do dono de seguir, com o alerta de LGPD registrado; só com a documentação da API do fornecedor, credencial por empresa e registro de cada consulta (quem, CPF, quando, fornecedor).
- Ajustes conhecidos pelo dono (prioridade depois do tenant): parte operacional de contrato, CRM, painéis, tela de digitação de contratos, modelos de importação de contratos.
- Antes de cada empresa nova: rodar `tests/security/tenant-isolation-sweep.sql`.
- Capacidade (resposta ao dono 07/10): hoje 3 a 5 pilotos acompanhados; para 20–30, backup com recuperação pontual, compute maior, termo de uso e roteiro de configuração; mais que isso é a fase F11.
- Situações do relatório FINTECH além de "FINALIZADA / PAGA": mapear quando vier um relatório com elas.
- Importar o relatório FINTECH de novo não atualiza contrato já existente (só cria): avaliar com o dono se quer atualização da situação.
- Contrato 14493 (PROSESP): aguardando a comissão do banco.
- Relatório real de banco com parte diferida para testar a importação (não há no momento).
- C6: o repasse de R$ 800,00 de 11/09 foi marcado na C6, mas o saldo inicial foi calculado sem ele e bateu com o banco; o dono pode conferir no extrato de setembro qual entrada fora do Corban o compensou.

## Pendente — técnico
- Banco local de teste: há uma versão de termos "teste-local-1" publicada e aceita pela empresa de teste (para os e2e não pararem em /termos); a empresa "Empresa Piloto Teste" e o login plataforma@corban-teste.local existem só no local (credenciais em `$TEMP/f0/users.sh`).
- E2E do CRM de vendas quebrado (também no main; a tela funciona). E2E da simulação depende da ordem. Fazer junto com a profissionalização do CRM (dono, 19/10).
- 14/10: banco local recriado do zero (`scripts/f0/rebuild-local.sh`: baseline + 95 migrations, 1 pulada por ser dado da Smart; seed e usuários de teste; cópia do banco anterior em `$TEMP/f0/backup`). Contratos SQL: 71 de 79 passam (com os arquivos em /tmp que 5 deles pedem). Falham: `grants-hygiene` e `security-definer-inventory` (iguais em produção: anon com EXECUTE em 5 funções de gatilho do schema private, que anon não alcança, e SELECT em `terms_versions`/`organization_terms_acceptances`, cujas políticas são só de authenticated; `pay_account_in_batch` sem checagem própria, protegida pela `pay_account_now_checked` que chama); testes desatualizados: `seller-credit` (vendedor agora é diário por padrão), `nasp-acre-refin`, `table-version-start-date`, `table-amount-ranges`, `fin-bank-account`, `fintech-corban-tables`.
- Por volta de 27/10/2026: pedir aprovação para apagar os schemas de backup `backup_c4`, `backup_c5`, `backup_c6`.
- Código legado: `INTEGRATION_WORKER_SECRET` e `CORBAN_ALLOW_LOCAL_PROVIDERS` em `src/lib/preflight.ts` (rota do worker já removida).

## Histórico (mais antigo abaixo)

## F0 — feito em 24/09/2026 (noite)
- Divergência real de migrations: **21** migrations aplicadas em produção sem arquivo em nenhuma branch (não 4).
  Manifesto com versão, nome e md5: `scripts/f0/prod-migrations-manifest.txt`.
  Script determinístico de exportação e verificação: `scripts/f0/fetch-prod-migrations.sh` (só leitura no banco).
- Descoberta: não existe migration que crie `organizations`, `profiles`, `clients`, `contracts` (tabelas legadas criadas fora do Git).
  O repositório não reconstrói o banco do zero mesmo com as 21 migrations; falta um **baseline de schema**.
- Testes unitários: 329/329 passando. Lint: ok. Build: ok. `tsc --noEmit`: ok.
- Playwright instalado (`npm run test:e2e`), desktop + mobile, 8/8 passando (rotas públicas).
- Seed da empresa fictícia: `supabase/seed/f0-test-tenant.sql`, com trava `corban.env = 'test'` (validada: aborta sem a trava) e CPFs com dígito verificador válido.
- graphify atualizado em 24/09/2026 (local, fora do Git): 2853 nós, 5390 arestas, código TS + 166 migrations SQL + 6 documentos de `.ai/`. Usar `graphify query` antes de ler arquivos.

## Limpeza de documentos (24/09/2026, branch `chore/docs-cleanup`)
- Removidos 65 arquivos (grupo A: 44; grupo B: 21); backup na tag `backup/docs-pre-cleanup`. ADR-0030 lista os documentos em vigor.
- Deploy consolidado em `docs/DEPLOY.md`.
- Pendências herdadas dos documentos removidos:
  - Resolvido (ADR-0031): vendedor vê só a parte dele, só nas propostas dele.
  - Resolvido (ADR-0031): cabeçalho do cálculo só com `financeiro.view`; coluna `expected_commission_amount` removida. Migration `20260924204503_commission_visibility_v1` (branch `fix/commission-visibility`), contrato 10/10, e2e 32/32 com login de vendedor. Aplicada em produção em 24/09/2026 (md5 conferido; 0 propostas e 0 simulações, nada a salvar).
  - Código legado: `INTEGRATION_WORKER_SECRET` e `CORBAN_ALLOW_LOCAL_PROVIDERS` ainda são checados em `src/lib/preflight.ts`, testes e `ENVIRONMENT-VARIABLES.md`, mas a rota do worker foi removida na F5.

## Editar cliente na mesma tela do cadastro (25/09/2026, branch `feature/editar-cadastro-unico`)
- Pedido do dono: a ficha continua como consulta; "Editar cadastro" abre o mesmo formulário do Novo cliente com os 5 blocos preenchidos (CPF travado). Várias contas e matrículas também no cadastro novo.
- Migration `20260925053116_client_identity_edit_v1`: `update_client_identity` (nome, telefone e e-mail; o anterior fica no histórico) e `update_client_bank_account`. Aplicada em produção em 25/09/2026 (md5 conferido).
- Ficha = formulário (decisão do dono 25/09/2026): clicar no cliente abre o formulário completo travado; "Editar cadastro" destrava no lugar, "Cancelar" volta os valores. A rota `/app/clientes/[id]/editar` saiu. Mostrar senha fica dentro do formulário. Papel sem `clientes.edit` vê os blocos só de leitura. Sem mudança no banco.
- Empresas de teste removidas de produção (decisão do dono 25/09/2026): migration `20260925150340_remove_test_tenants_v1` apagou "Tenant A/B - Teste RLS" (69 linhas de configuração padrão, vínculos e auditoria; sem dados de negócio) e o login de teste josicleuton@gmail.com. Backup em `supabase/backups/20260925_test_tenants.sql` (md5 conferido). Produção ficou só com a Smart Promotora. Contrato `remove-test-tenants-contract.sql` restaura o backup e prova a remoção.
- Grupos de vendedores = regra de repasse (ADR-0034, parte A): migration `20260925180643_seller_group_rules_v1` (aplicada em produção em 25/09/2026, md5 conferido) cria regras versionadas por tipo de comissão (coluna de referência + % distribuído, supervisor e gerente com base spread/produção/repasse, produção própria), `save_seller_group`, e remove `seller_groups` (backup em `supabase/backups/20260925_seller_groups.sql`). Telas: Comercial > Grupos de vendedores (lista e grupo no padrão ficha = formulário), vendedor com um campo "Grupo". "Empresas de origem de terceiros" virou "Promotoras parceiras". `commission_component_types` entrou na lista de tabelas globais (antes a leitura falhava no modelo de planilha e na importação).
- Menu "Comercial" virou "Cadastros" (decisão do dono 25/09/2026): sub-itens no menu lateral (Bancos, Convênios, Promotoras parceiras, Tipos de contrato, Tabelas, Grupos de vendedores, Vendedores, Fatores, Equipe) e na busca Ctrl K; central `/app/cadastros` no visual novo; a página antiga `/app/comercial` (onboarding e "Regra padrão de comissão") redireciona para lá; Equipe saiu de Configurações. Clientes continua item próprio.
- Ficha completa do vendedor (ADR-0035, etapa 1): migration `20260925221519_seller_registration_v1` (aplicada em produção em 25/09/2026, md5 conferido): código automático, dados básicos, contato, endereço residencial e comercial, contas PIX/TED com favorecido e histórico, contatos; `save_seller`. Tela: lista com "Novo vendedor" e ficha = formulário travado; Repasse mostra a conta principal ao pagar.
- Vendedores importados da 2tech (decisão do dono 25/09/2026): migration `20260925225917_seller_origin_v1` (aplicada em produção, md5 conferido) cria a origem do vendedor (`manual` ou `import:2tech`, com data). Carga única em produção: 76 vendedores (códigos 002–077, todos no grupo Corretor), 75 contas principais (72 PIX, 3 TED) com histórico "Importado da 2tech"; pulados a Luciane (já cadastrada) e o registro modelo "PRIMEIRO VENDEDOR" (conta fictícia); datas 01/01/1900 tratadas como vazias; celular antigo sem o 0; CNPJ = PJ. Os dados pessoais não foram para o repositório. A ficha e a lista mostram "Importado da 2tech".
- Parte B da ponte de repasse (ADR-0036): migration `20260926010227_commission_group_values_v1` (aplicada em produção 26/09/2026, md5 conferido; converteu 24.230 valores a partir dos percentuais atuais, pula 1.626 da Smart Promotora). Importação inteligente com mapeamento dos Repasses, tela de busca de tabelas (filtros, 10/25/50/100), detalhe com vigências e linhas por grupo, edição manual da comissão da linha em rascunho, nova vigência copiando a anterior, modelo de planilha novo. Leitura paginada (limite de 1.000 linhas da API).
- As 5 ações antigas de edição por bloco foram removidas (sem uso).
- Parte C1 da ponte de repasse (ADR-0037): migration `20260926035519_commission_engine_v2` (aplicada em produção 26/09/2026, md5 conferido). Cálculo novo pela linha da tabela e grupo do vendedor (Fabiola 1.235,00 e Elves 352,43 provados), Imposto (%) por linha (importação, modelo, exportação e formulário da linha), IR retido por banco, situação do imposto do banco lida das tabelas, base de cálculo obrigatória, tela Contratos com margem, tela Bancos no visual novo. Recebimento do banco deixa de creditar o vendedor (crédito vem na C3). Ficha do contrato como formulário passa para a C2.
- Hope com imposto (26/09/2026, pedido do dono): 13 tabelas próprias ganharam vigência nova com Imposto 6% e valores dos grupos = empresa × 0,94 × % do dono, truncado em 2 casas (219 valores, conferidos um a um). Daycoval só por promotora e Valor sem tabelas: sem mudança.
- Exportação por banco ou geral e "Nova pesquisa" (ADR-0038): migration `20260926061643_import_row_origin_v1` (aplicada em produção 26/09/2026, md5 conferido). Importação lê a origem de cada linha (coluna Promotora parceira) e envia em blocos de 500.
- Parte C2 (ADR-0039): migration `20260926161438_contract_changes_v1` (aplicada em produção 26/09/2026, md5 conferido). Ficha do contrato como formulário (editar tabela, vendedor, valores e prazo, recalculando; pago = só dono/gerente com motivo), alterar repasse do vendedor por tipo (% ou R$, motivo, nunca acima do recebido), observações e histórico único, trava quando o vendedor já recebeu, tela Contratos com selo Alterado, filtro e ganho.
- Contratos nascem calculados (ADR-0040): migration `20260926233413_auto_calculate_v1` (aplicada em produção 26/09/2026, md5 conferido). Cálculo automático ao criar (portal: ao aprovar); falha registrada no histórico com "Tentar de novo". Dois contratos reais da Hope cadastrados em produção (26/09/2026) com repasse alterado para 4% e 8%.
- Parte C3 (ADR-0041): migration `20260927032418_seller_credit_v1` (aplicada em produção 27/09/2026, md5 conferido). Data "pago ao cliente em", formalização digital/física por tabela e contrato, três marcos do físico, comissão do vendedor liberada só com contrato pago ao cliente, físico recebido e comissão do banco conciliada, crédito automático com ajustes, diferido parcela a parcela para quem recebe diferido, fechamento por frequência (diário, semanal, quinzenal, mensal), registro de pagamento feito fora do Corban, situação do repasse no contrato e em Contratos.
- Formalização na importação (ADR-0041, decisão 2b): migration `20260927041919_import_formalization_v1` (aplicada em produção 27/09/2026, md5 conferido). Coluna "Tipo de formalização" lida na importação e escrita na exportação; contrato já pago aceita só correção da formalização. Contrato Hope do Elves (137250) voltou para digital em produção; o da Fabiola (131259) também, depois desta migration.
- Parte C4 (ADR-0042): migration `20260927135644_legacy_cleanup_v1` (aplicada em produção 27/09/2026, md5 conferido, backup em `backup_c4` conferido). Remove regra antiga de comissão e a tela Configurações > Comissão, cálculo antigo, repasses antigos (shares), comissões antigas por linha, limites por grupo e políticas de repasse, com backup em `backup_c4`. Testes de contrato reescritos no motor novo.
- Pendências (PR #35): `proxy.ts` movido para `src/proxy.ts` (agora roda); botão "Nova proposta" da tela Hoje abre o cadastro de proposta.
- Parte C5 (ADR-0043): migration `20260927160418_global_catalog_cleanup_v1` (aplicada em produção 27/09/2026, md5 conferido, backup `backup_c5` conferido). Remove catálogo global, colunas globais das rotas, tela `/app/catalogo`, catálogo da tela de plataforma e `/api/admin/reference-catalog`, com backup em `backup_c5`. Mantidos: tipos de documento, checklists e fila de digitação; Simulações.
- F5.5 base antiga (ADR-0044): migration `20260927160750_legacy_base_v1` (aplicada em produção 27/09/2026, md5 conferido). Tela Configurações > Base antiga: data de corte, arquivo com colunas escolhidas, conferência com o motivo de cada linha recusada, confirmação, desfazer; ficha do cliente mostra "Contratos antigos". Ajuste para o arquivo real da 2tech (27/09): migration `20260927164711_legacy_base_v2` (aplicada em produção 27/09/2026, md5 conferido; data de corte 28/09/2026 salva; contratos em andamento entram como antigos, decisão do dono) guarda o código do sistema antigo (ContratoId) e o nº do contrato; simulação local com o arquivo real: 1.782 linhas, 1.150 clientes, nenhuma recusada (em produção os 2 contratos Hope já cadastrados serão recusados como "já está no Corban").
- F5.5 concluída em produção: 2tech importada pelo dono (1.782 linhas; 1.780 contratos; 1.147 clientes novos, 2 existentes ligados; 2 contratos Hope recusados como já no Corban). Correção de arquivo grande (PR #39, leitura no navegador).
- F6.5 financeiro da empresa (ADR-0045): migration `20260927204141_company_finance_v1` (aplicada em produção 27/09/2026, md5 conferido). Telas em Financeiro: contas a pagar e receber, extrato bancário (OFX), fluxo de caixa e DRE, comissões e repasses a lançar (automático ou manual), contas bancárias, plano de contas.
- Validação V1 (27/09/2026, roteiro `.ai/VALIDACAO-OPERACAO.md`): busca por CPF em Clientes e Contratos (POST, nunca na URL), CPF completo, botão Novo contrato, relatório de comissão lido no navegador (PR #41, em produção). Depois: campo de cliente com busca (nome/CPF) em Nova proposta e Simulações (antes listava só 300 clientes), Simulações refeita (tabela em vigor + tipo de contrato numa escolha só, valor sem float), 14 telas antigas no visual novo, botão Simular na Esteira. (PR #42, em produção).
- V2 CRM de vendas (ADR-0046): menu Vendas com quadro por etapa (arrastar), fila "Pegar próximo lead", ficha do lead (dados, colunas da planilha, histórico, retorno, Simular), campanhas com planilha, distribuição (fila / supervisor / rodízio) e resultado por vendedor; retornos na Hoje. Migration `20260928010142_sales_crm_v1` aplicada em produção 27/09/2026 (md5 conferido).
- Tipos de documento padrão (16) em produção: migration `20260928031251_standard_document_types_v1` (md5 conferido); Documentos com busca de cliente.
- Documentos por banco em produção: migration `20260928032919_bank_document_checklist_v1` (md5 conferido); Cadastros > Documentos por banco alimenta o "Preparar checklist" da proposta.
- Engano corrigido: o contrato novo tinha sobrescrito `client-identity-contract.sql` (da F2); o original foi restaurado e o novo está em `client-identity-edit-contract.sql`.
- Banco recriado do zero: 29/29 contratos; unit 187/187; e2e 35/35 (dois testes passaram ao rodar de novo, por demora de compilação); build OK.

## Cadastro único do cliente (25/09/2026, branch `feature/cadastro-unico`)
- Pedido do dono: tudo no Novo cliente, em blocos (identificação, endereço, dados pessoais, primeira conta, primeira matrícula); só nome, CPF e telefone obrigatórios; o restante continua editável na ficha.
- CPF que já é cliente: só completa os dados pessoais vazios, mantém o endereço principal existente, não duplica conta igual; matrícula repetida é recusada. Sem mudança de banco.
- Testes: unit 187/187; e2e 35/35 (novo teste do cadastro único e do CPF repetido); build OK.

## Ficha completa do cliente (25/09/2026, branch `feature/f2b-ficha-cliente`)
- Pedido do dono: dados pessoais completos, WhatsApp, dados bancários e várias matrículas por cliente (convênio, órgão em texto livre, margem atual, ID e senha). ADR-0033.
- Migration `20260925025609_client_profile_v1`: colunas pessoais em `clients`, `client_registrations`, `sensitive_access_log`, RPCs `update_client_profile`, `add_client_bank_account`, `set_client_bank_account`, `save_client_registration`, `reveal_registration_password`; senha no Vault. Aplicada em produção em 25/09/2026 (versão 20260925025609, md5 conferido; permissões local = produção, 302).
- Telas: ficha com Dados pessoais (idade), Matrículas (Mostrar senha por 30 s), Dados bancários, selo "Cadastro incompleto"; data de nascimento no novo cliente.
- Banco recriado do zero: 28/28 contratos (novo `client-profile-contract.sql`, 23 checagens); unit 187/187; e2e 34/34; build OK.
- Observação: datas padrão usam o dia UTC do servidor (à noite no Acre aparece o dia seguinte); fuso por empresa fica para depois.

## F7 — portal do corretor (branch `feature/f7-portal-corretor`)
- Decisões do dono (24/09/2026): F7 antes da F5.5/F6.5; CPF que já é cliente entra e a empresa decide de quem é a venda, o corretor nunca vê o cadastro; corretor anexa documentos; valida quem pode editar a esteira, recusa sempre com motivo; mesmo endereço com menu reduzido (ADR-0032).
- Migration `20260925000807_broker_portal_v1`: `proposal_submissions`, `proposal_submission_documents`, `submit_broker_proposal`, `record_submission_document`, `decide_broker_proposal`, `broker_submission_queue`, `invite_seller_to_portal`, trava de comissão antes da validação, `can_see_client_row` sem propostas não validadas, políticas de Storage para `<org>/portal/<proposta>/`, convite com papel (`access_role_id`). Aplicada em produção em 24/09/2026 (versão 20260925000807, md5 conferido; permissões local = produção, 295).
- Telas: portal (Início com previsto e saldo, Nova proposta, detalhe com documentos e comissão própria); Esteira > Aguardando validação; aviso na proposta interna; Cadastros > Vendedores > Dar acesso ao portal; alerta na Hoje (`portal_submissions_pending`).
- Local: usuário `corretor@corban-teste.local` (papel Corretor, vendedor "Corretor Teste"); Supabase local agora sobe com o Storage (antes estava excluído e nenhum upload funcionava no ambiente local).
- Banco recriado do zero: 27/27 contratos (novo `broker-portal-contract.sql`, 23 checagens); unit 184/184; e2e 33/33 (novo teste do portal: enviar, anexar, validar, recusar com motivo); build OK.

## Testes antigos e paridade local ↔ produção (24/09/2026, branch `chore/legacy-tests-cleanup`)
- Preflight sem as checagens do worker removido na F5; middleware não libera mais `/api/integrations/dispatch` sem sessão.
- 17 contratos SQL da era ChatGPT apagados (testavam modelos removidos, fotos únicas de migrations antigas ou regra substituída).
- Banco local agora igual a produção: `scripts/f0/baseline-acl-parity.sh` (permissões da base, sem os grants automáticos do Supabase), `supabase/baseline/20260924_prod_reference_data.sql` (tipos de componente, tipos de contrato globais, 53 convênios nacionais) e `supabase/baseline/20260924_prod_storage.sql` (bucket e políticas de documentos). O rebuild local roda os três logo após a base. Impressão digital de permissões local = produção (292 permissões, mesmo md5) antes da migration abaixo.
- A paridade revelou bug de produção da F1: `set_member_hierarchy` e `assign_member_access_role` falhavam por falta de permissão de coluna (Equipe não conseguia definir supervisor, filial, escopo nem papel personalizado). Migration `20260924221914_grants_hygiene_v1` corrige e tira de `anon` 5 funções. Aplicada em produção em 24/09/2026 (md5 conferido; impressão digital de permissões local = produção, 287; `anon` não executa nenhuma função).
- Consertados: `security-definer-inventory` (regra atual: toda função com privilégio de dono exposta confere quem chama), `tenant-ab-adversarial` (reescrito com comissão, recebimento e repasse; 28 checagens), `vertical-slice-workflow` (passa com o Storage). Novo `grants-hygiene-contract.sql`.
- Resultado com banco recriado do zero: 26/26 contratos, unit 183/183, e2e 32/32.

## F6 — andamento (branch `feature/f6-repasse`)
- Decisões do dono: modelo por pessoa (padrão da empresa + exceção), negativo carrega e desconta no máximo 30% por repasse, dois olhos (quem lança não aprova), conta por vendedor cadastrado com ou sem login. Desenho e exemplo numérico aprovados (ADR-0029).
- Migration `20260924190449_seller_payout_v1`: contas, lançamentos imutáveis, crédito automático na conciliação (divergente só após aceite), estorno proporcional com teto, vale/desconto parcelados, fechamento com limite de desconto, saque até o disponível, troca de modelo sem pagar duas vezes, aprovação por outra pessoa, `payout_alerts`. Inclui correção da F4 (originador = vendedor da proposta; vendedor sem login não herda hierarquia de quem digitou). Contrato `tests/security/seller-payout-contract.sql` 24/24.
- Telas: Repasse (contas, fechar período, abrir conta, aprovações, repasses em aberto), extrato da conta (lançamento avulso, saque, modelo da pessoa, aprovar/pagar), Configurações > Repasse, 2 regras na Central de atenção/Hoje.
- Banco local recriado do zero: 18 contratos de segurança passando; unit 184/184; e2e 31/31 (bônus e extrato com segunda pessoa, pago com comprovante). Aplicada em produção em 2026-09-24 (versão 20260924190449, md5 conferido; 0 recebimentos, sem backfill).
- Local: usuário de teste `financeiro@corban-teste.local` (papel Financeiro) para os testes com duas pessoas (`E2E_FINANCE_EMAIL`).

## F5 — andamento (branch `feature/f5-recebimento`)
- Decisões do dono: remover blocos 1 (rede + `profiles`), 2 (importação/financeiro antigos) e 3 (hub de integrações); tolerância de conciliação zero; alerta "paga sem recebimento" em 30 dias; confirmação de relatório por quem tem `financeiro.edit` (admin/gerente).
- Passo 0 feito: migration `20260924171033_remove_legacy_models_v1` (34 tabelas, 48 funções, 8 funções reescritas). Testada no banco local recriado do zero (baseline + migrations + seed): testes de segurança das fases F1–F4 iguais antes/depois; 19 testes SQL de modelos removidos apagados; unit 177/177; tsc e lint limpos; e2e 25/25 (4 fluxos só passam em série no dev server, por tempo). Telas antigas removidas: rede, financeiro, importações, integrações, regras-comissão antigas; cartões antigos da proposta. Aplicada em produção em 24/09/2026 (md5 conferido; condições, percentuais por grupo e componentes intactos; backup das 8 linhas removidas guardado fora do repositório).
- Testes SQL antigos que já falhavam antes da limpeza (herança) seguem falhando; não fazem parte do contrato das fases novas.
- Recebimento feito (ADR-0028): migration `20260924173938_commission_receipts_v1` (modelos de colunas por fonte e tipo, relatórios em conferência, conciliação ao centavo, lançamento imutável `commission_receipts`, aceite de divergência, `finance_alerts`). Contrato `tests/security/commission-receipts-contract.sql` 32/32. Telas: Financeiro (alertas + relatórios), Importar relatório (2 passos: ler colunas, importar), Conferência do relatório (vincular por ADE, ignorar com motivo, confirmar), Conciliação por contrato (aceitar divergência), recebido no cartão Comissão da proposta, 4 regras na Central de atenção/Hoje. Banco local recriado do zero: 17 contratos de segurança passando; unit 184/184; e2e 28/28 (fluxo completo de recebimento provado na tela). Aplicada em produção em 24/09/2026 (md5 conferido).
- Pendente F5: testar com relatório real de banco (à vista e diferido) quando o dono enviar; PR da F4 e da F5.

## F4 — andamento (branch `feature/f4-motor-comissao`)
- Motor único: migration `20260924154942_commission_engine_v1` (regras versionadas com precedência, imposto por regime + isenção da fonte pagadora, modos Cascata e Tabela por grupo, diferido em parcelas com resíduo na última, cálculo congelado e imutável por proposta). `src/lib/commission/distribution.ts` espelha a aritmética. Contrato `tests/security/commission-engine-contract.sql` 18/18; unit com o exemplo do dono. Aplicada em produção em 2026-09-24 (md5 conferido).
- Telas: Configurações > Comissão (regra padrão, regras específicas, fontes isentas), cartão Comissão na proposta (linhas por componente e totais do contrato; vendedor vê só a própria parte).
- Decisões do dono: dois modos (escolha do dono), sem gerente/supervisor a parte fica com a empresa, diferido repassado ou não por escolha do dono, todos os % do dono. Exemplo aprovado; correção: vendedor na parcela de 11,67 é 4,94 (não 4,93).
- Pendente: aposentar o grupo B (modelo rede/canais, payout_policies antigas, snapshots antigos e os cartões antigos da proposta) e ligar o cálculo ao financeiro (F5).

## F3 — andamento (branch `feature/f3-esteira`)
- Banco: `20260924142925_pipeline_direct_proposals_v1` (proposta direta com junção banco+ADE, etapa Paga, pendência com motivo/prazo e volta à análise, Paga manual com nota por quem tem esteira.edit, distribuição de leads rodízio/fila/manual, metas por valor pago). Contrato `tests/security/pipeline-contract.sql` 19/19. **Aplicada em produção** (md5 igual).
- Telas: Esteira nova (abas por etapa da empresa, alertas de pendência/prazo), Nova proposta, cartão Esteira na proposta, Metas (+ distribuição de leads), meta do mês no Hoje, Assumir lead.
- Decisões do dono: etapas padrão + configuráveis; distribuição decidida pelo dono; meta = valor pago; Paga manual por qualquer operador com nota.
- Itens finais da F3 feitos: kanban, Configurações > Etapas (migration `20260924143537_stage_settings_v1`, em produção, md5 igual), regra de pendência vencendo na Central de atenção e no Hoje. Alertas de comissão ficam para a F5.

## F2 — andamento (branch `feature/f2-cliente-unico`)
- Cliente único por CPF + histórico de contatos: migration `20260924124257_client_identity_v1`, contrato `tests/security/client-identity-contract.sql` 17/17. Telas novas de lista, cadastro e ficha 360 (CPF sem máscara).
- API pública v1: migration `20260924124341_public_api_leads_v1` (chaves com hash, escopo, limite/minuto, log sem dados pessoais, módulo api+leads), rota `POST /api/v1/leads`, `/api/v1/openapi.json`, tela Configurações > API. Corrige índice que permitia só um lead por cliente na vida.
- Testado no banco local (curl: 401/201/200/422/403/429 corretos; log do servidor sem chave, telefone ou CPF). **Ambas aplicadas em produção** (md5 igual aos arquivos).
- Pendente: leads da API entram sem dono (visíveis para admin/gerente/filial); distribuição automática fica para a F3.

## F1 — andamento (24/09/2026)
- Etapas 1–4 prontas: tokens e componentes, casca por jornada, ponte de paleta, busca Ctrl+K (server action, CPF nunca em URL), tela Hoje.
- 5a papéis e permissões: **aplicada em produção** (`20260924071259_organization_roles_permissions_v1`, md5 igual ao arquivo). 7 papéis padrão por empresa, papéis personalizados, `has_permission`, tela Configurações > Papéis.
- 5b alcance dos dados: **aplicada em produção** (`20260924114941_data_scope_visibility_v1`, md5 igual). Contrato 16/16.
- 5c módulos por plano: **aplicada em produção** (`20260924114956_organization_modules_v1`, md5 igual). Contrato 8/8. F1 concluída; próxima: F2.
- Testes: unit 318/318, Playwright público 8/8 e logado 19/19 (banco local), três contratos SQL em `tests/security/`.
- Ambiente local: `supabase` em portas 544xx (workdir em %TEMP%/f0/localsb), app `next dev --webpack -p 3200` com env apontando para o local; usuários de teste admin/supervisor/vendedor/vendedor2@corban-teste.local.

## F0 — concluído em 24/09/2026 (dia)
- 21 migrations de produção trazidas ao Git byte a byte (21/21 md5), via `scripts/f0/export-baseline.ps1` (senha em prompt oculto, só leitura).
- Baseline `supabase/baseline/20260924_prod_schema_baseline.sql` restaurado em Supabase local e comparado com produção: tabelas, funções, policies, triggers e índices idênticos (md5 de policies e corpos de funções iguais).
- Seed da empresa fictícia roda no banco local (1 org, 2 filiais, 5 clientes, 3 leads).
- Supabase local de teste usa portas 544xx (543xx pertencem a outro projeto local; não mexer).
- **Grupo A aplicado em produção** (`20260924063004_remove_unused_group_a_v1`, md5 igual ao arquivo): 11 tabelas vazias e 11 funções removidas; produção com 94 tabelas e 145 funções. A trava da migration barrou a 1ª tentativa porque `seller_profiles` tinha 1 registro real; essa tabela saiu da lista.
- Código morto removido: `src/lib/ai-import` e seus testes. Unit 312/312, tsc, lint, build, Playwright 8/8.

## Limpeza aprovada pelo dono (24/09/2026)
- **Grupo A — remover logo após o baseline** (migration versionada + backup antes): `ai_credit_ledger`, `ai_usage_events`, `ai_usage_jobs`, `organization_ai_limits`, `import_jobs`, `import_layout_mappings`, `contracts`, `seller_addresses`, `seller_bank_aliases`, `seller_certifications`, `seller_payment_accounts` (11 tabelas; `lead_events` e `seller_profiles` saíram) e as funções só delas: `ai_credit_balance`, `guard_ai_write`, `platform_grant_ai_credits`, `platform_set_ai_limits`, `reserve_ai_job`, `settle_ai_job`, `confirm_import_mapping`, `replace_seller_address`, `resolve_seller_bank_alias`, `set_seller_payment_account`, `upsert_seller_certification`. Nenhuma é chamada pelo app.
- `seller_supervisions` saiu do grupo A: a função `can_view_seller_commission` (lê essa tabela) está nas policies RLS de `financial_events` e `financial_reconciliation_cases`. Remover quebraria o financeiro. Vai para o grupo B junto com a hierarquia (F1/F4).
- **Grupo B — remover na fase que substitui:** modelo rede/canais (`commercial_entities`, `commercial_relationships`, `commercial_channels`, `channel_commission_rule_versions`, `network_split_rule_versions`, `commission_rule_components`, tela `/app/rede`), políticas de repasse duplicadas, snapshots de comissão não usados, `seller_supervisions`, `seller_profiles` (1 registro real), `lead_events` (usada por `private.lead_write`), `profiles` (legado, verificar funções).
- Base legada de clientes: nova seção 16a e fase F5.5 no mapa.

## Observação de segurança para F1
- `createAdminClient()` (service role) aparece em `appContext.ts` (checagem de admin da plataforma), `team.server.ts` (convites) e rotas de plataforma. Uso parece legítimo; revisar na F1 junto com papéis.

---

# HISTÓRICO ANTERIOR (CORBAN OS V2)


**Atualização:** 18/09/2026
**Branch:** `architecture/corban-os-master-v2`

## Concluído
- Operational State Machine V0 + RBAC Hardening V0 live e contratos aprovados.
- Mesa operacional conectada à RPC transacional.
- ADR-0012 registrado: identidade canônica de proposta/tabela, múltiplos canais para o mesmo banco/tabela, rede Master/Sub/Parceiro, pagador independente, split versionado e componentes de comissão.
- Evidências reais analisadas: Daycoval Governo do Acre, Efetiva Mais/2tech e Bevicred. Confirmam códigos/nomenclaturas de canal distintos e remuneração variável para a mesma origem bancária.
- Migration `20260918_commercial_network_channels_v0.sql` preparada, NÃO aplicada.
- Contract `tests/security/commercial-network-channels-contract.sql` preparado.

## Modelo preparado
- commercial_entities
- commercial_relationships
- commercial_channels
- product_table_external_identities
- channel_commission_rule_versions
- commission_rule_components
- network_split_rule_versions
- proposal_external_identities
- proposal_commercial_snapshots

## Invariantes
- UUID Corban é identidade técnica canônica da proposta.
- Número externo da proposta é identidade forte, armazenada defensivamente como instituição + número.
- CNPJ/identidade da rede identifica produtor/Sub; não substitui identidade da proposta.
- Banco/tabela não são duplicados por canal.
- Master/Sub/Parceiro são papéis da relação, não classificação permanente da empresa.
- Split 100/0, 95/5, 90/10 etc. é versionado e pode variar por banco/tabela/componente.
- Comissão à vista, diferido, antecipação, bônus/campanha são componentes distintos.
- Produção, direito econômico, pagador, recebido e divergência são fatos distintos.
- Proposal congela rota e regras vigentes.

## Estado live após autorização
- `commercial_network_channels_v0` aplicado com sucesso.
- Contract executado sem exceções.
- Security advisor: 0 ERROR; permanece somente WARN de leaked-password protection e 2 INFO intencionais de platform tables.
- Performance advisor apontou FKs sem índice; patch `commercial_network_indexes_v0` aplicado dentro do hardening do escopo autorizado.
- Workspace `/app/rede` criado e navegação adicionada; nenhum dado comercial foi inventado.

## Próximo passo
1. Validar Preview Vercel do workspace de Rede.
2. Preparar Import Staging/Lineage para Daycoval, Efetiva Mais e Bevicred.
3. Construir configuração de entidades/relações/canais e regras em modo draft.
4. Publicação de regra financeira real continuará exigindo evidência determinística da fonte e validação apropriada.


## Execução autônoma seguinte
- Preview anterior da Rede validado com Vercel SUCCESS.
- Preparado `20260918_import_staging_lineage_v0.sql`: fonte → lote/hash → raw imutável → normalização versionada → candidatos de matching → decisão humana.
- Contract de segurança preparado.
- Workspace `/app/importacoes` e navegação adicionados; funciona fail-closed enquanto o schema não estiver live.
- Nenhum arquivo comercial foi importado/publicado e nenhum dado financeiro foi inferido.

## Human Gate atual — novo DDL
A próxima ação necessária é aplicar `20260918_import_staging_lineage_v0.sql` no Supabase de produção. É novo DDL e não está coberto pelas autorizações anteriores.


## Import Staging live
- Autorização recebida e `import_staging_lineage_v0` aplicada live com sucesso.
- Contract pós-apply passou sem exceções.
- Security advisor: 0 ERROR; apenas leaked-password WARN e 2 INFO intencionais de platform admin.
- Performance hardening de FKs do módulo de importação aplicado como `import_staging_indexes_v0`.
- Contrato documental de adapters criado em `docs/imports/IMPORT-ADAPTER-CONTRACT-V0.md`.
- Contrato TypeScript determinístico criado em `src/lib/imports/contract.ts`.
- Adapters iniciais Daycoval, Efetiva Mais e Bevicred criados em `src/lib/imports/adapters.ts`.
- Nenhuma publicação/importação de dados comerciais reais executada automaticamente.


## Continuação autônoma — UI e Import Engine
- Preview anterior validado com Vercel SUCCESS.
- Rede Comercial agora possui ações server-side com dupla proteção: papel admin/manager no app + RLS no banco.
- UI permite cadastrar entidade, relação e canal sem assumir que Master/Sub/Parceiro é tipo fixo da empresa.
- Nenhum seed comercial foi criado: banco/entidade/canal real continua vindo de evidência ou cadastro autorizado.
- Import Engine ganhou seleção explícita de adapter, SHA-256, validação determinística de linhas e chave de identidade de proposta.
- Preview dos últimos commits foi disparado; aguarda status.
- Próxima implementação sem DDL: tela de detalhe/revisão dos lotes e matching. Upload/ingestão real exige arquivo acessível ao runtime e fonte escolhida; publicação de mapping/regra financeira permanece separada.


## Matching review
- Preview da tela de lote anterior validado com Vercel SUCCESS.
- Revisão de candidatos agora registra decisão append-only em `import_decisions`, auditada pelo usuário autenticado.
- Perfis admin/manager/supervisor podem aprovar/rejeitar/marcar revisão; candidato ambíguo é bloqueado para aprovação direta.
- Matcher canônico fail-closed criado: número externo + instituição resolve proposta quando único; código externo de tabela resolve alias quando único; colisão ou ausência vira Human Gate.
- Nenhuma decisão altera proposta, catálogo ou financeiro automaticamente.


## Reconciliation visibility
- Matching-review Preview validado com Vercel SUCCESS.
- Lista de importações agora mostra prontidão: linhas normalizadas, matches fortes e revisões humanas por lote.
- Detalhe da proposta agora expõe identidades externas reconciliadas e snapshot de rota comercial quando existirem.
- Documento `RECONCILIATION-ENGINE-V0.md` fixa prioridade de identidade e separa decisão de matching de mutação de catálogo/proposta/financeiro.
- Próxima fronteira de domínio: aplicar decisão aprovada de forma transacional e idempotente. Isso exigirá RPC/DDL novo para garantir atomicidade e lineage, portanto deve ser preparado antes do próximo Human Gate.


## Approved match application live
- `apply_approved_import_match_v0` aplicado no Supabase com sucesso após autorização explícita.
- Contract live passou: RPC existe, anon sem EXECUTE, authenticated com EXECUTE e lineage protegido por RLS.
- Security advisor permanece 0 ERROR; WARN conhecido apenas para leaked-password protection.
- UI agora separa claramente: sugerir match → registrar decisão → aplicar vínculo aprovado.
- Aplicação é idempotente e cria somente identidade externa de proposta/alias de tabela; não publica comissão, pagamento ou receita.
- Preview do fluxo atualizado disparado na Vercel.


## Adversarial commercial-network hardening prepared
- Vercel baseline `b9b5cbd` confirmed SUCCESS after prior failed historical commits.
- Adversarial review confirmed a remaining integrity gap: tenant RLS restricted row visibility but simple UUID FKs could still reference another tenant if an ID became known.
- Prepared `20260918_commercial_network_integrity_hardening_v0.sql` to enforce same-organization references across commercial relationships/channels/table aliases/proposal identities/snapshots/rules.
- Same migration freezes already-published commission and network split rule versions against update/delete.
- Security contract prepared; migration NOT applied because it is new production DDL.


## Commercial integrity hardening live
- Autorização recebida e `commercial_network_integrity_hardening_v0` aplicada com sucesso.
- Contract pós-apply passou sem exceções.
- Security advisor: 0 ERROR; permanecem apenas 2 INFO intencionais de Platform Admin e WARN de leaked-password protection.
- Same-organization guards agora protegem referências da rede comercial; regras de comissão/split publicadas ficam imutáveis.
- Próxima frente preparada sem DDL: `FINANCIAL-TRUTH-LEDGER-V0.md` e workspace `/app/financeiro`.
- Workspace financeiro é deliberadamente read-only/readiness: não calcula nem publica receita enquanto ledger append-only não estiver autorizado.
- Preview Vercel do novo workspace disparado.


## Financial Truth Ledger prepared — Human Gate
- Vercel commits `5c70b393` e `0007e6da` confirmados SUCCESS.
- Preparado `20260918_financial_truth_ledger_v0.sql`: eventos financeiros append-only, evidence lineage e casos de reconciliação expected/reported/settled.
- Idempotency por tenant, reversão por evento compensatório, valores numeric, nenhum UPDATE/DELETE autenticado sobre histórico financeiro.
- Contract de segurança preparado.
- Migration NÃO aplicada: novo DDL financeiro de produção exige autorização explícita.


## Financial ledger live + import hardening
- Financial Truth Ledger V0 confirmed live; finance dashboard now reads live event/reconciliation counts.
- Corrective hardening applied to `apply_approved_import_match`: superseded approvals cannot be applied; candidate/decision/normalized-row lineage must agree; proposal/table/channel tenant consistency is checked; an existing external identity pointing to a different canonical target now fails closed.
- Authenticated retains RPC EXECUTE; anon does not.
- Performance advisor initially found 10 uncovered FKs + 1 RLS init-plan warning. Corrective patch applied; recheck now has no unindexed-FK or auth-RLS warnings, only unused-index INFO (expected on a new/empty system) and Auth connection-strategy INFO.
- Vercel `f876e730` SUCCESS.


## Expected commission publisher prepared — Human Gate
- Prepared `20260918_expected_commission_publisher_v0.sql` and contract.
- Publisher is deterministic and SECURITY INVOKER: requires supervisor+ role, frozen proposal commercial snapshot, published commission rule, published split when present, and explicit `calculation_base_amount` frozen in snapshot.
- Publishes only `commission_expected`, never `payment_received`.
- Component calculation supports fixed/percentage and deferred anticipation factor; tenant entitlement applies frozen upstream split when component-compatible.
- Idempotency key prevents repeated publication for the same proposal/rule/component/split.
- No production apply performed: this function creates financial facts and is therefore a new financial-publication DDL Human Gate.


## Expected commission publisher live
- Autorização recebida; `expected_commission_publisher_v0` aplicada com sucesso.
- Runtime contract: SECURITY INVOKER confirmado, authenticated EXECUTE=true, anon EXECUTE=false.
- Security Advisor permanece 0 ERROR; WARN conhecido de leaked-password protection continua.
- Proposal detail agora possui ação supervisor+ para publicar comissão esperada e lista fatos financeiros da proposta.
- UI deixa explícito que comissão esperada não significa recebida.
- Preview do commit `9ee01ffa` disparado.


## Evidence-backed financial reconciliation prepared — Human Gate
- Vercel `9ee01ffa` and `60807908` confirmed SUCCESS.
- Prepared `20260918_financial_reconciliation_publisher_v0.sql` + contract.
- Evidence publisher accepts only commission_reported/payment_received/downstream_paid and requires bank/partner/import/payment/manual-review evidence; proposal matching alone cannot create settlement.
- Idempotency combines event/proposal/component/source/reference.
- Reconciliation refresh deterministically aggregates expected vs reported vs received and classifies open/matched/divergent/human_required.
- Migration NOT applied because it introduces new financial publication RPCs.


## Evidence-backed reconciliation live
- Authorized `financial_reconciliation_publisher_v0` applied successfully.
- Runtime verified both RPCs SECURITY INVOKER, authenticated EXECUTE=true, anon=false.
- Finance workspace now exposes expected / reported / received / divergence cases.
- Proposal server action can refresh deterministic reconciliation for a component.
- No bank/partner report has been ingested and no received revenue has been fabricated.
- Next integration boundary: turn approved import evidence into reported/settled financial events only when the source semantics explicitly prove the corresponding financial fact.


## Reconciliation preview repaired + financial import semantics
- Detected Vercel failure on `d2444db`; root cause in repository was malformed JSX in `/app/financeiro`.
- Fixed in `db9ffb60`; Vercel confirmed SUCCESS.
- Added `IMPORT-FINANCIAL-SEMANTICS-V0.md` defining source classes and fail-closed publication rules.
- Known Daycoval Gov Acre, Efetiva Mais table evidence and Bevicred table evidence remain commercial_offer evidence only; they cannot publish payment_received.
- No real financial rows inserted.


## Import financial semantics enforced in code — next DDL gate
- Known adapters now carry explicit `financialSemantic`; Daycoval/Efetiva/Bevicred table adapters are `commercial_offer`.
- Engine fail-closes financial publication unless source semantics are commission_statement/payment_statement/network_payment_statement.
- Batch review UI surfaces the semantic class and explicitly states commercial_offer does not publish receipt.
- Prepared `20260918_import_source_financial_semantics_v0.sql` to persist source semantics and freeze semantic reinterpretation after a source has batches.
- Migration NOT applied: new production DDL requires explicit authorization.


## Import source financial semantics live
- Authorized `import_source_financial_semantics_v0` applied successfully.
- Runtime verified semantic columns exist with default `commercial_offer`; freeze trigger helper is not executable by authenticated/anon.
- Security Advisor remains 0 ERROR; known leaked-password WARN persists.
- Added governed source registry to `/app/importacoes`: admin/manager can create source + explicit financial semantic, with reviewer/timestamp recorded.
- Existing source semantics become immutable once batches reference the source.
- No real source records or financial facts were fabricated by the assistant.
- Preview for source registry triggered.


## Autonomous MVP acceleration — external deployment gate reached
- User pre-authorized all migrations/changes following triple-review + adversarial pattern until an external configuration is required.
- Applied `atomic_import_ingestion_v0`: atomic, tenant-scoped, SHA-256-idempotent ingestion of normalized batches; SECURITY INVOKER, authenticated only.
- Added dependency-free CSV + HTML-XLS parsing and governed upload UI. XLSX deliberately fails closed pending a homologated binary parser.
- Applied `commercial_rule_management_rpc_v0`: admin/manager atomic publication of immutable commission rules and split versions; UI added in `/app/rede`.
- Dashboard now includes expected commission, proven receipts, financial divergences and human-review signals.
- Review 1 (completeness) found/fixed canonical column mismatches: import_sources.is_active and product_tables.status.
- Review 2 (adversarial) found/fixed reviewer identity bug: source semantic reviewer now uses authenticated user.id, not a non-selected membership field.
- Review 3 database/runtime: new RPCs confirmed SECURITY INVOKER, authenticated EXECUTE=true, anon=false; Security Advisor 0 ERROR. Known leaked-password WARN remains.
- Deployment validation is externally blocked: Vercel Hobby build-rate limit returns upgradeToPro=build-rate-limit for current commits. This is not a project build error and cannot be changed from current connected tools.

- Vercel plan was upgraded by the owner on 2026-09-18; trigger a fresh preview commit because prior commit status remains the historical Hobby rate-limit failure.


## Post-upgrade continuous execution
- Vercel plan upgrade removed Hobby build-rate-limit; fresh previews now start normally.
- Continued adversarial finance hardening: `financial_truth_write_path_hardening_v0`, `financial_rpc_advisor_hardening_v0`, and `financial_truth_guard_trigger_v0` applied live.
- Financial reported/received/downstream-paid facts now require governed evidence RPC; direct INSERT path is blocked by trigger defense-in-depth.
- Import evidence semantics enforced live: commercial_offer cannot prove commission/payment; import raw-row/decision lineage must match batch.
- Reconciliation identity is unique per proposal/component; zero-evidence expected commissions remain open rather than false divergent.
- Financial RPCs verified SECURITY INVOKER, authenticated only; trigger helper not executable; Security Advisor 0 ERROR. Known leaked-password protection WARN remains external configuration.
- Finance UI links reconciliation to proposal and formats BRL.
- Daycoval CSV fallback enabled while XLSX remains fail-closed until binary parser homologation.
- Current Vercel build failures are now actual project builds (not rate limit); simplified JSX expressions and triggered preview at HEAD for diagnosis.


## Triple-review continuation
- Review pass 1: removed remaining nullish-coalescing expressions embedded in JSX array literals in Network/Finance summaries to isolate parser/build regressions.
- Review pass 2: verified governed finance actions and live DB guards; financial evidence trigger remains live and Security Advisor remains 0 ERROR.
- Review pass 3: attempted proposal reconciliation UI; preview failed, so the UI delta was rolled back while keeping the already-existing server action and live reconciliation RPC intact. No broken preview change was accepted as complete.
- Vercel continues to return project-build failures, but connected Vercel identity exposes no team/project logs. GitHub status provides only failure URL, not compiler output.
- Current external blocker: exact Vercel compiler/build log is inaccessible to available tools; further blind changes would violate the adversarial/review rule.


## Build typecheck correction
- Vercel compiler log supplied by owner identified TS2322 in `/app/importacoes`: form server action returned `{batchId}`.
- Corrected `ingestImportFile` to return `Promise<void>`; second review removed now-unused RPC return binding.
- Previous compiler phase had already confirmed webpack compilation success; failure was TypeScript-only.
- Triggering a clean preview from documented HEAD because GitHub had not attached a Vercel status to the correction commits.


## Preview restored after TypeScript correction
- Owner-provided Vercel screen confirms deployment FqTD5cVf7 for commit 2466f0c is Ready/Latest on Preview after 36s.
- Login surface rendered in deployment preview; server-action TS2322 is resolved.
- GitHub status lagged as pending at verification time, but Vercel UI is authoritative for this deployment and shows Ready.
- Resume remaining MVP implementation from green preview baseline; do not modify main.


## MVP closure wave — pre-authorized autonomous execution
- Deterministic import matching RPC live: exact proposal identity > strong table alias > ambiguous/none human review; suggestions never mutate canonical truth.
- Ingestion now runs matching automatically after atomic batch creation.
- Added governed generic CSV adapters for commission statements, received-payment statements and network-payment statements; adapter semantic must exactly match immutable source semantic.
- Approved+applied exact import decisions can publish financial facts through a guarded RPC; publication auto-refreshes reconciliation. Commercial-offer evidence remains blocked.
- Added per-component proposal commercial snapshots so upfront/deferred/anticipated/bonus splits can differ. Route freeze selects published split by relationship/bank/table/component specificity and freezes it.
- Hardened commercial snapshot writes with trigger defense-in-depth: authenticated clients cannot bypass the freeze RPC.
- Added native XLSX parsing with ExcelJS 4.4.0; CSV and legacy HTML-XLS remain supported.
- Review 1 completeness: fixed missing automatic matching and source semantic equality.
- Review 2 adversarial: identified and closed direct commercial snapshot insert bypass; financial facts still require approved+applied exact identity plus evidence semantics/date/amount.
- Review 3 runtime: new RPCs are SECURITY INVOKER, authenticated-only; Security Advisor remains 0 ERROR. Performance Advisor found 3 new uncovered FKs; covering indexes applied.
- No financial or commercial production facts were fabricated; new snapshot table currently has zero rows.
- Trigger fresh Vercel preview to typecheck the full closure wave.


## Operational evidence + native XLSX closure
- Added native XLSX server parser via ExcelJS 4.4.0; Daycoval/Efetiva adapters can consume XLSX after parsing.
- Added evidence-backed proposal PAID path: direct approved→paid updates now fail unless transaction-local evidence gate is set by `confirm_proposal_paid_from_import`.
- PAID evidence requires supervisor+, latest approved+applied exact proposal match, source semantic `production_report`, explicit canonicalStatus=paid, raw status and occurredAt.
- Adversarial correction: raw strings such as “pago/liberado” are NOT auto-mapped to paid; generic production adapter requires an explicit canonical-status column.
- Proposal status evidence is append-only/idempotent and tenant-scoped.
- Runtime: confirm_proposal_paid_from_import SECURITY INVOKER; authenticated=true; anon=false. Security Advisor 0 ERROR; only known leaked-password WARN + intentional platform INFO remain.
- Remaining validation boundary is Vercel typecheck/build for this full wave plus external Supabase leaked-password setting before real production.


## Continuous closure after auth hardening
- Revalidated live critical closure RPCs: generate_import_match_candidates, freeze_proposal_commercial_route, confirm_proposal_paid_from_import, and publish_financial_fact_from_import_decision are SECURITY INVOKER; authenticated=true; anon=false.
- Live closure tables remain empty for component snapshots/status evidence, so no production facts were fabricated during validation.
- Review found stale import error copy after native XLSX support; corrected to advertise CSV/XLSX/XLS-HTML accurately.
- Continue from commit 49c1249b; Vercel preview validation required for this HEAD, but no new external configuration is currently needed.


## E2E/adversarial closure contract correction
- Re-ran the MVP closure SQL against live Supabase and initially got a false failure because the test expected a non-existent dedicated paid trigger name.
- Confronted live trigger/function definitions: paid evidence enforcement is correctly embedded in guard_proposal_status_transition via corban.paid_evidence_rpc and paid_requires_confirmed_operational_evidence.
- Corrected the contract to inspect the actual guard implementation and added confirm_proposal_paid_from_import to RPC exposure checks.
- Re-ran corrected contract against live DB: [] (zero failures).
- This is a test correction, not a weakening of the paid evidence invariant.


## MVP UX closure wave
- Added Rede comercial, Importações, Financeiro and Configuração to primary authenticated navigation; previously implemented modules are now reachable without manual URLs.
- Removed duplicate production_report semantic option in source creation.
- Exposed the existing generic production/status adapter in import adapter selection; source semantic and adapter semantic remain fail-closed in ingestion.
- Reconfirmed generic production adapter only maps canonical paid when the source explicitly supplies canonical_status=paid; arbitrary raw status is preserved but not promoted.


## Operational UX closure
- Added direct proposal navigation from digitization queue and operational cases.
- Adversarial review caught an attempted customer-list link before its target route existed; reverted immediately, then implemented the target safely and re-enabled navigation.
- Added tenant-safe Customer 360 detail at /app/clientes/[id] using RLS-backed client/proposal/document metadata queries; CPF remains masked and private document bytes are never exposed.
- Confronted live proposals_v2 schema to confirm customer_id exists before accepting the Customer 360 query.
- No production data mutation performed by this UX wave.


## Joint ChatGPT + Claude Code execution protocol — 18/09/2026
- Coordination contract added at `/.ai/CLAUDE-LONG-RUN.md` (commit `f15d0d7`).
- Claude Code long queue: reconcile live integration schema with repo; finish deterministic 2Tech BuscaContrato adapter; canonical normalization; conflict/matching hardening; operational/financial linkage; Import/Proposal/Finance UX; adversarial tests/build.
- Bevicred live authentication/API key is deferred and must not block this queue.
- Claude should inspect/use available token-saving/codebase tools when appropriate (Graphify, Caveman, Superpowers, context-mode, Context7/official docs), reuse indexes/caches, and avoid repeated large-file reads.
- Git + state files are the handoff bus; the user is not a courier between ChatGPT and Claude.
- ChatGPT may advance live Supabase; Claude reconciles through forward-only migrations and never rewrites applied history.


## LONG-RUN handoff — 18/09/2026 (blocos A–G)
**Concluído (commits em `architecture/corban-os-master-v2`):**
- A: 7 migrations espelho do estado live em `supabase/migrations/20260918_*` (contrato de integração, guards, execution ledger, mapeamentos, imutabilidade raw, dedupe de policy). Nada re-aplicado.
- B: `src/lib/imports/twotech.ts` (adapter `2tech/busca_contrato_file`), registrado em `adapters.ts`/`engine.ts` e na tela de importação (`sourceKey=2tech_busca_contrato`, exige fonte `production_report`).
- C/D: `canonical.ts` e `conflicts.ts`.
- E: código financeiro existente auditado; defeitos achados e corrigidos em migrations PREPARADAS (abaixo). Dashboard já subtrai reversões quando existirem.
- F: tela de lote (linhagem, conflitos, evidência por linha), RBAC de comissão/financeiro.
- G: `npm run test:unit` = 31 passam; `tsc` limpo; `eslint` 0 erros; `next build --webpack` passou (antes das últimas edições de RBAC; typecheck e lint rodados depois).

**Human Gate acumulado (nada disso aplicado no Supabase remoto):**
1. `20260919_revoke_excess_table_privileges_v1.sql` — ALTA prioridade: `authenticated` tem TRUNCATE/REFERENCES/TRIGGER nas tabelas de tenant (ignora RLS e triggers de imutabilidade). Não é alcançável via PostgREST, mas é defesa em profundidade.
2. `20260919_financial_reversal_paths_v1.sql` — reconciliação hoje SOMA reversões; corrige netting, cria `publish_financial_reversal`, bloqueia INSERT direto de reversal/adjustment. Compilou em transação com rollback; nada persistido. Ao aplicar, adjustments diretos deixam de ser possíveis (não há uso no app).
3. `20260919_import_batch_adapter_lineage_v1.sql` — `attach_import_batch_adapter`; a action já chama a RPC de forma best-effort.
4. Após aplicar: rodar `tests/security/financial-reversal-paths-contract.sql`.

**Não feito / pendências reais:**
- Arquivo real BuscaContrato não disponível: aliases de colunas de identidade/instituição/produtor são provisórios e `KNOWN_TWOTECH_SCHEMA_FINGERPRINTS` está vazio.
- Testes A/B de tenant com JWT reais e testes comportamentais SQL (imutabilidade, FKs cross-tenant) exigem identidades de teste (banco live tem 0 usuários); não criei usuários artificiais.
- Máscara de comissão é a nível de aplicação; RLS não filtra colunas. Avaliar view/RPC segura antes de produção multi-perfil.
- Bevicred API segue adiada.
- Vercel: validar Preview do HEAD desta branch.

**Próxima tarefa executável:** com arquivo real BuscaContrato, registrar impressão de schema, confirmar aliases e adicionar teste com fixture anonimizada; após autorização, aplicar gates 1–3.


## LONG-RUN parte 2 — handoff 19/09/2026
**Commits (branch `architecture/corban-os-master-v2`):** `183075b` reversão parcial + attach por batch; `e5e3033` fixes RBAC helper/digest; `1f1c2fe` harness SQL; `8beb718` hardening de reconciliation cases; `4140082` pipeline genérico + fix HTML + matcher; rbac central; comissão exata; docs de auditoria/handoff (último commit desta lista).

**Migrations já aplicadas externamente:** `20260919_revoke_excess_table_privileges_v1` (ChatGPT). NÃO reaplicar.

**Migrations PREPARADAS, NÃO APLICADAS (aplicar nesta ordem, cada uma após autorização):**
1. `20260919_restore_rbac_helper_execute_v1.sql` — CRÍTICA: sem ela nenhuma escrita com RBAC funciona para usuário real.
2. `20260919_fix_digest_search_path_v1.sql` — CRÍTICA: ingestão e publisher de evidência.
3. `20260919_financial_reversal_paths_v1.sql` — reversão parcial, guard, refresh que subtrai, expected publisher governado.
4. `20260919_reconciliation_cases_write_hardening_v1.sql` — depende da 3.
5. `20260919_import_batch_adapter_lineage_v1.sql`.
Depois de aplicar: rodar `tests/security/financial-reversal-paths-contract.sql` (estrutural) e os dois `*-rollback.sql` (comportamentais; terminam em RAISE EXCEPTION por desenho — passa se a mensagem começar com `RESULTS: ALL PASS`).

**Testes:** `npm run test:unit` 48 passam; `tsc` limpo; `eslint` 0 erros; `next build --webpack` compilou; SQL rollback-only: 57/57 (reversão/attach/ingest) e 10/10 (reconciliation), com as migrations preparadas executadas na mesma transação e nada persistido (verificado depois).

**Achados:** ver `docs/audits/AUDIT-2026-09-19-TENANT-RESOLUTION-AND-LIVE-BLOCKERS.md` (classificação A/B/C de todas as funções com `limit 1`; blockers live; ledger).

**HUMAN GATES:** aplicar as 5 migrations acima; decidir modelo multi-org do app (hoje falha fechado com 2+ memberships); `create_customer_with_timeline` sem role check/tenant explícito (B); mascaramento de comissão por coluna exige view/RPC (B); Supabase Leaked Password Protection (externo). Bevicred segue adiada.

**Não feito:** UI de reversão/resolução de casos (depende das migrations aplicadas); tabela persistente de conflitos de importação (exigiria DDL novo); E2E com navegador (sem credenciais/usuário de teste); pipeline operacional/backend API além do que existe.

**Próximo ponto exato de retomada:** após o ChatGPT/usuário aplicar as migrations 1–2, rodar o harness rollback-only completo contra o live; então implementar UI de reversão (`publish_financial_reversal`) e resolução de casos em `/app/financeiro`, e o registro persistente de conflitos (`import_conflicts`) com DDL preparado. Com arquivo real BuscaContrato: registrar impressão de schema e confirmar aliases.


## LONG-RUN parte 3 — handoff 19/09/2026
**Commits (branch `architecture/corban-os-master-v2`, HEAD no push final):** `e6cd557` helper INVOKER + lineage em schema private + auditoria definer; `1f38dfe` UI financeira + ledger; `306f90f` conflitos/format detection/money; `ce…` E2E rollback + fixes de blockers; commit final de docs. (`git log --oneline` tem a lista completa.)

**LIVE (não reaplicar):** revoke_excess_table_privileges_v1, restore_rbac_helper_execute_v1, fix_digest_search_path_v1, financial_reversal_paths_v1, reconciliation_cases_write_hardening_v1.
**NOT LIVE (preparadas, aplicar nesta ordem após autorização):**
1. `20260919_fix_import_matching_uuid_aggregate_v1.sql` (matching + guard de candidatos) — CRÍTICA
2. `20260919_import_apply_rls_v1.sql` — CRÍTICA
3. `20260919_import_identity_case_normalization_v1.sql` — CRÍTICA (depende de 2 para o teste)
4. `20260919_financial_read_rbac_v1.sql` — reduz leitura de `agent`; app já gateia por role.
5. `20260919_rbac_helper_security_invoker_v1.sql` — remove o WARN do advisor.
6. `20260919_import_batch_adapter_lineage_v1.sql` (substituta segura, schema `private`).
7. `20260919_import_conflicts_v1.sql`.
Após aplicar: rodar os harnesses rollback-only (todos terminam em RAISE EXCEPTION; passam se a mensagem começa com `RESULTS: ALL PASS`) e os contratos estruturais (`security-definer-inventory-contract.sql`, `financial-reversal-paths-contract.sql`, `integration-contract-v1-contract.sql`).

**Testes:** `npm run test:unit` 65 passam; tsc limpo; eslint 0 erros; `next build --webpack` ok; SQL rollback-only: E2E financeiro 44/44, tenant A/B 19/19, conflitos 24/24, helper+lineage 32/32, reversão 57/57, reconciliation 10/10 (com as migrations preparadas executadas na mesma transação; nada persistiu).

**Bugs/vulnerabilidades desta rodada:** ver `docs/audits/AUDIT-2026-09-19-E2E-LIVE-BLOCKERS.md` e `AUDIT-2026-09-19-SECURITY-DEFINER.md` (min(uuid); apply sem policy; identidade duplicada por caixa; forja de candidato/identidade por agent; leitura financeira aberta; definer exposto).

**HUMAN GATES:** aplicar as 7 migrations; modelo multi-org do app (fail-closed com 2+ memberships); colunas de comissão em `proposal_commercial_snapshots`/`import_normalized_rows` (views por coluna); `product_table_external_identities` exige manager+ mas o RPC admite supervisor; identidade de teste para E2E de navegador; Leaked Password Protection; arquivo real BuscaContrato (aliases e fingerprint seguem PROVISÓRIOS/vazios). Bevicred adiada.

**Não feito:** E2E de navegador; entidade Lead; integração outbound de submissão; UI para conflitos persistidos (o lote recalcula ao vivo); views por coluna.

**Próximo ponto exato de retomada:** com as migrations 1–3 aplicadas, rodar o E2E rollback e habilitar a UI do lote a ler `import_conflicts`; depois views por coluna para comissão e seletor de organização multi-org.


## Revisão 3x de import_conflicts (9e6d851..321ac3d) — 19/09/2026
**Achados e correções (migration ainda NÃO live; nada aplicado):**
- Integridade conflict→raw_row→batch→tenant: o guard de `import_conflict_rows` já checava lote (9e6d851); adicionados: conflito sem evidência raw é rejeitado (`conflict_evidence_required`), raw ids duplicados são deduplicados (evitava erro de PK e quebra de idempotência), teto de 500 findings por chamada, `detail` limitado a 8000 bytes (CHECK), nota de resolução 10–2000 caracteres no RPC.
- UI do lote: três estados explícitos (tabela ausente `42P01/PGRST205`, falha de consulta = alerta vermelho, tabela disponível mesmo vazia); antes qualquer erro virava "indisponível" e tabela vazia exibia texto errado. Abertos primeiro, limite 50 visíveis, números das linhas raw exibidos, achados calculados (cross-lote) continuam visíveis com rótulo correto.
- Action `resolveImportConflict`: valida UUIDs, nota 10–2000, confirma que o conflito pertence ao lote (RLS+batch), `resolved_by/at` só do banco.
- Risco aceito (B): `detail` é informado pelo chamador supervisor+ e não é reverificado contra o raw; a evidência verificável são os vínculos às linhas raw imutáveis.
**Testes:** unit 65 ok; tsc limpo; eslint 0 erros; build ok; `tests/security/import-conflicts-rollback.sql` 30/30 (rollback-only, com a migration executada na mesma transação).
**LIVE (não reaplicar):** revoke_excess_table_privileges_v1, restore_rbac_helper_execute_v1, fix_digest_search_path_v1, financial_reversal_paths_v1, reconciliation_cases_write_hardening_v1. **NOT LIVE:** import_conflicts_v1 e as demais da lista anterior.
**Próximo ponto:** aplicar migrations 1–3 (matching/apply) e depois import_conflicts_v1; views por coluna para comissão; seletor multi-org.


## Live reconciliation correction — 19/09/2026 (ChatGPT)
Supabase `list_migrations` is authoritative for applied state. Confirmed LIVE; DO NOT REAPPLY:
- `20260919001901 fix_import_matching_uuid_aggregate_v1`
- `20260919001905 import_apply_rls_v1`
- `20260919001910 import_identity_case_normalization_v1`
- `20260919002119 rbac_helper_security_invoker_v1`
- `20260919002127 financial_read_rbac_v1`
- `20260919002148 import_batch_adapter_lineage_v1`
Also live from prior wave: revoke_excess_table_privileges_v1, restore_rbac_helper_execute_v1, fix_digest_search_path_v1, financial_reversal_paths_v1, reconciliation_cases_write_hardening_v1.
`import_conflicts_v1` remains NOT LIVE. Do not infer migration state from older handoff sections; query live migration history first.
Security Advisor at reconciliation: only 2 intentional INFO for closed platform-admin tables; no WARN/ERROR.
Column-level debt confirmed live: authenticated still has table-level SELECT on `import_normalized_rows` and `proposal_commercial_snapshots`; sensitive commission values coexist with operational fields. Do not revoke blindly because current import/proposal UI depends on operational columns. Next safe design is explicit role-scoped views/RPCs plus app cutover, then privilege reduction.


## Closure wave — handoff 20/09/2026 (para o ChatGPT)
**LIVE (confirmado; NÃO reaplicar):** revoke_excess_table_privileges_v1, restore_rbac_helper_execute_v1, fix_digest_search_path_v1, financial_reversal_paths_v1, reconciliation_cases_write_hardening_v1, fix_import_matching_uuid_aggregate_v1, import_apply_rls_v1, import_identity_case_normalization_v1, rbac_helper_security_invoker_v1, financial_read_rbac_v1, import_batch_adapter_lineage_v1.
**NOT LIVE — aplicar nesta ordem após autorização (cada uma tem harness rollback-only):**
1. `20260919_import_conflicts_v1.sql` — `tests/security/import-conflicts-rollback.sql` (30).
2. `20260920_column_security_and_tenant_derivation_v1.sql` — `tests/security/e2e-financial-flow-rollback.sql` (executar a migration antes, na mesma transação; ~70 checagens incl. colunas, multi-org, tenant B). ATENÇÃO: depois dela o app já usa `list_import_rows`/`get_commercial_route`; antes dela o app usa fallback operacional.
3. `20260920_reconciliation_resolution_immutability_v1.sql` — `tests/security/reconciliation-cases-hardening-rollback.sql` (17).
4. `20260920_leads_v1.sql` — `tests/security/leads-rollback.sql` (29).
Depois de aplicar: `tests/security/security-definer-inventory-contract.sql`, advisors de segurança/performance.
**Commits:** ver `git log 7d0385b..HEAD` (coluna+tenant, regressão NULL-role, app multi-org, resolução imutável, executor outbound, leads, docs).
**Testes:** unit 82; tsc; eslint 0 erros (4 warnings antigos/triviais); build; SQL rollback-only conforme acima, nada persistido.
**Bugs/vulnerabilidades:** ver `docs/audits/AUDIT-2026-09-20-CLOSURE-WAVE.md`.
**HUMAN GATES:** aplicar as 4 migrations; decidir se `agent` pode ver comissão da PRÓPRIA simulação/proposta (`proposals_v2`, `simulations`); identidade de teste para E2E de navegador; Leaked Password Protection; arquivo real BuscaContrato (aliases/fingerprint seguem provisórios); Bevicred adiada.
**Dependências externas:** nenhuma credencial usada; nada enviado a provider real.
**Não feito:** UI de conflitos além do lote; intake de leads por webhook (WhatsApp/Meta) — o schema já suporta external_ref; persistência do executor em `integration_runs` (interface pronta, adapter Supabase não escrito); E2E de navegador.
**Retomada exata:** após aplicar 1–4 rodar os harnesses; então escrever o repositório Supabase do executor (`RunRepository` -> `integration_runs`/`integration_run_artifacts`) e o primeiro provider real (não Bevicred) com allowExternal controlado.


## LIVE closure-wave application — 19/09/2026 (ChatGPT)
User authorized the live Human Gate with "continue". Applied successfully, in order, and verified after each step:
- `20260919024443 import_conflicts_v1`
- `20260919024457 column_security_and_tenant_derivation_v1`
- `20260919024513 reconciliation_resolution_immutability_v1`
- `20260919024526 leads_v1`
Post-apply checks: conflict tables/functions exist; authenticated lost direct table SELECT on mixed economic tables and must use governed RPCs; anon cannot execute private economic readers; reconciliation guard contains immutable-resolution enforcement and refresh preserves resolved status; leads/lead_events exist, authenticated has no direct INSERT/UPDATE/DELETE, lead RPC is executable, anon cannot execute private.lead_write; lead/event counts remain zero.
Security Advisor after application: no WARN/ERROR; only the same 2 intentional INFO for closed platform admin tables.
Performance Advisor found one new actionable INFO: composite FK `leads(organization_id,customer_id)` lacked a covering index. Added repo migration commit `0ebb7f7` and applied live as `20260919024604 leads_customer_fk_index_v1`. Re-run removed the unindexed-FK finding. Remaining performance findings are unused-index INFO expected on the near-empty database plus Auth fixed connection-count INFO.
No synthetic business/test rows were persisted.
Next execution target: implement Supabase `RunRepository` for outbound executor against existing `integration_runs` / `integration_run_artifacts`, with tests and no real provider/network calls.


## Operational integration wave — handoff 21/09/2026 (para o ChatGPT)
**LIVE (não reaplicar):** todas as anteriores + import_conflicts_v1, column_security_and_tenant_derivation_v1, reconciliation_resolution_immutability_v1, leads_v1, leads_customer_fk_index_v1.
**(SUPERADO: ambas estão LIVE, ver seção 'LIVE operational integration application') — histórico do que foi preparado:**
1. `20260921_integration_run_state_machine_v1.sql` — `integration-runs-rollback.sql` (111 checagens). Colunas de lease/fencing, trigger de estados, artefatos append-only, guarda de segredos, funções de worker só `service_role`, SELECT de runs/artifacts restrito a supervisor+. Sem SECURITY DEFINER novo.
2. `20260921_operational_pipeline_write_hardening_v1.sql` — coberta por `operational-e2e-rollback.sql` (executar as DUAS migrations no mesmo bloco antes). Redefine `send_proposal_to_digitization` (mesmo corpo + token) e revoga DELETE/UPDATE em excesso.
**Depois de aplicar:** rodar `security-definer-inventory-contract.sql`, advisors de segurança/performance, e o worker: `new SupabaseRunRepository(createAdminClient())` (service role, servidor apenas).
**Testes:** unit 105; tsc 0; eslint 0 erros (4 warnings antigos); build ok.
**Bugs/vulnerabilidades:** ver `docs/audits/AUDIT-2026-09-21-OPERATIONAL-INTEGRATION-WAVE.md` (esteira forjável, ledger sem state machine, payload bruto legível, segredo persistível).
**HUMAN GATES:** aplicar as 2 migrations; arquivo real BuscaContrato (homologação em `docs/integrations/2TECH-BUSCACONTRATO-HOMOLOGATION.md`); regra de visibilidade de comissão em `proposals_v2`/`simulations` para agent; adapter catalog: cadastrar linha `local/fake` só em ambiente de teste (nunca em produção); Leaked Password Protection.
**Dependências externas:** nenhuma credencial usada; nenhuma chamada de rede; nenhum provider real iniciado.
**Não feito:** worker/cron que chama `executeRun` (interface pronta, sem processo agendado); botão de cancelar/reexecutar na UI (RPC `cancel_integration_run` existe); provider real.
**Retomada exata:** após autorização aplicar a migration 1, criar rota/worker servidor que instancie `SupabaseRunRepository` + `executeRun` com o provider `local/fake` num binding de teste (rollback-only), depois escolher o primeiro provider real quando houver arquivo/credencial.


## LIVE operational integration application — 19/09/2026 (ChatGPT)
Applied after reviewing Claude HEAD `a2aa621` and reconciling against live migration history:
- `20260919035427 integration_run_state_machine_v1`
- `20260919035447 operational_pipeline_write_hardening_v1`
Both applied successfully; DO NOT REAPPLY.
Post-apply verification: integration_runs now has lease/fencing/state columns; security advisor remains 0 WARN / 0 ERROR with only the same two intentional INFO on closed platform-admin tables. Performance advisor has no new actionable FK warning; remaining findings are unused-index INFO on the near-empty database plus Auth fixed connection-count INFO.
No synthetic operational data persisted: integration_runs=0, integration_run_artifacts=0, operational_events=0, digitization_jobs=0, operational_cases=0 at verification.
Next execution target: server-only worker/route that instantiates SupabaseRunRepository(createAdminClient()) and executeRun. Keep local/fake confined to rollback/test; no real provider/network call. Add governed cancel/retry UI only after worker path is proven. proposals_v2 direct UPDATE and customer_timeline_events direct INSERT remain explicit security debt to review before production.


## Worker + governance wave — handoff 22/09/2026 (para o ChatGPT)
**LIVE (não reaplicar):** todas as anteriores, inclusive `integration_run_state_machine_v1` e `operational_pipeline_write_hardening_v1`.
**ACHADO URGENTE NO LIVE:** `public.transition_operational_case` (usada por `/app/operacao`) grava em `operational_cases`/`digitization_jobs`/`operational_events`/`proposals_v2` sem o token que o hardening LIVE passou a exigir → toda transição de esteira falha hoje. Corrigida em `20260922_worker_governance_v1.sql` (NOT LIVE). Sugestão: aplicar esta migration antes de qualquer uso da esteira.
**NOT LIVE — `20260922_worker_governance_v1.sql`** (harness `tests/security/worker-governance-rollback.sql`, executar a migration antes na mesma transação; pré-requisitos todos LIVE):
1. HOTFIX `transition_operational_case` + `send_proposal_to_digitization` com token de proposta.
2. `proposals_v2`: escrita só por RPC (`create_proposal_from_simulation`, `prepare_proposal_documents`, `send_proposal_to_digitization`, `transition_operational_case`; `confirm_proposal_paid_from_import` já tem seu token), identidade imutável, sem DELETE.
3. `customer_timeline_events`: append-only + insert só por RPC (`create_customer_with_timeline` redefinida; `lead_write` DEFINER segue pelo caminho do owner).
4. Worker: `enqueue_integration_run`, `list_dispatchable_integration_runs`, `create_integration_reexecution` (service_role, SECURITY INVOKER) + colunas `parent_run_id` / `reexecution_reason`.
Sem SECURITY DEFINER novo; inventário inalterado.
**Como operar o worker:** definir `INTEGRATION_WORKER_SECRET` (>=24 chars) no servidor; `POST /api/integrations/dispatch` com `Authorization: Bearer <segredo>`; nada é agendado. Fake local só com `CORBAN_ALLOW_LOCAL_PROVIDERS=1` fora de produção. Ver `docs/integrations/WORKER-DEPLOYMENT.md`.
**Requests devem conter referências, não PII** (o payload persistido é redigido; CPF/tokens viram máscara).
**HUMAN GATES:** aplicar a migration; definir o segredo do worker e o agendador; arquivo real 2Tech; Leaked Password Protection; regra de comissão visível ao agent em `simulations`.
**Não feito:** agendador/cron; provider real; catálogo com linha `local/fake` (só em teste); UI de linhagem completa (mostra o pai da nova execução).


## LIVE worker governance application — 19/09/2026 (ChatGPT)
User explicitly authorized the Human Gate ("pode aplicar"). Applied successfully:
- `20260919044054 worker_governance_v1`
DO NOT REAPPLY.
Verified live after application:
- `transition_operational_case` now sets both `corban.operational_rpc` and `corban.proposal_rpc`; the regression introduced by the prior operational hardening is closed.
- `send_proposal_to_digitization` sets the proposal token.
- `integration_runs.parent_run_id` and `reexecution_reason` exist.
- dispatch RPC is executable by `service_role` and denied to `authenticated` / `anon`.
- no integration run/artifact fixture persisted (0/0 at verification).
- SECURITY DEFINER inventory is unchanged: 8 reviewed functions; all pin empty search_path; no anon EXECUTE; no new definer.
- Security Advisor: 0 WARN / 0 ERROR, only the same 2 intentional INFO on closed platform-admin tables.
- Performance Advisor: no new actionable warning; unused-index INFO reflects the near-empty database, plus Auth fixed connection-count INFO.
Next target: regression verification against the now-migrated live schema (integration-runs + operational E2E patterns), then configure a worker secret/scheduler only with an explicit deployment/configuration gate. No provider real/network call.


## Live regression + worker proof + scheduler readiness — handoff 23/09/2026 (para o ChatGPT)
**LIVE (não reaplicar):** todas, inclusive `worker_governance_v1` (20260919044054). O hotfix de `transition_operational_case` está comprovado LIVE (agent/supervisor movem a esteira; direto continua bloqueado; `paid` continua exigindo fonte financeira).
**Regressão LIVE executada (rollback-only, sem preludes):** worker governance 125/125, integration runs 111/111, operational E2E 72/72, financial E2E 93/93, leads 47/47 (o E2E financeiro e o de leads usam os caminhos de cliente/timeline/proposta alterados por worker_governance). Não rerodados: import conflicts (30) e reconciliation (18) — nada do que tocam mudou. Sem resíduo: runs/artifacts/leads/propostas/esteira/timeline/clients/financial_events = 0.
**NOT LIVE — revisar e aplicar (2 migrations pequenas e independentes):**
1. `20260923_worker_dispatch_hardening_v1.sql` — harness `tests/security/worker-dispatch-hardening-rollback.sql` (executar a migration antes, mesma transação). Substitui `list_dispatchable_integration_runs` (nova assinatura com `p_adapter_keys`; a antiga é dropada), `fail_integration_run` e `claim_integration_run` (histórico `diagnostic` por tentativa/lease expirado; mensagem hostil não trava). Sem SECURITY DEFINER novo. ATENÇÃO: o código novo do worker já chama a assinatura nova; aplicar a migration antes de habilitar o dispatch (hoje ele nem está habilitado: sem segredo).
2. `20260924_confirm_paid_replay_v1.sql` — harness `tests/security/proposal-paid-evidence-rollback.sql` (18 checagens). Só o replay de `confirm_proposal_paid_from_import` passa a devolver a evidência existente.
**Como o scheduler pode ser acionado:** ver `docs/integrations/WORKER-DEPLOYMENT.md` (Vercel Cron, n8n, GitHub Actions ou fila chamam `POST /api/integrations/dispatch` com Bearer; nada foi configurado).
**Testes locais:** unit 152 (novos 27 em worker-hardening), tsc 0, eslint 0 warnings, build ok.
**HUMAN GATES:** aplicar as 2 migrations; definir `INTEGRATION_WORKER_SECRET` e o agendador; arquivo 2Tech; regra de comissão do agent; convites/gestão de usuários da organização (ver `docs/PILOT-GAP-ANALYSIS.md`).
**Retomada exata:** após aplicar as migrations, rodar `worker-dispatch-hardening-rollback.sql` de novo já sem prelúdio (modo LIVE), e então testar o worker real com `CORBAN_ALLOW_LOCAL_PROVIDERS=1` em ambiente NÃO produtivo contra um binding de teste.


## LIVE closure migrations — 19/09/2026 (ChatGPT)
User explicitly authorized both reviewed migrations. Applied successfully, in order:
- `20260919140756 worker_dispatch_hardening_v1`
- `20260919140800 confirm_paid_replay_v1`
DO NOT REAPPLY.

Post-apply verification:
- new 3-argument `list_dispatchable_integration_runs(integer,timestamptz,text[])` exists; old 2-argument overload is gone;
- dispatch remains service_role-only; authenticated/anon denied;
- immutable diagnostic history is present in fail/takeover paths;
- secret-looking failure redaction is active;
- PAID confirmation replay path is present and idempotent;
- `integration_runs=0`, `integration_run_artifacts=0` immediately after verification;
- SECURITY DEFINER inventory remains exactly 8 reviewed functions, all with pinned empty search_path; no anon EXECUTE;
- Security Advisor: 0 WARN / 0 ERROR; only 2 intentional INFO for closed platform-admin tables;
- Performance Advisor: only INFO (unused indexes on near-empty DB + Auth fixed connection allocation); no new actionable warning.

Next P0 work is product/deployment rather than these migrations: organization user invitation/access lifecycle, worker secret+scheduler activation, and commercial decision on agent commission visibility. Real 2Tech remains blocked on a real file; Bevicred remains deferred.


## Pilot readiness wave - handoff 24/09/2026 (para o ChatGPT)
**LIVE (nao reaplicar):** tudo ate 20260924, incluindo worker_dispatch_hardening_v1 e confirm_paid_replay_v1.
**NOT LIVE - revisar e aplicar:** `supabase/migrations/20260925_team_access_lifecycle_v1.sql`. Cria `organization_invitations`, `organization_admin_events`, policies de time em `organization_memberships`, revoga INSERT/DELETE e restringe UPDATE a `role,status,updated_at` para `authenticated`, guard triggers e 5 RPCs INVOKER (`create_organization_invitation`, `revoke_organization_invitation`, `set_member_role`, `set_member_status` para authenticated; `accept_organization_invitations` so service_role) + `can_manage_member_role`. Sem SECURITY DEFINER novo. Harnesses: `tests/security/team-access-rollback.sql` (rodar o texto da migration antes, mesma transacao; 131 checagens) e `tests/security/pilot-e2e-rollback.sql` (45 checagens). Depois de aplicada, rodar ambos so com o bloco DO (modo LIVE).
**Antes de convidar alguem em producao (gates externos):** Supabase Auth > URL Configuration: Site URL e Redirect URL `<origin>/auth/definir-senha`; SMTP proprio; opcional template com `token_hash` apontando para `/auth/confirm`. Segredo do worker e agendador: `docs/integrations/WORKER-DEPLOYMENT.md`.
**Decisao humana pendente:** o agente pode ver comissao esperada? App: fail-closed centralizado em `canViewCommission`. Banco: colunas `expected_commission_amount` legiveis por qualquer membro (RLS por linha); fechar exige nova migration depois da decisao.
**Testes locais:** unit 171/171, tsc 0, eslint 0 warnings, build ok.
**Retomada exata:** aplicar a migration, rodar os dois harnesses em modo LIVE, testar convite real com um e-mail do Owner em ambiente com SMTP configurado, e so entao ativar segredo+agendador do worker.


## Team access lifecycle LIVE — 19/09/2026 (ChatGPT)
Owner explicitly authorized the reviewed team-access migration. Applied successfully:
- `20260919160840 team_access_lifecycle_v1`
DO NOT REAPPLY.

Post-apply verification:
- `organization_invitations` and `organization_admin_events` exist with RLS policies;
- `authenticated` no longer has direct INSERT/DELETE on `organization_memberships`; governed column UPDATE remains behind trigger/RPC;
- invitation acceptance RPC is service_role-only; authenticated/anon denied;
- invitation creation RPC remains authenticated with internal RBAC;
- invitation/admin-event tables contain 0 rows immediately after apply;
- integration runs/artifacts/financial events/reconciliation all remain 0;
- SECURITY DEFINER inventory remains exactly 8; anon EXECUTE count 0;
- Security Advisor remains 0 WARN / 0 ERROR, with only the two intentional INFO findings for closed platform-admin tables.

Next external/pilot gates: configure Supabase Auth Site URL + redirect URL + SMTP, then execute a real Owner invitation test. Worker secret/scheduler activation and commission-visibility business decision remain separate Human Gates.


## Pilot closure wave 2 - handoff 24/09/2026 (para o ChatGPT)
**LIVE (nao reaplicar):** tudo ate 20260925 (team access, aplicada como 20260919160840).
**NOT LIVE - revisar e aplicar, nesta ordem (independentes, ambas so forward, sem DEFINER):**
1. `supabase/migrations/20260926_simulation_governance_v1.sql` - `create_simulation` (INVOKER), guard trigger `simulations_00_governed_write`, revoga INSERT/UPDATE/DELETE de authenticated e concede INSERT nas colunas derivadas e UPDATE(status,updated_at); re-declara `create_proposal_from_simulation` com UMA mudanca (o flip para `selected` roda dentro do token). Harness: `tests/security/simulation-governance-rollback.sql` (rodar o texto da migration antes; 54/55 na primeira execucao, a unica falha era expectativa do harness sobre UPDATE de 0 linhas, ja reescrita) + `tests/security/pilot-e2e-v2-rollback.sql` (39/39). Depois de aplicada, rodar ambos so com o bloco DO e remover o fallback `legacyInsert` em `src/app/app/simulacoes/actions.ts`.
2. `supabase/migrations/20260927_membership_select_policy_merge_v1.sql` - junta `select_self` e `select_team` numa policy (advisor WARN). Harness: `tests/security/membership-policy-merge-rollback.sql` (12/12).
**Depois de aplicadas:** rode o advisor de performance (o WARN de `organization_memberships` deve sumir).
**Gates externos (Owner):** `docs/runbooks/AUTH-AND-INVITE-RUNBOOK.md` (Site URL, Redirect URLs, SMTP, politica de senha, teste humano de convite); segredo e agendador do worker (`docs/integrations/WORKER-DEPLOYMENT.md`, com cadencia recomendada).
**Decisao humana pendente:** o agente pode ver comissao esperada? (centralizado em `canViewCommission`; colunas do banco ainda legiveis por membros).
**Testes locais:** unit 189/189, tsc 0, eslint 0 warnings, build ok.


## Pilot closure wave 3 - handoff 25/09/2026 (para o ChatGPT)
**LIVE (nao reaplicar):** ate 20260927; simulation governance ativa; fallback do app removido.
**NOT LIVE - revisar e aplicar:** `supabase/migrations/20260928_revoked_actor_dispatch_v1.sql` (substitui `list_dispatchable_integration_runs` mantendo a assinatura; cria `sweep_orphaned_integration_runs`, service_role, INVOKER). Harness: `tests/security/revoked-actor-dispatch-rollback.sql` (`__FIXED__` = false no schema atual prova o bug, 6/6; `true` com o texto da migration, 22/22). Depois de aplicar: rodar com `__FIXED__=true` so o bloco DO. O codigo do worker ja chama o sweep e tolera a ausencia da funcao.
**Produto:** `docs/pilot/*` (checklist, setup do Owner, guias). A organizacao Smart Promotora NAO existe; procedimento de criacao no OWNER-SETUP (POST /api/admin/organizations como administrador de plataforma; nao repetir).
**Gates externos:** Auth (Site URL, Redirect URL, SMTP, politica de senha), publicar o app, catalogo comercial da Smart (tabela publicada, checklist, etapas), decisao de comissao do operador, worker (segredo + agendador), teste humano de convite.
**Testes locais:** unit 211/211, tsc 0, eslint 0, build ok.
**Retomada exata:** aplicar 20260928; Owner cumpre o OWNER-SETUP; um humano faz o passo 7 (aceitacao) e o checklist ANTES; so entao o operador real.


## Revoked-actor dispatch LIVE — 19/09/2026 (ChatGPT)
Revisada contra o schema LIVE e aplicada com sucesso:
- `20260919194224 revoked_actor_dispatch_v1`
DO NOT REAPPLY.

Validação independente:
- harness completo com a migration em transação rollback-only: `RESULTS: ALL PASS (22 checks)`;
- harness novamente contra o schema já LIVE, somente bloco DO com `fixed=true`: `RESULTS: ALL PASS (22 checks)`;
- `sweep_orphaned_integration_runs(integer,timestamptz)` existe e é EXECUTE somente por `service_role`; authenticated/anon negados;
- inventário SECURITY DEFINER permanece 8; anon EXECUTE = 0;
- Security Advisor: 0 WARN / 0 ERROR; apenas 2 INFO intencionais das tabelas administrativas fechadas;
- Performance Advisor: sem WARN novo; apenas INFO de índices ainda não usados no banco praticamente vazio + Auth fixed connection allocation;
- zero resíduo sintético: integration_runs=0, integration_run_artifacts=0, financial_events=0, reconciliation_cases=0.

O P0 de starvation por ator revogado está fechado no LIVE. Próximo alvo é implantação do piloto Smart: organização Smart, deploy/origin, Auth/SMTP, catálogo comercial e teste humano no navegador. Worker secret+scheduler continuam desativados até gate externo.


## Deployment & tenant wave 4 - handoff 25/09/2026 (para o ChatGPT)
**LIVE (nao reaplicar):** ate `revoked_actor_dispatch_v1`.
**NOT LIVE - revisar e aplicar:** `supabase/migrations/20260929_catalog_publish_v1.sql` (INVOKER; guard trigger `guard_catalog_publication`; policies de UPDATE com transicao draft->published e supersede; RPCs `publish_product_table_version` e `publish_document_checklist_template`). Harness `tests/security/catalog-publish-rollback.sql` (texto da migration antes; 40/40). Depois de aplicada, rodar so o bloco DO. Sem ela o botao Publicar responde "recurso ainda nao disponivel".
**Pendencia P2:** revogar INSERT/UPDATE/DELETE de `authenticated` em `organizations` (RLS ja recusa).
**Owner:** ver `docs/deployment/SMART-DEPLOYMENT-RUNBOOK.md` (passos 1-10), `SUPABASE-AUTH-CONFIG.md`, `ENVIRONMENT-VARIABLES.md`, `docs/pilot/SMART-HUMAN-ACCEPTANCE-TEST.md`.
**Testes locais:** unit 229/229, tsc 0, eslint 0, build ok, preflight funcional (BLOCKED localmente por falta de SERVICE_ROLE no `.env.local`, esperado).


## Catalog publication LIVE + policy merge prepared — 19/09/2026 (ChatGPT)
Reviewed and applied successfully:
- `20260919231013 catalog_publish_v1`
DO NOT REAPPLY.

Independent validation:
- full catalog publication harness before apply: 40/40 PASS (rollback-only);
- full catalog publication harness against LIVE after apply: 40/40 PASS;
- publish RPCs exist; authenticated can execute, anon cannot;
- SECURITY DEFINER remains 8; anon DEFINER execute = 0;
- Security Advisor remains 0 WARN / 0 ERROR;
- zero synthetic residue in product_table_versions, document_checklist_templates, financial_events and reconciliation_cases.

Post-apply Performance Advisor found 2 new WARNs: multiple permissive UPDATE policies on `product_table_versions` and `document_checklist_templates`, introduced by the split draft/published policies in catalog_publish_v1.

Prepared, NOT LIVE:
- `20260930_catalog_update_policy_merge_v1.sql`
- harness `catalog-update-policy-merge-rollback.sql`

Evidence:
- policy merge harness: 4/4 PASS in rollback transaction;
- full catalog regression with the merge applied transactionally: 40/40 PASS.
The migration only merges equivalent permissive UPDATE policies; no grants, functions, triggers or data change.

HUMAN GATE: explicit authorization required before applying `20260930_catalog_update_policy_merge_v1` LIVE.


## Catalog update policy merge LIVE — 19/09/2026 (ChatGPT)
Authorized by Owner and applied successfully:
- `20260919231650 catalog_update_policy_merge_v1`
DO NOT REAPPLY.

Post-apply verification:
- rollback-only merge harness against LIVE: 4/4 PASS;
- `product_table_versions`: exactly 1 authenticated UPDATE policy;
- `document_checklist_templates`: exactly 1 authenticated UPDATE policy;
- Performance Advisor: the 2 `multiple_permissive_policies` WARNs are gone; remaining findings are INFO only (unused indexes on near-empty DB + Auth connection strategy);
- Security Advisor: 0 WARN / 0 ERROR; only the same 2 intentional INFO for closed platform-admin tables;
- SECURITY DEFINER inventory remains 8; anon DEFINER execute = 0;
- synthetic/business residue remains zero in product versions, checklists, financial events and reconciliation cases.

No known P0 technical blocker remains before Smart deployment preparation. Next gates are external/Owner actions: deploy/origin, env vars, Supabase Auth/SMTP, real reference catalog, Smart organization bootstrap, tenant catalog/checklist/stages, invitations, and human browser acceptance.


## Vercel reconnection and deployment discovery — 19/09/2026 (ChatGPT)
Vercel connector is now connected and the real account/project were discovered:
- team: `bossprt's projects` (`team_kBTHINjH2aw7k1uMZQwAh1SS`)
- project: `corban-saas` (`prj_X63Eyy85aWFU1DvPV0XtnM0F1BG5`)
- latest deployment discovered: `dpl_Bgtw1VJwWCqypgyQtF1Cyg3Cbp95`, state READY, source Git, branch `architecture/corban-os-master-v2`, commit `01011c74...`
- latest deployment target is null (preview, not production).
- no runtime logs found for the latest deployment in the last 24h.
- historical runtime error group (older deployment only): missing Supabase URL/key in middleware; last seen 18/09/2026. No evidence it affects the latest deployment.
- Preview deployment is protected by Vercel Authentication; connector could enumerate it but could not fetch app routes through protection.
- Current Vercel connector surface in this session does not expose environment-variable mutation, production promotion, or a working deploy action; deploy_to_vercel/build-log actions advertised by metadata were unavailable at runtime.

HUMAN GATE remains for Vercel project production configuration: production target/branch or promotion plus production environment variables. After that, ChatGPT can inspect deployment state/logs/runtime errors and continue acceptance checks.


## Vercel environment configuration — 19/09/2026 (Owner)
Owner confirmed the following Vercel environment variables were configured for the project:
- NEXT_PUBLIC_SUPABASE_URL
- NEXT_PUBLIC_SUPABASE_ANON_KEY
- NEXT_PUBLIC_SITE_URL
- SUPABASE_SERVICE_ROLE_KEY

Worker variables remain intentionally unset. This documentation commit also serves to trigger a fresh preview deployment so the new environment configuration is picked up.


## Vercel Production Branch — 19/09/2026 (Owner)
Owner changed Vercel Production Branch Tracking from `main` to `architecture/corban-os-master-v2`.
This commit intentionally triggers a fresh deployment so Vercel can promote/build this branch as Production.


## Independent Claude Audit — Health/Supabase production — 20/09/2026

Priority: independently verify the production health failure before any further manual configuration.

Claude executor instructions:
- Pull latest branch `architecture/corban-os-master-v2`.
- Read AGENTS.md, .ai/RULES.md, .ai/DECISIONS.md and this CURRENT-TASK first.
- Inspect `src/app/api/health/route.ts` and every Supabase env/config helper used by the deployed app.
- Verify whether `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY` are the correct variables and whether using REST root `/rest/v1/` with only `apikey` is a valid reachability probe for the current Supabase setup.
- Check for middleware/redirect interference, malformed env names, whitespace/newlines, wrong key format, fetch behavior on Vercel, and any code path that could produce a false degraded result.
- Reproduce locally only if possible without inventing secrets; never print secrets.
- Prefer a safer health probe if the current one is semantically wrong. Do not weaken auth/RLS or expose secrets.
- Run tests/typecheck/build for any change.
- Do not touch live DB, production settings, secrets, or irreversible external state.
- Commit and push only reversible code/docs changes to this branch.
- Report: root cause, evidence, exact fix, tests, and whether any human action is still required.

## Independent Claude Audit result - Health/Supabase production - 20/09/2026 (Claude)
**Root cause (reproduced, no secret printed):** `/api/health` probed `GET <SUPABASE_URL>/rest/v1/` with only the publishable key. Supabase now answers that endpoint with `401 {"message":"Secret API key required"}` (the REST root/OpenAPI is secret-key-only). Every healthy deployment therefore reported `degraded` / `databaseReason: upstream_error, databaseUpstreamStatus: 401`. Not caused by env names (the right variables), whitespace/newlines (local values clean), middleware (`/api/health` is exempt and the probe is server-side), or Vercel fetch behaviour.
**Evidence (local, same project, real publishable key, values never printed):** REST root + apikey = 401 Secret API key required; REST root without key = 401 No API key; `/auth/v1/health` + apikey = 200; PostgREST query on a table anon cannot read = 401 with Postgres code 42501 (the database itself answered); wrong key = 401 "Invalid API key" (no Postgres code).
**Fix:** probe = Auth health (200) AND a real PostgREST query on `organizations` (200, or 401/403 carrying a Postgres SQLSTATE such as 42501 = database reachable). Bad/missing key, PostgREST-only codes, 4xx/5xx gateway errors, timeouts remain `degraded` with fixed reason codes (`bad_key`, `upstream_error`, `timeout`, `network_error`, `missing_url`, `missing_key`). Response adds `auth`. No secret, no admin client, RLS untouched, still cached 5 s. Env values are now trimmed (and a trailing slash removed from the URL) in health, server/middleware clients, browser client and admin client.
**Tests:** unit 234/234 (5 new in `health.test.ts`), tsc and eslint clean, `next build` ok.
**Human action still required:** none for this bug. After the next deployment, `<APP_ORIGIN>/api/health` should return `{"status":"ok","app":"ok","database":"ok","auth":"ok"}`. If the preview is behind Vercel Deployment Protection the request is blocked before reaching the app (that is not this bug).


## Production site origin corrected — 20/09/2026
Owner confirmed Vercel NEXT_PUBLIC_SITE_URL was changed to https://corban-saas.vercel.app for all environments.
This commit intentionally triggers a fresh production deployment so auth e-mail redirects use the official origin.


## Commercial Model V3 — Owner decision 19/09/2026

**Fonte de verdade funcional:** `docs/CORBAN-COMMERCIAL-MODEL-V3.md`.

O Owner validou, após teste real como Smart Promotora, que o tenant precisa ter autonomia comercial. A modelagem anterior causava dependência indevida do Platform Admin.

### Decisões aprovadas
- Platform Admin = estrutura padrão, templates e dados realmente universais.
- Tenant Admin = bancos/instituições, provedores/masters, convênios habilitados/próprios, Produto/Tabela comercial, prazos, coeficientes, comissão recebida, grupos e repasses.
- Vocabulário operacional: `Banco → Convênio → Produto (Tabela) → Tipo de Contrato → Prazo → Coeficiente/Taxa → Comissão recebida → Grupos de Comissão`.
- “Modalidade” deve aparecer ao usuário como **Tipo de Contrato**.
- Tipo de Contrato NÃO deve depender de Produto.
- Produto operacional do Owner = **Tabela comercial**, não categoria genérica global.
- Convênio nacional não deve nascer preso a banco.
- Pré-carregar templates: 27 governos estaduais/GDF + 26 prefeituras de capitais; tenant habilita/desabilita, pode editar dados permitidos e cadastrar adicionais.
- Códigos técnicos são internos/automáticos e não devem aparecer como campo obrigatório.
- Grupos de comissão são dinâmicos e tenant-owned; uma única condição comercial deve permitir cadastrar a distribuição de todos os grupos, inclusive importação com coluna por grupo.
- Comissão recebida pela empresa é separada de regra de repasse.
- Gerente/supervisor são opcionais e configuráveis por regra/base de cálculo.
- Manual, CSV/XLSX e API futura convergem para o mesmo modelo interno.

### Estado técnico atual relevante
- UI já renomeou “Modalidades” para “Tipos de Contrato”.
- Produto, Tipo de Contrato, Convênio e Tipo de Documento já passaram a gerar código técnico automaticamente na UI atual; porém a modelagem relacional ainda é antiga.
- `products` global genérico, `modalities.product_id` e `agreements.bank_id` entram em conflito com o modelo aprovado.
- NÃO corrigir isso com renome destrutivo. Auditar dependências e preparar migração compatível.
- `ProductTable/ProductTableVersion` deve ser avaliado como possível fonte de verdade do Produto/Tabela operacional.

### Próxima execução
Claude deve:
1. ler AGENTS/RULES/DECISIONS/CLAUDE-LONG-RUN + `docs/CORBAN-COMMERCIAL-MODEL-V3.md`;
2. auditar schema/migrations/RLS/RPC/UI/testes de catálogo, comissões e proposals;
3. produzir plano de migração mínimo e seguro;
4. implementar tudo reversível na branch `architecture/corban-os-master-v2`;
5. testar unit/tsc/eslint/build + SQL rollback-only/adversarial;
6. atualizar docs e handoff;
7. parar antes de DDL LIVE e pedir Human Gate com evidências.

**Não trabalhar na main. Não aplicar DDL LIVE sem autorização explícita.**

## Commercial Model V3 - implementacao (Claude) - 26/09/2026
**Estado:** implementado na branch, testado; migration PREPARADA, NAO aplicada. Auditoria: `docs/audits/AUDIT-2026-09-26-COMMERCIAL-MODEL-V3.md`. ADR-0024.

**Feito:** migration `20261002_commercial_model_v3_foundation_v1` (aditiva, INVOKER, RLS em todas as tabelas novas); harness `tests/security/commercial-model-v3-rollback.sql` (139 checks, `RESULTS: ALL PASS`, zero residuo); politica de repasse versionada (bruta/liquida, override rastreavel) e Origem da Producao Propria/Terceiro (V3 §19.3/§20) ja dentro da MESMA migration; teto por grupo (grupos sao alternativos); `src/lib/commercial.ts` + `commercial-xlsx.ts`; `/app/comercial` (bancos, provedores, convenios nacionais/proprios, grupos, tabelas, condicao unica, importacao CSV/XLSX por grupo, publicar); simulacao por condicao; configuracao V3; 29 testes unitarios novos (263/263), tsc, eslint, build verdes.

**HUMAN GATE (unico pendente):** autorizar aplicar `20261002_commercial_model_v3_foundation_v1` LIVE (DDL em producao: 12 tabelas novas, `organization_product_routes` alterada, `publish_product_table_version` substituida). Depois de aplicar: rodar o harness (rollback-only), advisors (RLS), inventario DEFINER (deve seguir igual).

**Adiado por exigir Human Gate proprio (chave de IA / gasto):** agente de importacao por IA, PDF, metering de creditos, agente operacional (V3 §20.6, §21-§23). **Adiado por ser independente:** CEP com preenchimento automatico (V3 §19.1).

**Proxima onda (nao exige Human Gate):** RPC de importacao em transacao unica; ligar grupos ao snapshot/split/repasse; UI Platform Admin para templates; aposentar catalogo global legado com plano de migracao de dados.


## Commercial Model V3 LIVE — 20/09/2026

Owner authorized and ChatGPT applied `20261002_commercial_model_v3_foundation_v1.sql` LIVE. Supabase registered it as `20260920133017 commercial_model_v3_foundation_v1`. **DO NOT REAPPLY.**

Verification:
- rollback-only LIVE harness: 139/139 PASS (expected final RAISE used as rollback sentinel);
- RLS enabled on all 12 new V3 tables;
- 4 contract types + 53 national public-agreement templates seeded;
- zero tenant/business V3 residue immediately after apply;
- SECURITY DEFINER app inventory still 8 total (6 private + 2 public), none introduced by V3;
- Security Advisor: no WARN/ERROR, only 2 known intentional INFO on platform-admin tables;
- Performance Advisor: INFO only, including 11 unindexed-FK candidates on V3 tables. No WARN/ERROR.

Next product/engineering targets from `docs/CORBAN-COMMERCIAL-MODEL-V3.md`:
1. real Smart tenant configuration through `/app/comercial`;
2. CEP autofill;
3. adaptive AI import agent (Gemini preferred initial provider, provider-agnostic);
4. AI metering/credits and pass-through cost;
5. operational monitoring agent / Action Center;
6. proposal snapshot + payout execution linkage;
7. atomic bulk import for conditions.

Keep all future decisions persisted in repo docs before chat context is lost.


## Próxima wave preparada — UX, importação atômica e agentes

Fonte operacional detalhada: `docs/NEXT-WAVE-PLAN-V3.md`.

Prioridade de execução:
1. validar e polir `/app/comercial` como tenant real;
2. CEP automático no cadastro/edição de cliente;
3. importação comercial atômica em lote;
4. fundação provider-agnostic do Agente de Importação IA, com Gemini como default inicial e fake provider para testes;
5. metering/créditos de IA;
6. Action Center / Agente Operacional deterministic-first;
7. integração de payout/snapshot com o financeiro existente.

Regras:
- sem main;
- sem secret Gemini real;
- sem gasto;
- sem DDL LIVE;
- sem mudança financeira irreversível;
- tudo reversível pode ser preparado/testado/commitado/pushado na branch;
- parar em Human Gate real com evidências.

## Proxima wave V3 - execucao (Claude) - 20/09/2026
**Estado:** Waves A-E implementadas/preparadas na branch; F desenhada. V3 LIVE nao foi tocado. Auditoria completa: `docs/audits/AUDIT-2026-09-20-NEXT-WAVE-V3.md`. ADR-0025.

**Feito (commits na branch):** `/app/comercial` guiado; CEP automatico (rota `/api/cep`, sem DDL, usa `customer_addresses`); importacao atomica (migration 20261004 + harness); fundacao IA provider-agnostic + metering (migration 20261005 + harness 62/62, `src/lib/ai-import`); Action Center (migration 20261006 + harness 55/55, `/app/atencao`, `src/lib/attention-rules.ts`); design de payout/snapshot.

**HUMAN GATES (nenhum foi cruzado):**
1. Aplicar LIVE, nesta ordem: `20261004_commercial_bulk_import_v1`, `20261005_ai_import_metering_v1`, `20261006_action_center_v1` (todas aditivas; harnesses rollback-only verdes; app ja funciona sem elas).
2. Cadastrar a chave Gemini e ligar `geminiMapper` num modulo servidor.
3. Autorizar o primeiro gasto/chamada paga e definir tarifa de creditos + tetos (lado plataforma).
4. Qualquer DDL financeiro/payout (onda F: vinculo usuario-grupo, snapshot V3 no `proposal_commercial_snapshots`, eventos de ledger). Decisoes do Owner pendentes: base da comissao (valor solicitado ou liberado), divisao em duas pernas, atribuicao usuario->grupo, empilhamento de gerente/supervisor.

**Nao feito de proposito:** UI de atribuicao de alerta (RPC pronta), sync agendado do Action Center, UI de revisao do mapeamento de IA (a biblioteca ja devolve o `ValidatedMapping`), indice unico do endereco primario.


## Independent ChatGPT verification — 20/09/2026

After Claude's report, ChatGPT independently reran all three rollback-only migration harnesses against the LIVE schema without persisting DDL or test data.

Results:
- `20261004_commercial_bulk_import_v1`: initially reproduced 1 failing harness assertion. Root cause was a **same-statement snapshot visibility artifact in the test**, not a migration defect: the assertion called the mutating RPC and selected its newly written row inside the same SQL statement. The production behavior was debugged and confirmed correct (`ok`, 1 row created, tenant organization correct). The harness was fixed by splitting the call and read into separate statements, commit `b2d5253a9439326b2f1ed4e31390b1519ae5977a`. Re-run: **ALL PASS (22 checks)**.
- `20261005_ai_import_metering_v1`: independent rollback-only re-run: **ALL PASS (62 checks)**.
- `20261006_action_center_v1`: independent rollback-only re-run: **ALL PASS (54 checks)**.

The final exception in each harness is the intentional rollback sentinel. No migration was applied LIVE and no synthetic test data persisted.

Human Gate remains unchanged: explicit Owner authorization is still required before applying 20261004, 20261005 and 20261006 LIVE.


## Next Wave V3 LIVE — 20/09/2026

Owner authorized and ChatGPT applied all three prepared migrations LIVE, in order:

- `20260920173825 commercial_bulk_import_v1`
- `20260920173830 ai_import_metering_v1`
- `20260920173835 action_center_v1`

**DO NOT REAPPLY.**

Verified on LIVE:
- bulk commercial import: 22/22 PASS rollback-only;
- AI import/metering: 62/62 PASS rollback-only;
- Action Center: 54/54 PASS rollback-only;
- 7 new persistent AI/attention tables checked with RLS=true;
- application SECURITY DEFINER inventory unchanged: 8 total (6 private + 2 public);
- Security Advisor: no WARN/ERROR, only 2 known platform-admin INFO;
- no synthetic rows persisted in mappings, AI limits/jobs/ledger/events, attention items/events;
- Performance Advisor has INFO only, currently 19 unindexed-FK candidates overall.

Correction for handoff: Action Center verified harness count is 54, not 55.

The next external gates are now Gemini secret + first paid call + pricing/limits. Wave F financial/payout work still requires Owner decisions and a separate DDL gate.


## Regra permanente de continuidade entre chats

Decisão do Owner: toda decisão relevante de produto, arquitetura, segurança, operação, Human Gate, migration LIVE e próximo passo deve ser registrada nos arquivos do projeto antes de depender do histórico do chat.

Objetivo: qualquer novo chat/IA deve conseguir retomar o Corban OS lendo o repositório, sem exigir que o Owner reconte o contexto.

Prática obrigatória:
- requisitos de produto -> documentação funcional/ADR correspondente;
- estado executável/LIVE -> `CORBAN-CURRENT-STATE.md`;
- próxima execução -> `.ai/CURRENT-TASK.md`;
- mudanças arquiteturais/invariantes -> ADR;
- migrations LIVE devem registrar versão real do Supabase e "DO NOT REAPPLY";
- nunca considerar uma decisão importante "salva" apenas porque apareceu no chat.


## Regra de economia de Claude — 20/09/2026

Owner pediu para preservar o limite semanal do Claude Code (restante informado: 29%, renovação sábado 09h).

Regra operacional a partir de agora:
- ChatGPT deve executar diretamente tudo que conseguir com as ferramentas conectadas (GitHub, Supabase, Vercel etc.).
- Só enviar tarefa ao Claude quando houver uma capacidade realmente necessária que o ChatGPT não possua, especialmente execução local complexa, ferramenta/plugin local ou diagnóstico que dependa do ambiente local.
- Não usar Claude como executor padrão nem como ponte entre IAs.
- Antes de pedir Claude, registrar exatamente por que a tarefa não pode ser concluída diretamente pelo ChatGPT.

## UX Comercial — execução direta pelo ChatGPT
Sem uso de Claude, foram preparados/implementados na branch:
- tela principal Comercial deixa de listar instituições, origens, convênios e grupos indefinidamente; mostra resumo + botão Gerenciar;
- páginas dedicadas: `/app/comercial/instituicoes`, `/app/comercial/origens`, `/app/comercial/convenios`, `/app/comercial/grupos`;
- gerenciadores permitem editar nome e inativar/reativar;
- Grupo de Comissão não pede mais “tipo” técnico ao usuário; o tipo fica oculto/technical-only;
- base do grupo virou uma escolha explicada por exemplos: % da comissão recebida ou % direto da operação;
- “Política de repasse” foi apresentada como **Regra padrão de comissão (opcional)**;
- importação CSV/XLSX das condições ganhou destaque como ação principal; modo manual ficou secundário;
- ações de cadastro/edição permanecem na página gerenciadora após salvar;
- nenhuma DDL nova e nenhum uso do Claude.


## Commercial UX consolidation — tables manager
- `/app/comercial` is now a compact dashboard instead of a long CRUD/list page.
- Product/Tables/Conditions moved to dedicated `/app/comercial/tabelas`.
- The table manager shows conditions in a compact grid and makes **Importar planilha** the primary path; manual condition entry is secondary/collapsible.
- CSV/XLSX bulk import remains atomic and uses the LIVE `import_commercial_conditions` RPC.
- No new DDL and no Claude usage.


## Empresa de origem — classificação editável
Decisão do Owner: a classificação de uma empresa de origem de terceiros não é definitiva no cadastro.

Exemplo:
- cadastrar inicialmente como Correspondente;
- depois corrigir para Promotora.

Regra de UX:
- o gerenciador de empresas de origem deve permitir editar **nome + classificação**;
- classificações atuais: Banco direto, Master, Promotora, Correspondente, Parceiro, Outro;
- editar a classificação não muda automaticamente a direção da relação comercial nem a origem da produção das tabelas;
- alterações históricas sensíveis devem continuar auditáveis quando houver vínculo financeiro/contratual.


## Grupo de vendedor como perfil comercial herdável
Correção conceitual do Owner a partir da operação real e do material 2Tech:

- **Grupo de vendedor** não é uma classificação de qualidade como Bronze/Prata/Ouro por padrão.
- No Corban OS, ele deve representar o **perfil comercial do vendedor/canal**, por exemplo:
  - Corretor;
  - Parceiro;
  - Afiliado;
  - Indicador;
  - outros grupos criados pelo tenant.
- No cadastro do vendedor deve existir um campo explícito para selecionar o grupo comercial ao qual ele pertence.
- Ao selecionar o grupo, o vendedor **herda automaticamente a regra de comissão configurada para aquele grupo**.
- A comissão padrão vem do grupo; exceções específicas podem existir, mas devem ser explícitas e auditáveis.
- O sistema não deve exigir que o usuário escolha novamente a mesma classificação em vários lugares.

Modelo funcional:
`Vendedor -> Grupo de Vendedor -> Regra de Comissão do Grupo -> Comissão efetiva conforme a tabela/condição`

Exemplo:
- Grupo: Corretor
- Regra do grupo: 65% da comissão recebida
- Vendedor João pertence ao grupo Corretor
- João herda automaticamente os 65%, salvo override explícito permitido pela política.

Distinção:
- Grupo de vendedor = perfil/canal comercial do vendedor;
- Regra de comissão = como esse grupo é remunerado;
- classificação adicional de performance (Bronze/Prata/Ouro etc.) pode existir futuramente como outra dimensão, mas não deve ser confundida com o grupo comercial principal.


## Vendedor — grupo comercial, grupo de comissão e categoria PF/PJ/SUB
Correção conceitual do Owner a partir das telas reais da 2Tech.

### 1. Grupo de Vendedores
É um cadastro livre do tenant. O tenant pode criar quantos grupos quiser; o exemplo da 2Tech mostra apenas "BÁSICO", mas isso não limita o conceito.

Exemplos possíveis no Corban OS:
- Corretor;
- Parceiro;
- Afiliado;
- Indicador;
- Time interno;
- qualquer outro grupo criado pela empresa.

No cadastro do vendedor existe um campo explícito **Grupo de Vendedor** que aponta para esse cadastro.

### 2. Grupo de Comissão
É outro vínculo, separado do Grupo de Vendedor.

No cadastro do vendedor também deve existir **Grupo de Comissão**.
Esse vínculo determina qual regra de comissão o vendedor herda quando a produção/condição correspondente é calculada.

Portanto:
`Vendedor -> Grupo de Vendedor`
e
`Vendedor -> Grupo de Comissão`
são relações distintas.

Não colapsar uma na outra.

### 3. Categoria PF / PJ / SUB
O cadastro do vendedor possui uma categoria operacional/comercial:
- PF;
- PJ;
- SUB;
- outros tipos futuros se necessário.

A categoria **SUB** tem impacto financeiro e não é mero rótulo.

Regra de negócio descrita pelo Owner:
- SUB 100%: quando a produção vem do banco/master, a comissão esperada para a empresa pode vir zerada, pois 100% do resultado pertence ao sub;
- SUB 90%: a produção deve registrar que a empresa espera reter 10% do total econômico daquela produção;
- de forma geral, o percentual do SUB determina a parcela do resultado destinada ao sub e, por diferença, a parcela esperada para a empresa.

Exemplo conceitual:
`base econômica 100% -> SUB 90% -> empresa espera 10%`.

Essa regra deve ser modelada separadamente da comissão de vendedor e da comissão recebida do banco, para não confundir:
- receita recebida da instituição;
- participação do SUB;
- comissão do vendedor/grupo;
- receita líquida/esperada da empresa.

### 4. Outras regras do cadastro
As telas da 2Tech mostram diversas flags e parâmetros no cadastro do vendedor, como:
- bloqueio de comissão no fechamento;
- comissão diferida;
- comissão bônus;
- permissão para cadastrar contrato;
- visualização de comissão de repasse;
- liberação sem físico;
- chamados;
- contrato com físico ausente;
- termo assinado;
- relatório de refinanciamento;
- custo de portabilidade;
- quantidade de dias para pendências/bloqueios/estornos;
- desconto de IR;
- valor mínimo para fechamento;
- desconto TED;
- dados Assertiva;
- observação.

Decisão: esses campos **não devem ser copiados automaticamente** para o Corban OS. Eles servem como evidência de que o vendedor pode ter políticas, permissões, SLAs e parâmetros financeiros/operacionais próprios. Cada regra deve ser avaliada antes de entrar no produto, agrupando por domínio em vez de criar uma tela monolítica.

### Direção de produto
O cadastro do vendedor deve ser modular, provavelmente por abas/seções:
- Dados básicos;
- Dados bancários;
- Vínculos comerciais;
- Comissão;
- Permissões;
- Regras operacionais;
- Contatos/documentos.

Evitar uma tela única com dezenas de toggles sem contexto.


## Fatores diários e fatores fixos por instituição
Requisito do Owner a partir da operação real e da tela 2Tech "Importar Fator Diário".

### Objetivo
O Corban OS precisa suportar bancos/instituições que trabalham com **fatores diários** e também instituições/produtos que usam **fatores fixos** até nova alteração.

Isso é necessário tanto para o módulo comercial quanto para o CRM, porque simulação, qualificação e oferta ao cliente dependem do fator vigente correto.

### Modelo funcional
Cada instituição/produto/convênio deve poder definir seu regime de fator:

1. **Fator diário**
   - usado por instituições como Daycoval;
   - pode variar por data/período, convênio, produto/tabela e tipo de contrato;
   - deve permitir importação em lote;
   - formatos prioritários: PDF e Excel/XLSX; CSV também pode ser aceito;
   - o sistema deve interpretar o arquivo, mostrar prévia, detectar alterações e só então publicar/ativar a nova versão;
   - histórico nunca deve ser apagado: nova carga gera versão/vigência nova;
   - deve ser possível consultar qual fator estava vigente em uma data passada.

2. **Fator fixo**
   - cadastro manual;
   - permanece vigente até uma alteração futura;
   - alteração cria nova vigência/versão em vez de sobrescrever o histórico;
   - pode ser definido por instituição + convênio + produto/tabela + tipo de contrato + prazo, conforme aplicável.

### Importação de fator diário
Fluxo desejado:
`Instituição -> Convênio -> Produto/Tabela (opcional conforme banco) -> Tipo de Contrato -> Período/data -> Arquivo -> Prévia -> Validar -> Publicar`

A tela deve permitir:
- selecionar instituição;
- selecionar convênio;
- opcionalmente limitar a produto/tabela;
- selecionar um ou mais tipos de contrato;
- informar data/período de vigência;
- enviar PDF/XLSX/CSV;
- visualizar fatores detectados;
- comparar com a versão atual;
- sinalizar linhas novas, alteradas, removidas/ausentes e conflitos;
- confirmar antes de tornar os fatores vigentes.

### PDF/Excel
A extração pode usar o mesmo princípio do importador comercial adaptativo:
- parser determinístico para estrutura/números;
- IA somente para mapear layout/semântica quando necessário;
- nenhum fator financeiro pode ser inventado;
- baixa confiança exige revisão humana;
- preservar arquivo original, fingerprint, mapeamento e linhagem.

### Integração com CRM
O CRM deve consultar automaticamente o fator vigente aplicável ao lead/cliente/proposta no momento da simulação.
A interface não deve exigir que o operador procure manualmente a planilha do banco quando houver fator válido no sistema.

### Relação com Tabelas/Condições
Fator é um domínio próprio, mas se relaciona com:
- Instituição;
- Convênio;
- Produto/Tabela;
- Tipo de Contrato;
- Prazo;
- Vigência.

Não confundir fator diário com:
- comissão recebida;
- regra de comissão;
- taxa nominal;
- coeficiente, embora possam coexistir na mesma condição comercial.

### UX
Criar no futuro uma área dedicada, provavelmente em:
`Cadastros/Comercial -> Fatores`
ou
`Operacional -> Importações -> Fatores`

Com duas ações claras:
- **Importar fatores diários**
- **Cadastrar fator fixo**

### Segurança e histórico
- nunca sobrescrever silenciosamente histórico;
- publicação deve ser versionada e auditável;
- importação deve ter prévia;
- alterações em massa devem ser atômicas;
- arquivo de origem deve permanecer vinculado à versão publicada.


## Tipo de Contrato como cadastro gerenciado em Produtos
Clarificação do Owner a partir da tela real da 2Tech.

Na arquitetura funcional de referência, **Tipo de Contrato** fica dentro do domínio de **Produtos** e possui gerenciamento próprio.

Exemplos mostrados:
- Antecipação de benefício;
- Ativação;
- Cartão C/ Saque;
- Cartão S/ Saque;
- Compra de Dívida;
- Conta Simples;
- Contrato Novo;
- Novo - Aumento Salarial;
- Portabilidade;
- Refin + Margem;
- e outros.

O cadastro não é apenas um nome. O tipo de contrato pode carregar flags funcionais como:
- habilitar na esteira de solicitação/digitação;
- habilitar para cadastro/busca de comissão;
- status ativo/inativo.

### Decisão para Corban OS
- **Tipo de Contrato** deve continuar sendo um catálogo reutilizável e independente de uma tabela específica.
- Porém, não deve ser tratado como lista fixa e invisível para sempre.
- Deve existir uma área de gerenciamento dentro de **Cadastros/Produtos**, onde perfis autorizados possam visualizar, habilitar/inativar e, conforme governança definida, criar/editar tipos.
- O tipo de contrato pode possuir capacidades/flags operacionais que controlam onde ele aparece no sistema.
- Não duplicar Tipo de Contrato em cada Produto/Tabela.
- Produto/Tabela referencia um Tipo de Contrato já cadastrado ao definir suas condições.

### UX sugerida
`Cadastros -> Produtos -> Tipos de Contrato`

Tela com:
- pesquisa;
- paginação;
- nome;
- uso na esteira;
- uso em comissão;
- status;
- visualizar/editar.

Essa decisão substitui a visão anterior de que bastaria manter somente quatro tipos comuns fixos e sem gerenciamento visível.


## Sincronização entre correspondentes / upstream-downstream
Requisito do Owner inspirado no funcionamento interno da 2Tech entre empresas que usam a mesma plataforma.

### Cenário real
Exemplo:
- Smart Promotora usa 2Tech;
- Hope usa 2Tech;
- Efetiva Mais usa 2Tech.

Como todas operam dentro da mesma plataforma, a 2Tech consegue associar cada empresa por identificador/chave interna e sincronizar dados entre a empresa que origina/repassa a produção e a empresa que recebe.

Exemplo de relação:
`Efetiva Mais -> repassa produção para Smart Promotora`

Quando a Efetiva atualiza a esteira/contrato, a Smart recebe a atualização correspondente sem trabalho manual.

### Escopo prioritário: esteira
A sincronização de esteira é considerada pelo Owner o caso mais simples e prioritário.

Modelo desejado:
- cada organização mantém sua própria visão/tenant;
- uma relação comercial upstream/downstream é cadastrada explicitamente;
- contratos/propostas compartilhados recebem um identificador de correlação entre as duas organizações;
- alterações de status relevantes no upstream propagam eventos para o downstream;
- o downstream vê a atualização em sua própria esteira;
- preservar origem, timestamps, evidência e histórico de cada atualização;
- não permitir que uma organização veja dados de outra fora das relações explicitamente autorizadas.

Possível fluxo:
`Upstream contract event -> correlation/external id -> integration event -> downstream proposal mirror/update -> audit trail`

### Tabelas de comissão vindas do upstream
Quando a empresa upstream repassa uma tabela comercial, o downstream deve receber apenas a **condição econômica que o upstream paga/repassa**.

Exemplo:
Efetiva Mais disponibiliza para Smart:
- contrato/tabela elegível;
- prazo/tipo;
- comissão que Efetiva paga à Smart;
- vigência e demais condições recebidas.

Isso **não deve sobrescrever nem transportar automaticamente**:
- grupos de comissão internos da Smart;
- regras de vendedor da Smart;
- percentuais pagos pela Smart a corretores/parceiros;
- política de repasse interna da Smart.

Portanto existem duas camadas:
1. **Condição upstream recebida** = quanto o fornecedor/master/correspondente paga para a Smart.
2. **Distribuição interna Smart** = quanto a Smart paga para seus grupos/vendedores, calculado localmente.

### Arquitetura conceitual
Separar:
- `ExternalOrganizationLink` / vínculo entre organizações;
- `ExternalContractReference` / correlação de proposta/contrato;
- `UpstreamCommercialOffer` / condição/tabela recebida;
- `LocalPayoutPolicy` / regras internas do tenant.

A condição upstream pode alimentar o cálculo da receita esperada da Smart, mas nunca deve ser confundida com a política interna de comissão.

### Quando as empresas não usam a mesma plataforma
O mesmo conceito deve funcionar por integração externa:
- API;
- webhook;
- importação;
- arquivo;
- conector específico.

A sincronização interna tenant-to-tenant é apenas o caso mais eficiente, não uma dependência estrutural.

### Regra de segurança
- vínculo sempre explícito e tenant-scoped;
- IDs externos não autorizam acesso por si só;
- mínimo compartilhamento necessário;
- eventos idempotentes;
- sem update destrutivo silencioso;
- divergências devem gerar caso de reconciliação/atenção.

### Prioridade
1. sincronização de esteira/status de contratos;
2. sincronização de condições/tabelas upstream;
3. apenas depois estudar automação mais profunda de comissionamento entre empresas.


## Importação de Produto/Tabela — componentes de comissão e repasses nomeados
Requisito refinado pelo Owner após análise da tela 2Tech e do arquivo real RelatorioProdutos.xls.

### Estrutura observada no arquivo real
O modelo possui, além dos dados do produto/tabela:
- Banco;
- Convênio;
- Tabela/Nome do Produto;
- Código no Banco;
- Vigência;
- Prazo inicial/final;
- Tipo de Contrato;
- Tipo de Formalização;
- Fator;
- Taxa a.m.;
- faixas de idade/valor/taxa.

A remuneração da **empresa** aparece decomposta em vários componentes:
- À Vista (Empresa);
- Bônus (Empresa);
- Diferido (Empresa);
- Bônus 2 % (Empresa);
- Bônus 3 % (Empresa);
- Plástico (Empresa);
- Seguro fixo (Empresa).

Depois existem até **5 conjuntos de repasse**, cada um repetindo os mesmos componentes:
- À Vista (Repasse N);
- Bônus (Repasse N);
- Diferido (Repasse N);
- Bônus 2 % (Repasse N);
- Bônus 3 % (Repasse N);
- Plástico (Repasse N);
- Seguro fixo (Repasse N).

O arquivo suporta valores percentuais e valores monetários, evidenciado por células com formato/símbolo de R$ em componentes como plástico/seguro.

### Problema de UX identificado
Rótulos genéricos como **Repasse 1, Repasse 2, Repasse 3...** são perigosos para o tenant.
Se a organização já possui os grupos de comissão configurados, uma coluna ordinal pode causar erro humano, por exemplo:
- comissão destinada a Corretor ser importada como Parceiro;
- Parceiro ser confundido com Indicador.

### Decisão para Corban OS
A exportação/modelo de importação deve ser **gerada dinamicamente a partir da configuração do tenant**.

Exemplo: se os grupos ativos forem:
- Corretor;
- Parceiro;
- Indicador;

o modelo deve gerar colunas semanticamente nomeadas, por exemplo:
- À Vista (Corretor);
- Bônus (Corretor);
- Diferido (Corretor);
- Plástico (Corretor);
- Seguro fixo (Corretor);
- À Vista (Parceiro);
- Bônus (Parceiro);
- ...;
- À Vista (Indicador);
- ...

Não usar "Repasse 1/2/3" como nomenclatura principal quando o sistema já conhece o grupo correspondente.

### Modelo financeiro
Separar explicitamente:
1. **Componentes recebidos pela empresa**
   - à vista;
   - diferido;
   - bônus 1/2/3;
   - plástico;
   - seguro fixo;
   - futuros componentes configuráveis.

2. **Componentes de repasse por grupo**
   - cada grupo pode receber valores diferentes por componente;
   - o repasse representa quanto a empresa paga àquele grupo/canal;
   - grupo de vendedor e grupo de comissão continuam vínculos distintos no cadastro do vendedor.

### Tipo do componente
Cada componente deve suportar sua unidade:
- percentual (%);
- valor fixo (R$).

Não inferir somente pelo nome.
No importador, a unidade deve ser validada explicitamente ou inferida apenas quando o arquivo traz evidência inequívoca (ex.: símbolo R$), sempre com prévia.

### Importador adaptativo
O Corban OS não deve depender de posição fixa de coluna.
Fluxo:
`arquivo -> leitura estrutural -> identificação semântica -> mapeamento para componentes/grupos -> prévia -> validação -> importação atômica`

O mapeamento deve:
- reconhecer nomes dos grupos do tenant;
- preservar colunas desconhecidas;
- detectar troca/ambiguidade entre grupos;
- impedir publicação se houver risco de mapear comissão para o grupo errado;
- permitir modelo Excel gerado pelo próprio Corban OS já com os nomes reais dos grupos.

### Regra importante
A tabela recebida de um upstream pode trazer **quanto o upstream paga para a empresa**, mas as colunas de repasse interno são responsabilidade do tenant.
Nunca transportar automaticamente regras internas de comissão de outra organização para o tenant downstream.


## Meta principal — importação inteligente com cálculo automático de repasses

Decisão central do Owner para o Corban OS:

O sistema deve eliminar o trabalho manual de passar horas atualizando tabelas e comissões.

### Cenário alvo
O usuário recebe uma planilha de um banco/master/origem, por exemplo HOPE, contendo:
- banco;
- convênio;
- produto/tabela;
- tipo de contrato;
- prazos;
- base de cálculo;
- comissão à vista;
- bônus;
- diferido;
- vigência;
- taxa;
- tipo de fator/fator;
- e outros componentes conforme o produto.

O usuário importa o arquivo e informa as regras locais da empresa, por exemplo:
- imposto: 6%;
- Corretores: 65%;
- Parceiro: 80%;
- Balcão: 50%.

A partir daí o Corban OS deve:
1. interpretar o arquivo;
2. cadastrar/atualizar automaticamente tabelas, prazos, vigências, taxas, fatores e componentes recebidos;
3. identificar quais componentes existem de fato no arquivo;
4. aplicar as regras locais já cadastradas para os grupos;
5. perguntar ao usuário apenas o que realmente for necessário quando surgir um componente novo ou opcional.

### Perguntas condicionais
Se o arquivo tiver **Diferido > 0**, perguntar algo como:
- "Deseja repassar comissão diferida?"
- se sim, para quais grupos e em qual percentual/regra?

Se houver **Plástico**, perguntar:
- se esse componente entra no repasse;
- para quais grupos;
- se o repasse é em % ou R$, conforme o componente.

Mesma lógica para:
- Bônus;
- Bônus 2;
- Bônus 3;
- Seguro fixo;
- outros componentes futuros.

Se o componente não existir no arquivo, não perguntar sobre ele.

### Regras por convênio
As políticas não são necessariamente universais.
O sistema deve aceitar regras em camadas:
1. padrão da organização;
2. override por banco/instituição;
3. override por convênio;
4. override por produto/tabela;
5. exceção explícita por condição, se necessário.

A regra mais específica prevalece, sempre com rastreabilidade.

Exemplo:
- padrão Smart: imposto 6%, Corretor 65%, Parceiro 80%, Balcão 50%;
- Governo do Acre pode ter regra diferente;
- outro convênio pode não repassar Diferido;
- produto cartão pode ter regra específica para Plástico/Seguro.

### Princípio de UX
O usuário não deve preencher centenas de células manualmente.

Fluxo desejado:
`Upload -> leitura automática -> reconhecimento de componentes -> aplicação das regras conhecidas -> perguntas somente sobre ambiguidades/novos componentes -> prévia completa -> confirmar -> importação atômica`

### Exemplo com arquivo HOPE analisado em 20/09/2026
O arquivo `RelatorioMelhorComissao.xls` possui:
- Banco: HOPE;
- Convênio: Gov. AC;
- Produto;
- Tipo de Contrato;
- Prazo Inicial/Final;
- Base Cálculo À Vista/Bônus/Diferido;
- À Vista;
- Bônus;
- Diferido;
- Ativação Imediata;
- vigência;
- TAXA a.m.;
- Tipo Fator;
- Fator.

No arquivo analisado, os valores de **Bônus** e **Diferido** estão zerados em todas as linhas, portanto o sistema não deveria perguntar sobre repasse desses componentes nessa importação.

O arquivo traz `Tipo Fator = DIÁRIO`, o que também deve alimentar a configuração de fator aplicável sem exigir recadastro manual.

### Motor de cálculo
Separar:
- componente recebido do upstream;
- base bruta/líquida;
- imposto/desconto;
- regra de repasse do grupo;
- componente repassado;
- receita esperada da empresa.

Exemplo simplificado:
`comissão recebida -> base após imposto -> regra do grupo -> repasse -> retenção/receita esperada`

Todos os cálculos financeiros devem ser determinísticos, versionados e auditáveis. IA pode mapear a planilha, mas não deve inventar percentuais nem executar cálculo financeiro fora das regras determinísticas.

### Objetivo final
O Corban OS deve transformar atualização de tabela/comissão de uma tarefa manual de horas em um fluxo de poucos minutos, com revisão humana apenas onde houver novidade, ambiguidade ou regra ainda não cadastrada.


## Estrutura macro do ecossistema Corban
Correção do Owner:

A estrutura conceitual final deve ser entendida como:

```text
CORBAN
├── SmartMatch
└── DeskcommCRM
```

### CORBAN
É a camada/ecossistema principal, o sistema operacional do correspondente bancário.

### SmartMatch
É um módulo/produto dentro do ecossistema Corban, voltado para aquisição, atendimento, qualificação, recuperação e medição de receita/leads.

### DeskcommCRM
Também faz parte da estrutura maior do Corban como frente/módulo de CRM e comunicação/operação comercial, ainda que possa continuar existindo tecnicamente como projeto/repositório separado durante o desenvolvimento.

### Regra arquitetural
- Corban é o guarda-chuva principal.
- SmartMatch e DeskcommCRM não devem ser tratados como projetos totalmente desconectados do ponto de vista de produto.
- Integrações entre eles devem ser feitas por contratos claros (APIs/eventos/identidades), sem acoplamento inseguro de banco ou secrets.
- Cada componente pode manter infraestrutura/repositório independente enquanto a arquitetura de produto converge sob Corban.


## Execução protocolada — 20/09/2026
Owner reafirmou:
- tripla revisão obrigatória antes de execução relevante;
- manter handoff atualizado para qualquer novo chat/IA;
- ChatGPT executa diretamente tudo que puder;
- Claude somente quando necessário, sempre com fila longa e instrução explícita de economia de tokens/ferramentas locais.

Primeira onda escolhida após tripla revisão: reorganização de navegação/UX sem DDL e sem alteração de dados.


## Auditoria pré-Wave B — schema LIVE
Leitura somente, sem DDL:
- já existem `commercial_entities`, `commercial_relationships`, `commercial_channels`, `network_split_rule_versions`, `channel_commission_rule_versions` e `commission_rule_components`;
- `commission_rule_components` já suporta percentual, valor fixo e fator de antecipação;
- `network_split_rule_versions` já suporta splits como 100/0 e 90/10 por relação/banco/tabela/componente;
- `commission_groups` e V3 comercial já existem;
- não foi encontrada uma entidade explícita de vendedor/perfil comercial vinculando vendedor -> grupo de vendedor -> grupo de comissão;
- não foi encontrada estrutura dedicada de fatores diários/fixos versionados;
- portanto a próxima onda deve **reutilizar** rede/split/componentes existentes e adicionar apenas as lacunas, evitando duplicação.

Próximo passo executável sem Claude: desenhar e preparar migration aditiva para cadastro de vendedor/perfil comercial + vínculo de grupos + categoria PF/PJ/SUB e fator versionado. Não aplicar LIVE sem Human Gate explícito.


## Human Gate — Seller/Sub + Fatores LIVE
Preparado e validado rollback-only:
- `20261007_seller_commercial_profile_v1.sql`
- `20261008_commercial_factors_v1.sql`

Validação:
- ambos executaram em transação com seus contratos SQL e ROLLBACK sem erro;
- nenhum objeto ficou persistido no LIVE;
- Vercel build dos commits ficou READY;
- não foi usado Claude.

Onda 20261007:
- Grupo de Vendedor separado de Grupo de Comissão;
- vendedor PF/PJ/SUB;
- SUB com regra econômica versionada e publicada por RPC;
- leitura de CPF/CNPJ fail-closed para supervisor+.

Onda 20261008:
- fatores fixos e diários;
- lotes versionados por data/revisão;
- faixas de prazo;
- vínculo opcional ao import_batch para linhagem de PDF/XLSX/CSV;
- publicação governada;
- resolver determinístico para CRM/simulação.

Próxima ação exige Human Gate explícito: aplicar as duas migrations LIVE. Depois do apply, executar contratos, advisors, criar UI de Vendedores/Grupos e Fatores e continuar para importação inteligente.


## Pós-LIVE Seller/SUB + Fatores
LIVE confirmado:
- `20260920235725 seller_commercial_profile_v1`
- `20260920235731 commercial_factors_v1`

Contratos pós-apply passaram. Security advisor sem WARN/ERROR novo.

Implementação de aplicação já iniciada sem Claude:
- Vendedores: Grupo de Vendedor separado de Grupo de Comissão, PF/PJ/SUB, edição, ativação e publicação de regra SUB;
- Fatores: perfil diário/fixo, cadastro manual, CSV/XLSX determinístico, publicação versionada;
- Cadastros hub atualizado.

Próxima fila:
1. confirmar build Vercel do commit de UI;
2. preparar extensão de componentes de comissão para à vista/diferido/bônus/plástico/seguro e importador guiado;
3. preparar gerenciamento de Tipo de Contrato no domínio Produtos sem quebrar os tipos globais existentes;
4. gerar modelo de importação com nomes reais dos grupos de comissão;
5. só então solicitar novo Human Gate para o DDL adicional.


## Human Gate — Componentes de comissão + Tipos de Contrato + índices
Preparado e validado rollback-only:
- `20261009_component_commissions_v1.sql`
- `20261010_tenant_contract_types_v1.sql`
- `20261011_post_seller_factors_fk_indexes_v1.sql`

Tripla revisão concluída:
1. completude: cobre componentes À Vista/Diferido/Bônus 1/2/3/Plástico/Seguro, % ou R$, regra por Grupo de Comissão, desconto/imposto e escopo organização/instituição/convênio/tabela;
2. adversarial: camada aditiva, sem reescrever motor simples; política financeira fail-closed supervisor+; escopo de tabela validado contra rota; tipos globais preservados;
3. execução: três migrations + contratos SQL executados dentro de transação com ROLLBACK e passaram sem persistência.

`20261010` mantém os tipos globais e permite tipos próprios do tenant, além de configuração habilitado/esteira/comissão.

`20261011` apenas adiciona índices para FKs de Seller/SUB/Fatores apontadas pelo advisor.

Próxima ação exige autorização explícita para DDL LIVE. Depois do apply:
- rodar contratos e advisors;
- construir UI Produtos -> Tipos de Contrato;
- construir política de componentes e importador inteligente;
- gerar XLSX com nomes reais dos Grupos de Comissão;
- implementar perguntas condicionais para Diferido/Plástico/Bônus;
- não usar Claude salvo necessidade real.


## Pós-LIVE Componentes + Tipos de Contrato
LIVE confirmado:
- `component_commissions_v1`
- `tenant_contract_types_v1`
- `post_seller_factors_fk_indexes_v1`

`Refin/Portabilidade` foi incluído como Tipo de Contrato global para refinanciamento da portabilidade.

Contratos pós-apply passaram e security advisor não trouxe WARN/ERROR novo.

Código já iniciado:
- `/app/comercial/tipos-contrato`;
- `/app/comercial/regras-comissao`;
- Central de Cadastros atualizada.

Fila autônoma atual:
1. validar build Vercel das novas UIs;
2. respeitar flags de Tipo de Contrato em telas de tabela/simulação;
3. gerar modelo XLSX com nomes reais dos Grupos de Comissão;
4. construir parser component-aware para planilhas HOPE/2Tech-style;
5. preparar RPC atômica de importação inteligente (não aplicar LIVE sem novo gate).


## Human Gate — Smart Commercial Import V1
Preparado e validado rollback-only:
- `20261012_smart_commercial_import_v1.sql`
- contrato SQL correspondente.

A migration cria:
- vínculo condição -> versão da política component-aware;
- RPC atômica `import_smart_commercial_rows`;
- criação/localização automática de Instituição, Convênio, rota e Produto/Tabela;
- uso/criação de versão rascunho;
- upsert de condição por Tipo de Contrato + prazo;
- componentes recebidos;
- vínculo da regra interna;
- fator daily/fixed quando presente;
- nada publica a Tabela automaticamente.

Parser determinístico adicionado em `src/lib/imports/smart-commercial.ts`:
- reconhece planilhas HOPE/2Tech-style em XLSX/CSV;
- expande faixa de prazo;
- reconhece Refin/Portabilidade;
- zero em Diferido/Bônus não gera falsa necessidade;
- Plástico sem unidade explícita é recusado;
- Repasse 1/2/3 é recusado como ambíguo, nunca associado silenciosamente a um grupo;
- nomes reais de Grupo de Comissão são reconhecidos.

Modelo XLSX dinâmico já disponível no código:
- gera colunas com nomes reais dos grupos;
- inclui componentes da empresa e regras/unidades por grupo;
- respeita Tipos de Contrato habilitados.

Próxima ação que altera produção: aplicar `20261012_smart_commercial_import_v1` LIVE.
Depois: montar UI de prévia/perguntas condicionais/aplicar e então usar Claude apenas para a etapa local de XLS legado/PDF + testes locais extensos, se ainda necessária.


## Smart Import UI implementada
Após o LIVE de `smart_commercial_import_v1`, foi criada a experiência guiada:
- upload CSV/XLSX;
- análise sem gravação;
- resumo de linhas/tabelas/componentes;
- amostra das condições;
- perguntas somente quando Diferido/Plástico/Bônus aparecem;
- confirmação para ignorar Repasse 1/2/3 legado;
- seleção da política component-aware;
- importação atômica;
- rascunho obrigatório antes da publicação.

Também existe `/api/comercial/modelo`, gerando XLSX com nomes reais dos Grupos de Comissão.

Próxima fila autônoma:
1. validar o build Vercel do fluxo guiado;
2. corrigir qualquer erro de compilação;
3. acrescentar comparação prévia entre componente recebido e política interna (empresa recebe / grupo recebe / empresa retém);
4. avaliar suporte XLS legado/PDF. Se exigir execução local/biblioteca/testes com arquivo real, acionar Claude em uma única tarefa longa, instruído a economizar contexto e usar as ferramentas já instaladas.


## Próxima etapa requer Claude local
ChatGPT esgotou o que é seguro executar diretamente nesta onda.

Motivo real para Claude:
- o suporte a `.xls` legado e PDF provavelmente exige nova dependência npm;
- é necessário gerar/validar `package-lock.json` via npm real, não manualmente;
- precisamos testar contra arquivos reais locais HOPE/2Tech;
- precisamos rodar `npm test`, `npm run build` e lint localmente antes de publicar;
- ChatGPT não possui checkout local autenticado do repo nem deve fabricar lockfile.

Estado antes do handoff:
- branch `architecture/corban-os-master-v2`;
- Vercel produção `READY`;
- Smart Import CSV/XLSX LIVE;
- migration `smart_commercial_import_v1` LIVE;
- nenhuma DDL pendente imediata;
- Claude deve trabalhar somente em branch própria derivada da branch atual e não tocar main;
- usar ferramentas/plugins locais já instalados e leitura seletiva para economizar tokens.

## Smart Import: XLS legado + PDF (Claude local) - 20/09/2026
**Branch:** `feature/smart-import-xls-pdf` (derivada de `architecture/corban-os-master-v2`; main intocada). Sem DDL, sem secret, sem gasto.

**Feito:** `smart-file.ts` (leitor unico por conteudo), `legacy-xls.ts` (@e965/xlsx), `smart-pdf.ts` (unpdf + geometria deterministica, recusa quando ambiguo), `file-guards.ts` (zip/nome/magic bytes); teto de linhas no XLSX (antes cortava em 1.000 em silencio); fator DIARIO exige data; Fator 0 = sem fator; coluna de dinheiro desconhecida recusa; slots Repasse 1..N listados e nunca mapeados. Validado com HOPE real (54 condicoes, 5 slots de repasse ignorados) e relatorio 2Tech real. Detalhes: `docs/SMART-COMMERCIAL-IMPORT-V1.md`.

**Testes:** unit 329/329, tsc, eslint, build verdes. (4 testes de UI estavam desatualizados desde a reformulacao da navegacao e o teste do parser smart nem rodava por causa do alias `@/`; corrigidos.)

**Falta / follow-ups:** UI mostrar `needsReview` do PDF com CTA de mapeamento manual; deteccao de formato `%` tambem no XLSX; OCR/IA para PDF escaneado (exige gate de custo/secret); auditar visibilidade de comissao nas novas paginas de `/app/comercial/*` (as assercoes antigas de `canViewCommission` na pagina principal foram removidas porque a pagina foi reescrita).

**Human Gate:** nenhum. Proximo passo sugerido: revisar e mesclar `feature/smart-import-xls-pdf` em `architecture/corban-os-master-v2`.

## 04/12/2026 — Pagar mostra o valor salvo por Alterar

- Conserto de tela em Contas a pagar e receber (sem migration): o formulário de baixa recomeça quando o valor da conta muda. Detalhe no CHANGELOG.
- Follow-up: o teste de tela antigo de financeiro (`company finance: bank account...`) não abre "Mais opções" antes de "Como lançar" e falha.

## 05/12/2026 — Busca automática na Valor a cada 3 horas

- Branch `feat/valor-auto-search`. Conta interna por empresa (ADR-0077), Vercel Cron `0 */3 * * *` em `/api/cron/valor`, tela em Configuração > Banco Valor e aviso na Esteira. Detalhe no CHANGELOG.
- Testado no banco local com portal falso: contrato novo entrou sem vendedor (criado pelo sistema), linha sem tabela ficou esperando, contrato foi para Paga com histórico "Sistema — busca automática", duas recusas pausaram, busca manual e automática não rodam juntas, conta recusada fora da busca e por senha. Contrato SQL 42/42, unitários 350/350, tsc limpo.
- **Antes de publicar (Human Gate):** gerar `CRON_SECRET` na Vercel (sem imprimir), aplicar a migration em produção e renomear o arquivo para a versão aplicada (md5), merge, conferir em produção e o custo da Vercel na fatura seguinte.
- 06/12: publicado. `CRON_SECRET` salvo pelo dono na Vercel; migration aplicada como `20261206013457` (md5 ok); PR #240 mergeado. Dono ligou na Smart; 1a busca automática 06/12 00:00 concluída (0 novos, 0 movidos, 2 já estavam no Corban). Falta: custo da Vercel na fatura seguinte.

## 06/12/2026 — Ordem do menu e dos botões da Esteira

- Branch `feat/menu-ordem`, sem migration. Dono: "para mim estão fora de ordem"; proposta revisada por três revisores de IA (operação, desenho de telas, cético; notas 8,5 / 8 / 7) e aprovada pelo dono.
- Menu: Hoje · Vendas · Esteira · Contratos · Clientes · Financeiro · Repasse · Metas · Visão geral · Relatórios · (linha) · Cadastros · Configurações. Barra do celular sem mudança. Portal do corretor sem mudança.
- Esteira: Buscar na Valor · Buscar na Bevicred · Importar contratos | Simular (discreto) · Nova proposta (único botão cheio). No celular: Nova proposta, Simular e "⋯" com os botões do banco. Fotos revisadas de novo pelos três revisores.
- Linha da busca automática curta, sem zeros ("Busca na Valor: hoje, 00:00 · 2 já no Corban · próxima 03:00"); se não terminou, "falhou (veja em Configuração > Banco Valor)".
- Conferido no banco local com fotos (computador e celular); unitários 351/351, tsc limpo; dados de teste apagados.

## 06/12/2026 — Abas que não cabem no celular

- Branch `fix/abas-rolagem`, sem migration. Pendência vista pela mesa de IA: as abas de etapa da Esteira ficavam cortadas no celular sem sinal de que rolam.
- Novo `ScrollTabs` (seta + esmaecido de cada lado enquanto houver mais abas; a aba aberta rola para a vista ao carregar). Usado nas etapas da Esteira e nas seções do lead.
- Conferido no banco local com fotos (começo, meio, "Cancelada" aberta); dados de teste apagados.
- Mesmo PR: `Badge` com contorno fino na cor do texto em todas as telas (dono, 06/12/2026: "em todas as telas"). Foto com o CSS real do sistema; testes 352/352.

## 08/12/2026 — Banco Valor: Trocar acesso em destaque

- Branch `fix/valor-botoes`, sem migration. Dono não achou onde trocar a senha da Valor da Smart (busca pausada desde 07/12 por senha recusada).
- `AccessToggle` (cliente): botão "Trocar acesso" ao lado de "Testar"; primário e com o formulário aberto quando a busca está pausada ou o último teste falhou. Aviso vermelho no topo com link para o formulário.
- Foto feita renderizando a página real com dados inventados (Docker não subiu); testes 352/352, tsc e eslint ok.

## 12/12/2026 — Busca automática na Valor: avisos confiáveis

- Auditoria só de leitura (dono pediu "análise real, sem errar"); item escolhido pelo dono: avisos da busca da Valor. Branch `fix/valor-busca-avisos`, sem migration.
- Produção (leitura): Smart com 26 buscas "falhou" desde 09/12 que eram só semana sem contrato novo; M.S. com a busca **pausada desde 10/12 21:00 UTC** (portal recusou a senha 2 vezes) — o administrador da M.S. precisa salvar o acesso de novo em Configuração > Banco Valor.
- Semana sem contrato (portal sem erro) grava "done" com "Nada novo no portal."; avisos do portal (erros parciais, operações sem número do banco) ficam na mensagem da busca e aparecem em Configuração > Banco Valor.
- Ligada, não pausada e sem rodar há mais de 6 h: Esteira em vermelho "Busca na Valor parada: não roda desde …. Avise o suporte." e aviso em Configuração > Banco Valor.
- Unitários 436/436 (novos: parada, mensagem da busca), tsc e eslint limpos. Sem foto: só texto numa linha que já existe.

## 12/12/2026 — Testes automáticos a cada PR

- Item da auditoria (não havia CI: `.github` não existia). Branch `ci/testes-automaticos`: `.github/workflows/ci.yml` com tsc, eslint (`src`, `tests`) e unitários em cada PR e na main. PR aberto, **não mergeado** (esperando o dono).
- Fica de fora: contratos SQL de `tests/security` (precisam de Postgres com as migrations; o banco local tem a branch do simulador). Próximo passo possível: subir Supabase no Actions e rodar os contratos.
- Custo: repositório público = Actions grátis; se ficar privado, cota grátis de 2.000 min/mês (cada execução leva poucos minutos).
- PR #247 mergeado em 12/12 (08546d6).

## 12/12/2026 — Baixa automática: aviso de leitor do Gmail parado

- Item 2 da auditoria. Branch `feat/leitor-gmail-parado`, sem migration. Dono foi dormir e liberou adiantar; PR aberto, **não mergeado** (esperando o dono).
- Recebedores do Pix e A conferir: aviso vermelho quando a chave de API do leitor (escopo `proofs.write`, não revogada) não é usada há mais de 24 h (`last_used_at`, ou `created_at` se nunca usada). Só o Administrador vê (RLS de `api_keys`).
- Produção (leitura, 12/12 08:42 UTC): chave da Smart usada por último 11/12 23:44 UTC, então o aviso não aparece hoje.
- Mesmo PR: `/.playwright-mcp/` no `.gitignore`.
- Unitários 437/437, tsc e eslint limpos.

## 15/12/2026 — Botão "Gerar senha"

- Dono tentou 3 ou 4 vezes criar acesso de vendedor externo e o login recusou a senha (Supabase Auth de produção: 12+ caracteres, maiúscula, minúscula, número, símbolo, sem senha vazada). Dono não quis mexer no Supabase agora (baixar para 8 fica opcional, depois).
- Branch `feat/gerar-senha`, sem migration: `generatePassword` em `src/lib/team.ts` (palavra + símbolo + 4 dígitos + palavra, aleatório do navegador) e botão "Gerar senha" + "Copiar" no `PasswordPair` (acesso do vendedor, Equipe, nova empresa). Imagem aprovada pelo dono.
- Unitários 437/437 (novo: 2.000 senhas geradas sempre cumprem as regras), tsc e eslint limpos. Sem foto da tela real (Docker local do Corban fora do ar).

## 15/12/2026 — Criar acesso voltou a funcionar

- Dono não conseguia criar acesso de vendedor externo nem com senha gerada. Causa: `guard_membership_write` (trigger, roda como quem chama) ganhou em 06/12 (`20261206013457_valor_auto_search_v1`) checagens `private.is_system_account` / `is_system_role`; o servidor chama `accept_organization_invitations` com service_role, sem USAGE em `private` → "permission denied for schema private". Login criado, sem membership. Último convite aceito antes: 17/11.
- Teste em produção numa transação desfeita: sem a permissão, erro reproduzido; com ela, o convite pendente seria aceito (1). Nada gravado (convite continuou pendente).
- Dono aprovou ("pode fazer"): migration aplicada em produção como `20261215143041` (só `grant usage on schema private` e `execute` nas duas funções para service_role; anon continua sem acesso). Branch `fix/acesso-vinculo-empresa`.
- O login que ficou pela metade é aproveitado: dono tenta de novo com "Gerar senha".

## 15/12/2026 — Melhor comissão (1ª das 3 telas da 2tech)

- Dono comparou telas da 2tech (busca de contratos, Melhor Comissão, Usuários no banco; central de ajuda em https://2tech.gitbook.io/central-de-ajuda) e aprovou a ordem: 1 Melhor comissão, 3 Busca de contratos (Excel, vários ADE/CPF, tipo de data, tipo de contrato, tabela), 2 Usuários nos bancos (migration). Físico/pendências e remessa bancária ficaram para depois.
- Branch `feat/melhor-comissao`, sem migration: `src/lib/commission/bestCommission.ts`, `/app/melhor-comissao` (menu Vendas, supervisor+), `/api/melhor-comissao` (Excel). Vigência em vigor na data (published/superseded), valor do grupo por `groupPayout` (igual ao repasse).
- Pendente: visão do vendedor no portal (RPC security definer que devolve só o % do grupo do próprio vendedor; precisa de Human Gate).

## 15/12/2026 — Busca de contratos (2ª das 3 telas da 2tech)

- Branch `feat/busca-contratos`. Migration `20261215235527_contract_list_search_v1` aplicada em produção com ok do dono (CREATE OR REPLACE, só acréscimo; produção = local, md5 00d2409d…).
- Contratos: abas de filtros, tipo de data, tipo de contrato, tabela, lista de ADE/CPF (`searchContractList`, CPF por POST), Excel em `/api/contratos/excel`.
- Próximo: Usuários nos bancos (migration, precisa de Human Gate).

## 15/12/2026 — Usuários nos bancos (3ª das 3 telas da 2tech)

- Branch `feat/usuarios-bancos`. Migration `20261216004705_seller_bank_logins_v1` (tabela nova, só acréscimo) aplicada em produção com ok do dono (15/12).
- "CPF certificado" da 2tech é o nº do certificado (dono). Dono pediu ("Inclui") validade do certificado com aviso de 30 dias e uso do login na importação.
- Tela `/app/cadastros/usuarios-bancos`, Excel `/api/usuarios-bancos` (POST), card na ficha do vendedor; importação usa o login (Digitador do PROSESP) quando a linha não tem vendedor; login desconhecido não dá erro.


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
- 22/12: importação BB da Bevicred (MAIS VALOR): tabela escolhida por valor e taxa, sem salvar escolha por operação; leitura completa das linhas de comissão. Pendente: tabelas BB dos convênios (Governo do Acre, Pref. Rio Branco, crédito salário, não consignado) e guardar a faixa de taxa na tabela.


## 2026-12-24 — Visão geral com financeiro privado
Regra opcional por organização em private.dashboard_finance_owner. A RPC mantém as verificações de acesso e reduz o retorno aos dados operacionais para os demais usuários. Sem regra, permanece o comportamento anterior. Configuração por UUID fora do repositório. Sem mudar os módulos financeiros.


## 24/12/2026 — Matriz e filiais
Cadastro compartilhado com Configuração. Filtro de unidade na busca de vendedores, paginação e cadastro contextual. Preserva a matriz padrão e as permissões atuais. Sem migração de dados.

## 27/12/2026 — Consulta PROSESP pela Mel
Integração local sobre 53b3f9f, reaproveitando a implementação de 12/12. ADR-0079. A rota de consulta e a migração
20261227210000 passaram nos testes locais com dados fictícios. Sem publicação ou chave real. Próximos passos com
aprovação do dono em `docs/integracoes/mel-contratos-prosesp.md`. Manter o atendimento desligado durante a validação.
As verificações gerais de permissões anônimas e de fuso também falham na base anterior em memória. Conferir em Supabase local.

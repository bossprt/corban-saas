# Mel: consulta dos contratos PROSESP do cliente (só leitura)

Primeiro uso: a Mel, atendente por WhatsApp da plataforma de disparo, antes de simular um empréstimo novo. Ela precisa
saber quanto o cliente ainda paga na PROSESP. Decisão: `.ai/DECISIONS.md`, ADR-0079.

## Chamada

- `POST https://corban-saas.vercel.app/api/v1/contracts/lookup`
- Cabeçalhos: `Authorization: Bearer ck_live_…` e `Content-Type: application/json`.
- Corpo: `{"cpf":"<11 dígitos>"}`. O CPF nunca vai no endereço.
- A chave tem uso "Consulta de contratos (atendimento)" (escopo `contracts.read`). Ela não faz mais nada, e nenhuma outra
  chave faz esta consulta. Ela só funciona enquanto quem a criou for administrador ativo da empresa.
- Exige os módulos `api` e `propostas`. Limite por minuto igual ao das outras chaves (60).

## Resposta

```json
{ "achou": true, "contratos": [
  { "consignataria": "PROSESP", "valorLiberado": 1500.5, "mensalidade": null, "prazo": 6, "dataContrato": "2026-10-15" }
] }
```

- `valorLiberado`: **valor bruto do contrato** (`requested_amount`). Confirmado pelo dono em 12/12/2026 para o limite e
  para a mensalidade da PROSESP. Sem o bruto, a resposta é `dados_incompletos`: o líquido nunca entra no lugar, porque é
  menor e mostraria uma dívida menor que a real.
- `mensalidade`: sempre `null`. O Corban não registra a mensalidade; quem chama calcula pela faixa.
- `dataContrato`: dia do pagamento ao cliente (`paid_to_client_on`).
- `{"achou": false, "contratos": []}`: o cliente não tem contrato PROSESP em desconto nesta empresa.

Quando não dá para afirmar, vem só o motivo, sem lista, e uma pessoa olha:

| `revisar` | Quando |
|---|---|
| `banco_nao_configurado` | A empresa não tem banco PROSESP cadastrado. Nunca vira "sem contratos". |
| `proposta_em_andamento` | Há proposta PROSESP que não está paga, recusada nem cancelada (inclui rascunho e pendente no banco). |
| `estorno` | Há estorno de comissão em contrato ainda no prazo. |
| `dados_incompletos` | Data ausente ou futura, prazo ou bruto inválido ou banco sem identificação. |
| `fim_incerto` | O último desconto é neste mês ou foi no anterior. |
| `contrato_legado` | Contrato da base antiga, da PROSESP ou sem banco, que pode estar no prazo. |

Com mais de um motivo, vale o primeiro da ordem: `proposta_em_andamento`, `estorno`, `dados_incompletos`, `fim_incerto`,
`contrato_legado`.

Erros: 401 `invalid_api_key`; 402 `billing_blocked`; 403 `insufficient_scope`, `module_disabled` ou
`api_key_owner_inactive`; 415 `json_required`; 413 `payload_too_large`; 400 `invalid_json`; 422 `invalid_cpf`; 429
`rate_limited`; 503 `unavailable`.

O limite do corpo é de 1.000 bytes. Se a resposta do banco estiver incompleta, trouxer um código desconhecido ou
contradisser a lista de contratos, a API retorna 503. A Mel deve interromper a simulação que depende desses dados.
O atendimento continua dependendo da consulta da NASP para verificar restrições, inclusive numa oferta da PROSESP.

## Como se sabe que um contrato ainda está sendo descontado

O Corban não registra quitação, encerramento, parcelas pagas nem atraso. Vale a data (decisão do dono, 12/12/2026):

- O 1º desconto é no mês seguinte ao pagamento. Pago no dia 1 ou 2, é no mesmo mês.
- O último é o 1º mais o prazo menos 1 mês.
- Último desconto antes do mês passado: terminou, sai da lista (não é erro).
- Último desconto no mês passado ou neste: `fim_incerto`.
- "Este mês" é o do Acre (UTC-5).

É da PROSESP a proposta cujo banco, ou o nome da tabela, contém "prosesp".

## Registro de consulta

- Toda chamada com chave reconhecida entra em `api_request_log` (`contracts.lookup`, com o resultado).
- Toda consulta respondida (com contratos, sem contratos ou com `revisar`) entra também em `sensitive_access_log`
  (`subject_kind = 'api_contract_lookup'`): quem (o administrador dono da chave e a própria chave), o cliente quando
  existe, o CPF perguntado, a finalidade e a hora. Só o administrador da empresa lê; ninguém altera nem apaga.

## Como publicar (só com a aprovação do dono)

A ordem importa: banco antes do sistema, senão a tela oferece um uso de chave que o banco ainda recusa.

1. Aplicar a migração `supabase/migrations/20261227210000_api_contract_lookup_v1.sql` no banco de produção, pelo
   procedimento com conferência de md5 usado nas demais. Antes, rodar `tests/security/api-contract-lookup-contract.sql`
   num banco local.
2. Juntar o PR na `main` (a Vercel publica). Conferir `/api/health`.
3. Em Configurações > API, criar a chave com uso "Consulta de contratos (atendimento)" e copiar (aparece uma vez).
4. Na plataforma de disparo, o dono cola `CORBAN_URL` (o endereço completo acima) e `CORBAN_CHAVE` nas variáveis de
   ambiente e publica a plataforma.
5. Testar sem disparos. Conferir primeiro os cenários fictícios em ambiente de teste e, com autorização, comparar uma
   consulta da Smart à ficha do cliente e ao registro de acesso. Manter a ativação do atendimento separada.

## Como desfazer

- Na hora: revogar a chave em Configurações > API. A Mel passa a mandar a simulação para uma pessoa.
- Na plataforma: apagar `CORBAN_URL` e `CORBAN_CHAVE`.
- No sistema: reverter o PR ou promover o deploy anterior na Vercel.
- No banco (não é preciso para parar): uma migração nova com
  `revoke execute on function public.api_lookup_contracts(text, text) from service_role;`. O registro das consultas e o
  escopo ficam: nada é apagado.

## Limites conhecidos

- Contrato quitado antes do prazo continua aparecendo como ativo (o Corban não sabe da quitação).
- Refinanciamento e portabilidade não se ligam ao contrato anterior: o antigo continua contando até o fim do prazo dele,
  e a soma pode ficar maior que a dívida real.
- Contrato da base antiga não é calculado: se pode estar no prazo, vai para uma pessoa.
- O formato combinado com a plataforma está em `tests/unit/fixtures/mel-contratos-prosesp-formato.json`, com cópia igual
  em `tests/fixtures/mel-contratos-prosesp-formato.json` na plataforma de disparo. Mudou num, copie para o outro.

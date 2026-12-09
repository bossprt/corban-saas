# Baixa automática de contas a pagar — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** a C6 "Pix enviado" e-mail settles the one matching open manual payable in Corban; anything unsure goes to an "A conferir" list that only a signed-in person resolves.

**Architecture:** an Apps Script in the owner's Google account reads the Gmail label, keeps only registered receivers and posts them to `/api/v1/payment-proofs` with a key that can do nothing else. All decisions live in one `security definer` SQL function. The route only moves bytes and sends the Telegram notice.

**Tech Stack:** Supabase Postgres (SQL migration + SQL contract tests), Next.js 16 route handlers and pages, Google Apps Script (plain JS, tested with `node --test`), Telegram Bot API.

**Spec:** `C:\Projetos\worksapace-prt\reports\Baixa automatica no Corban - desenho v2 2026-12-03.md` (outside the repo on purpose: this repository is public). Approved by the owner on 03/12/2026.

## What the code showed that the spec does not say

| # | Fact in the code | Decision in this plan | Needs the owner |
|---|---|---|---|
| A | There is no supplier registry. The supplier of a payable is the free text `fin_entries.counterpart`. | A receiver link = Pix receiver (name, CNPJ) → counterpart text chosen from the ones already used. Compared normalized (accents, case, punctuation). | told |
| B | The script must know which receivers are registered, but the spec says the key only sends. | The key also reads **fingerprints** (SHA-256) of registered receivers: no names, values or accounts. | **yes** |
| C | `fin_settle_entry` demands `auth.uid()`. | Automatic settlement uses its own private function; the event has no actor and `detail.auto = true`. Approval by a person reuses `fin_settle_entry`. | no |
| D | Corban has no Telegram integration. | Server env `TELEGRAM_BOT_TOKEN` (owner pastes) and a chat id per company. | at phase 4 |
| E | If the next month's bill is due within 10 days and this month's was already settled by hand, the rule would settle next month's. | Extra guard: a settled manual payable of the same supplier and value on the Pix date makes it a doubt (`already_settled`). Only ever more cautious. | told |
| F | No sample of a returned Pix, scheduled Pix or boleto e-mail exists. | The server handles `returned`; the script cannot detect it yet and fails loudly on unknown formats. Going live is gated on a returned-Pix sample. | told |
| G | Whoever holds the key can fabricate a proof (spec lists only fake e-mail). | Telegram on every settlement, revoke button, monthly OFX check. The response never says what happened to a proof. | told |

## What changed while building Phase 1 (these override the task text below)

- Rule `already_settled` is wider: any settled manual payable of the supplier with the same paid value and `settled_on >= paid_on - 10`, unless a receipt itself settled it and that settlement still stands.
- A returned Pix matches a sent one up to 7 days earlier (not only the same day). It also flags pending receipts as `doubt returned`; those cannot be approved. Revisit with a real returned-Pix sample.
- `proofs.write` never comes together with another scope (database constraint and `create_api_key`): the key screen (Task 4) must offer it alone.
- New reasons for the screen: `settle_failed` (the settlement could not be done).
- Receiver names lose CPF-like digit runs (11 digits, plain, formatted or masked) before comparing or storing: `normName` in the Gmail program (Task 6) must do the same, then NFD without accents, upper case, other characters to one space.
- `fin_proof_settings.start_on` is null in rehearsal.
- For the screens (Task 5): after an undo the receipt stays `settled` pointing at an open bill (show "desfeita"; it cannot be approved again, the person uses the entries screen); format `email_at` defensively.
- Left for later, minor: the key keeps working if its creator stops being administrator; a bank-statement line turned into a new entry (instead of matched) is not detected; name matching scans the company's entries.

Phase 2 (built and reviewed):
- `fin_save_proof_settings` refuses `live` without a Telegram chat (`fin_proof_chat_required`); `public.api_note_proof_notice(key, ok)` records a notice that did not arrive.
- The Gmail program (Tasks 6-7) must tell the owner when the server refuses it (401, 402, 403, 409 `not_configured`, e.g. the bank account was deactivated): otherwise the automation stops silently.
- `NEXT_PUBLIC_SITE_URL` must be set where it runs (the notice link falls back to the request's host).

Phase 3 (built and reviewed):
- The reader only takes the sentence when no value and no word of another operation comes before it (a payer's Pix message must not become a payment). Check against real sent and received samples before "Valendo".
- The program also warns about bank e-mails with another sender or subject, and about 7 days without any bank e-mail.
- Tests run with `node --test "integrations/gmail-comprovantes/test/*.test.js"` (also part of `npm run test:unit`).
- 04/12, after real samples: Pix received comes with the same sender and subject as Pix sent; `parseReceived` (replaces `isReceived`) sets it aside silently (never when the text mentions a return or the sender cannot be read), except when the money comes from a registered receiver: then the owner is warned once, as it may be a return. Nothing about it goes to the server. The sent sentence and the bank signature match what the reader expects. No returned sample yet.

08/12 (branch rebased on main, no behaviour change):
- Open requirement, not built: ask on Telegram about what the system cannot settle and record it from the answer (unknown receiver, doubt, no open entry). Needs the owner's decisions first.
- If answers come from Telegram, they must reach the server from Telegram itself (webhook with its secret and the company's chat), never through the receipts key.
- Before the owner authorizes Google: try to reduce the script from full Gmail access to read-only. Done 08/12.

## Phase 3b — questions on Telegram (built 08/12, local only)

Owner, 08/12: for a receiver not yet known, ask on Telegram whether it is the company's. If it is, record it; if personal, leave it aside. Asked about the categories: offer a few and an "outra" where he types what it was, so that everything is answered on Telegram.

- Off until an administrator turns it on (`fin_set_proof_asking`, private chat only). While on, `/receivers` gives `ask_from` and the script also sends receivers not registered, for Pix from that day on.
- Asked even in rehearsal (it moves no money): unknown receiver, no open bill, value different. `multiple` and `due_later` get bill buttons in live only.
- "É pessoal": name, value and CNPJ are erased; only the e-mail id stays, so it is not asked again. It holds for that Pix only.
- "É da empresa": first checks for a payment of the same value recorded by hand within 3 days (no double entry); then offers open bills of that value; then the 4 most used expense accounts and "Outra (escrever)".
- Typed words equal to an expense account's name use that account; otherwise the entry goes to "Outras despesas" with the words as description (CPF removed). No account is created from a message.
- The receiver is registered only when unknown. The entry is paid, on the Pix date, in the configured bank account. This replaces "never creates an entry", only from a person's answer.
- Answers arrive only from Telegram's webhook `/api/v1/telegram/webhook` (secret derived from the bot token), only from the company's private chat, once per question. The receipts key cannot answer. The bot must be used by Corban alone.
- The script now reads Gmail through the Gmail API with `gmail.readonly`.
- Second review (Codex, 08/12), fixed: a second identical receipt shows the payment already recorded; a list button of an older message is refused; a failed answer keeps its buttons; turning questions on no longer drops answers waiting at Telegram.
- Same review, kept as is: a registered receiver with one matching bill is settled without asking (that is the feature); rehearsal registers receivers; the Administrador types the chat number (no proof of ownership).
- Whole-branch review before publishing (08/12), fixed: a Pix from before "Valendo" is never recorded by a late answer; going back to rehearsal leaves waiting receipts on "A conferir"; with one chat in two companies, typed words must reply to the question.
- Known limits: a confirmation that fails to arrive is not resent (the entry is on screen); a question that fails to send goes again only on a run that sends receipts (it stays on "A conferir").
- Not checked: the real C6 e-mail through the Gmail API (`listarRecebedores` shows it at install, sending nothing); the new screen block was not seen in a browser.

## Global Constraints

- Only Pix sent by C6, amount equal to the cent. No interest, discount or partial payment here.
- Only `fin_entries` with `direction='out'`, `source='manual'`, `status='open'`, chart account `system_key` not `payout`. Never create, edit value, cancel or delete.
- Window: due any time in the past, or up to **10 days** after the Pix date.
- Never store CPF, Pix key, agency or account of the receiver. A person is stored by name only. The script strips CPF before sending.
- Money is `numeric(15,2)` in SQL and decimal text (`"1234.56"`) on the wire. No floating point.
- A key reaches only its own company. Tenant isolation fail-closed; RLS `financeiro.view` to read; writes only through functions.
- Default mode is `rehearsal`: nothing is written to proofs or entries. Only an administrator switches to `live`; going live records `start_on` = today (America/Sao_Paulo) and older Pix are ignored.
- Nothing is applied to production, merged or published without the owner's "pode". No keys or tokens are generated, read or stored by the agent.
- Screens: show a mockup image and wait for "pode fazer" before building. Registration screens go in `REGISTRATIONS`.
- No real names, values or client data in tests, docs or commit messages (public repository).
- Dates in `America/Sao_Paulo`. User-facing text in Portuguese.

## Review Focus

1. Amount with thousands separator and receiver name containing a comma, `&` or accents → parsed whole. (Task 6)
2. E-mail body that is HTML or breaks the sentence across lines; several messages in one thread → each message parsed on its own. (Task 6)
3. Counterpart typed differently from the Pix name (`Empresa Exemplo Ltda.` x `EMPRESA EXEMPLO LTDA`) → same supplier; truly different text → no settlement. (Task 2)
4. The owner settled the bill by hand before the e-mail arrived → doubt, never settle the next one. (Task 2)
5. Automatic settlement undone on screen, same e-mail sent again → stays undone. (Task 2)

## File Structure

```
supabase/migrations/20261204000000_fin_payment_proofs_v1.sql   tables, rule, functions, key scope
tests/security/fin-payment-proofs-contract.sql                 the whole rule, one rolled-back transaction
src/app/api/v1/payment-proofs/route.ts                         POST proofs
src/app/api/v1/payment-proofs/receivers/route.ts               GET fingerprints
src/lib/finance/proof-notice.ts                                pure: notice → message text
src/lib/telegram.server.ts                                     send, never throws
src/app/app/financeiro/empresa/conferir/{page.tsx,actions.ts}  "A conferir"
src/app/app/cadastros/recebedores-pix/{page.tsx,actions.ts}    receivers + settings
integrations/gmail-comprovantes/{Leitor.js,Code.js,LEIA-ME.md,appsscript.json}
integrations/gmail-comprovantes/test/leitor.test.js
```

---

## Phase 1 — the rule in the database (local only, nothing visual)

### Task 1: Tables, key scope, receiver links and settings

**Files:**
- Create: `supabase/migrations/20261204000000_fin_payment_proofs_v1.sql`
- Create: `tests/security/fin-payment-proofs-contract.sql` (conventions of `tests/security/company-finance-contract.sql`: `pg_temp.act_as`, `results` table, rollback)

**Interfaces:**
- Produces:
  - `fin_proof_settings(organization_id pk, mode text 'rehearsal'|'live' default 'rehearsal', bank_account_id uuid not null (composite FK to fin_bank_accounts), start_on date, telegram_chat_id text '^-?[0-9]{5,20}$', updated_by, updated_at)`
  - `fin_payee_links(id, organization_id, payee_name 2..120, payee_key, cnpj '^[0-9]{14}$' null, counterpart 2..120, counterpart_key, is_active, created_by, created_at, updated_by, updated_at)`, unique `(organization_id, payee_key, coalesce(cnpj,''), counterpart_key)`; links are deactivated, never deleted
  - `fin_payment_proofs(id, organization_id, api_key_id, message_id 1..64, kind 'sent'|'returned', payee_name, payee_key, cnpj, amount numeric(15,2) >0, paid_on date, received_at timestamptz, status 'settled'|'doubt'|'no_entry'|'approved'|'dismissed'|'returned', reason text, entry_id (composite FK), created_at, resolved_by, resolved_at)`, unique `(organization_id, message_id)`
  - `private.fin_norm_name(p text) returns text` immutable: strip Portuguese accents, upper, every run of non `[A-Z0-9]` → one space, trim
  - `public.fin_save_payee_link(p_org uuid, p_id uuid, p_payee_name text, p_cnpj text, p_counterpart text, p_active boolean) returns uuid` (`financeiro.edit`; errors `not_authorized`, `fin_payee_invalid`, `fin_payee_exists`)
  - `public.fin_save_proof_settings(p_org uuid, p_bank_account uuid, p_mode text, p_telegram_chat_id text) returns void` (admin only; `fin_bank_account_invalid`, `fin_proof_settings_invalid`)
  - key scope `proofs.write` accepted by `api_keys_scopes_check` and `create_api_key`

- [ ] **Step 1: Write the failing contract checks**

```
'norm: accents, case and punctuation do not matter'
   private.fin_norm_name('  Empresa Exêmplo & Cia. LTDA ') = 'EMPRESA EXEMPLO CIA LTDA'
'a key may carry proofs.write'            create_api_key(org,'robo',array['proofs.write']) returns a key
'seller cannot save a receiver link'      err = 'not_authorized'
'manager of another company cannot link'  err = 'not_authorized'
'only the administrator changes settings' non-admin with financeiro.edit: err = 'not_authorized'
'settings refuse another company bank'    err = 'fin_bank_account_invalid'
'default mode is rehearsal, start_on null'
'going live records today in Sao Paulo'   start_on = (now() at time zone 'America/Sao_Paulo')::date
'tables are not writable directly'        insert as authenticated into each of the three: error
'another company reads nothing'           0 rows from each of the three
```

- [ ] **Step 2: Rebuild the local database and run the contract**

Run: `bash scripts/f0/rebuild-local.sh` (load the seed and users as its header says), then
`docker exec -i supabase_db_corban-f0-local psql -U postgres -d postgres -v ON_ERROR_STOP=1 < tests/security/fin-payment-proofs-contract.sql`
Expected: FAIL, relation or function does not exist. If the local database cannot be rebuilt, stop and tell the owner.

- [ ] **Step 3: Write the migration part** (RLS + `revoke all` + `grant select` exactly as `fin_entries`)
- [ ] **Step 4: Rebuild and rerun** — every check `ok = true`
- [ ] **Step 5: Commit** `feat(financeiro): comprovantes de Pix — tabelas, recebedores e chave própria`

### Task 2: The rule, automatic settlement and the two key entrances

**Files:** modify the migration and contract of Task 1.

**Interfaces:**
- Consumes: Task 1 tables and `private.fin_norm_name`.
- Produces:
  - `private.fin_proof_decide(p_org uuid, p_message_id text, p_payee_key text, p_cnpj text, p_amount numeric, p_paid_on date, p_batch jsonb) returns table(outcome text, reason text, entry_id uuid)` — read only; `outcome` in `ignored|settle|doubt|no_entry`
  - `private.fin_settle_by_proof(p_entry uuid, p_bank uuid, p_proof uuid) returns void`
  - `public.api_ingest_payment_proofs(p_key text, p_payload jsonb) returns jsonb` (service_role only)
  - `public.api_payee_fingerprints(p_key text) returns jsonb` (service_role only) → `{"mode":"...","fingerprints":[hex]}`, one `sha256('name:'||payee_key)` per active link plus `sha256('cnpj:'||cnpj)` when present

Request: `{"proofs":[{"message_id","kind":"sent"|"returned","payee_name","cnpj"?,"amount":"123.45","paid_on":"YYYY-MM-DD","received_at": ISO,"seen": bool}]}`, 1..50 items.
Result: `{"mode","results":[{"message_id","status":"received"|"duplicate"|"ignored"|"invalid"}],"notice":{"chat_id","items":[{"outcome","reason","payee","amount","paid_on"}]}}` or `{"error": "invalid_api_key"|"insufficient_scope"|"module_disabled"|"rate_limited"|"not_configured"|"invalid_payload"}`.
Key, rate limit and `api_request_log` handling copy `api_ingest_lead`; modules required: `api` and `financeiro`; endpoints `proofs.ingest` / `proofs.receivers`.

The rule, in this order (first hit wins):

```
links = active links of the company where (link.cnpj = proof.cnpj)
        or (link.payee_key = proof.payee_key and (link.cnpj is null or proof.cnpj is null))
no link                                  -> ignored          (nothing stored)
mode live and paid_on < start_on         -> ignored
paid_on > today (Sao Paulo)              -> doubt future_date
more than 1 distinct counterpart_key     -> doubt ambiguous_payee
other message_id, kind sent, same payee_key+amount+paid_on, in stored proofs or in p_batch
                                         -> doubt duplicate_pix
kind returned, same payee_key+amount+paid_on, stored or in p_batch
                                         -> doubt returned
settled manual out entry of that supplier, amount+interest-discount = amount, settled_on = paid_on
                                         -> doubt already_settled
open = open manual out entries of the supplier, chart system_key is distinct from 'payout'
open empty                               -> no_entry
exact = open with amount = proof amount and due_on <= paid_on + 10
exactly 1                                -> settle
2 or more                                -> doubt multiple
0, some open has the amount              -> doubt due_later
0                                        -> doubt amount_mismatch
```

Ingest: `pg_advisory_xact_lock` per company; a stored `message_id` answers `duplicate` and is not re-decided. `live`: store the proof and, on `settle`, call `fin_settle_by_proof`. `rehearsal`: write nothing; notice items only for `seen` not true. A `returned` item is stored with status `returned`; if an equal `settled`/`approved` proof already exists, that one becomes `doubt` / `returned_after_settle` (entry untouched) and enters the notice.
Settlement event: `fin_event(org, entry, 'settled', {on, bank, paid, interest:0, discount:0, auto:true, proof, payee, email_at}, null)`.

- [ ] **Step 1: Write the failing checks** (fictitious suppliers; each is its own check)

```
rehearsal: matching bill → notice 'settle', entry still open, 0 proofs stored
live: exact bill → entry settled on paid_on in the configured bank, event actor null, detail.auto true
live: same message_id again → 'duplicate', one settled event only
two equal Pix in one batch, one bill → both doubt duplicate_pix, bill open
second equal Pix in a later call → doubt duplicate_pix
late installment + next one within 10 days, same value → doubt multiple
next installment due 11 days after paid_on, nothing else → doubt due_later; due exactly 10 days → settled
different value → doubt amount_mismatch
no open bill → no_entry
unknown receiver → 'ignored', nothing stored
person name linked to two suppliers → doubt ambiguous_payee
counterpart 'Empresa Exemplo Ltda.' matches receiver 'EMPRESA EXEMPLO LTDA'
open payout-account, automatic (source payout) and receivable entries of the supplier are never settled
bill settled by hand on paid_on → doubt already_settled, next month's stays open
returned in the same batch → doubt returned; returned after settlement → doubt returned_after_settle, entry still settled
fin_undo_settlement on an auto settlement works; same message_id again → entry stays open
live: paid_on before start_on → ignored
response 'results' carries only message_id and status
revoked key → invalid_api_key; leads key → insufficient_scope; finance module off → module_disabled; no settings → not_configured
key of company B, receiver and value of company A → 'ignored', A untouched; B fingerprints exclude A
authenticated cannot execute the two api_ functions
amount "1.5e3", "0", "10.001" → status invalid
```

- [ ] **Step 2: Run the contract** — FAIL, function does not exist
- [ ] **Step 3: Implement**
- [ ] **Step 4: Rebuild and rerun** — all `ok = true`
- [ ] **Step 5: Commit** `feat(financeiro): regra da baixa automática por comprovante`

### Task 3: Approve and dismiss by a person; global security contracts

**Interfaces:**
- Produces:
  - `public.fin_approve_proof(p_proof uuid, p_entry uuid) returns void` — `financeiro.edit` of the proof's company; proof `doubt`/`no_entry`, reason not `returned_after_settle`; entry same company, open, manual, out, same amount; settles through `public.fin_settle_entry(p_entry, paid_on, settings.bank_account_id)`; proof → `approved`. Errors `not_authorized`, `fin_proof_not_pending`, `fin_entry_invalid`.
  - `public.fin_dismiss_proof(p_proof uuid) returns void` — proof `doubt`/`no_entry` → `dismissed`.

- [ ] **Step 1: Failing checks** — approve settles with the person as actor; second approve → `fin_proof_not_pending`; other value → `fin_entry_invalid`; entry of another company → `fin_entry_invalid`; seller and other company → `not_authorized`; approve after the bill was settled by hand → `fin_entry_not_open`; dismiss keeps the row.
- [ ] **Step 2–4: fail, implement, pass**
- [ ] **Step 5: Run the global contracts** `tenant-isolation-sweep.sql` (add the three tables/new functions if it lists them), `security-definer-inventory-contract.sql`, `grants-hygiene-contract.sql`, `company-finance-contract.sql`, `api-contracts-contract.sql` — all pass
- [ ] **Step 6: Commit** `feat(financeiro): aprovar ou descartar comprovante em dúvida`

---

## Phase 2 — entrance, screens and Telegram

### Task 4: Routes, key scope on screen, Telegram notice

**Files:**
- Create: the two route files, `src/lib/finance/proof-notice.ts`, `src/lib/telegram.server.ts`, `tests/unit/proof-notice.test.ts`
- Modify: `tests/unit/tsconfig.json` (include), `src/app/app/configuracao/api/{actions.ts,CreateKeyForm.tsx,page.tsx}` (scope `proofs.write`, label "Comprovantes (baixa automática)"), `src/app/api/v1/openapi.json/route.ts`

**Interfaces:**
- Produces: `proofNoticeText(notice: { items: NoticeItem[] }, mode: 'rehearsal'|'live', link: string): string | null` (null when no items); `sendTelegram(chatId: string, text: string): Promise<void>`.
- Routes follow `src/app/api/v1/leads/route.ts` (Bearer, JSON only, `MAX_BYTES = 32_000`, `api_billing_blocked`, `no-store`, nothing logged). HTTP: 401, 403, 402, 429, 409 `not_configured`, 422 `invalid_payload`. The response drops `notice`.

- [ ] **Step 1: Read** `node_modules/next/dist/docs/` on route handlers (run `npm ci` first)
- [ ] **Step 2: Failing unit tests** — null with no items; rehearsal text starts with `ENSAIO` and says `Baixaria`; live says `Baixado`; doubt shows the reason in Portuguese; `no_entry` shows `Pago sem conta lançada`; value `"1234.5"` prints `R$ 1.234,50`; link present; route source never returns `notice`
- [ ] **Step 3: Implement.** Telegram failure or missing token/chat id never fails the request (proofs are already in "A conferir")
- [ ] **Step 4: `npm run test:unit`, `npx tsc --noEmit`, `npm run lint`** — pass
- [ ] **Step 5: Commit** `feat(api): entrada de comprovantes e aviso no Telegram`

### Task 5: Screens

**Files:** the two page folders above; modify `FinanceTabs.tsx` (tab "A conferir"), `src/lib/registrations.ts` ("Recebedores do Pix"), `empresa/page.tsx` (history label), `src/lib/feedback.ts` (new error codes).

- [ ] **Step 1: Mockup image** of "A conferir", "Recebedores do Pix" and the history line, fictitious data; **wait for "pode fazer"**
- [ ] **Step 2: "A conferir"** — pending proofs (receiver, value, Pix date, reason in Portuguese), candidate open bills of the same value, "Dar baixa" and "Descartar"; link to the entries screen for interest/partial; last 20 automatic settlements with "desfeita" when the entry is open again
- [ ] **Step 3: "Recebedores do Pix"** — list/add/edit/deactivate links (supplier chosen from distinct counterparts of the company's payables); admin block: bank account, rehearsal/live (live asks confirmation), Telegram chat id
- [ ] **Step 4: History** — `settled` with `detail.auto` reads `Baixado automaticamente · R$ X para NOME · e-mail de DD/MM HH:MM`
- [ ] **Step 5: Prove on screen** against the local database (Playwright screenshots), `tsc`, lint, `npm run build`
- [ ] **Step 6: Commit** `feat(financeiro): telas A conferir e Recebedores do Pix`

---

## Phase 3 — the Gmail reader

### Task 6: Pure reader functions

**Files:** `integrations/gmail-comprovantes/Leitor.js` (valid in Apps Script and Node: plain functions, `if (typeof module !== 'undefined') module.exports = {...}`), `test/leitor.test.js`

**Interfaces:**
- Produces:
  - `normName(s: string): string` — same output as `private.fin_norm_name`
  - `parseProof(body: string): {kind:'sent', amount:string, payee:string, cnpj:string|null, paid_on:string} | null`
  - `isAuthenticC6(rawMessage: string): boolean` — only the first `Authentication-Results` header whose server is `mx.google.com` counts; needs `dkim=pass` for `c6bank.com.br`
  - `isRegistered(proof, fingerprints: Set<string>, sha256Hex: (s)=>string): boolean`

- [ ] **Step 1: Failing tests**

```js
const body = 'Pix enviado no valor de R$ 1.234,56, para EMPRESA EXEMPLO & CIA, LTDA, CNPJ 12.345.678/0001-90, em 03/12/2026.'
// → { kind:'sent', amount:'1234.56', payee:'EMPRESA EXEMPLO & CIA, LTDA', cnpj:'12345678000190', paid_on:'2026-12-03' }
```
Also: masked CPF → `cnpj: null` and no CPF digits anywhere in the result; sentence broken over lines → same result; scheduled wording (`Pix agendado ...`) and unrelated text → null; forged `Authentication-Results` below Google's, or `dkim=fail`, or `c6bank.com.br.evil.test` → false; `normName` matches the SQL cases of Task 1.

- [ ] **Step 2–4:** `node --test integrations/gmail-comprovantes/test/` fail, implement, pass
- [ ] **Step 5: Commit** `feat(integracao): leitor do comprovante de Pix do C6`

### Task 7: Apps Script and instructions

**Files:** `integrations/gmail-comprovantes/{Code.js,appsscript.json,LEIA-ME.md}`

Constants: label `Comprovantes`, sender `no-reply@c6bank.com.br`, subject `Confira os detalhes da transação.`, window `newer_than:14d`. Script properties `CORBAN_URL`, `CORBAN_KEY` (the owner types them). Functions:
- `listarRecebedores()` — local only, sends nothing: logs the distinct receivers of the last 60 days so the owner can register them
- `rodar()` — message by message: authentic → parse → registered → batches of 50; sends the whole window every run; `seen` = id already reported (kept in script properties, pruned after 30 days); throws on any non-2xx (Google e-mails the owner); an authentic C6 message it cannot read throws once per message id, after sending the others
- `criarGatilho()` — three runs a day

- [ ] **Step 1: Tests** with fake `GmailApp`/`UrlFetchApp` (loaded in `node:vm`): unregistered receiver never reaches the payload; payload has no CPF; HTTP 500 → throws; unreadable message → others sent, then throws, next run silent
- [ ] **Step 2–4: fail, implement, pass**
- [ ] **Step 5: LEIA-ME.md** in plain Portuguese: create the project, paste files, paste URL and key, authorize, run `listarRecebedores`, then `criarGatilho`
- [ ] **Step 6: Commit** `feat(integracao): programa do Gmail com modo ensaio`

---

## Phase 4 — switch on (each line needs the owner's "pode")

- [ ] Whole-branch independent review; ADR-0078 in `.ai/DECISIONS.md`, `.ai/CURRENT-TASK.md`, `.ai/CHANGELOG.md` in the same PR
- [ ] Apply the migration in production, rename the file to the applied version, compare md5; merge
- [ ] Owner: new Telegram bot used only by Corban, its token in Vercel (with `NEXT_PUBLIC_SITE_URL`); registers receivers, bank account, private chat id; turns the questions on; creates the key (use "Comprovantes"); installs and authorizes the script; pastes the key
- [ ] Rehearsal: at least 1 week or 10 supplier receipts; compare each Telegram line with what he would have done
- [ ] Samples of returned Pix (and scheduled, boleto); teach the reader the returned one
- [ ] Owner switches to live

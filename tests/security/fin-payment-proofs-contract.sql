-- Contract test for 20261209004401_fin_payment_proofs_v1: a receipt of a Pix sent (C6 e-mail) settles the one matching
-- open manual payable; anything unsure waits for a signed-in person. All names and values are fictitious.
-- One transaction, rolled back.  psql -v ON_ERROR_STOP=1 -f tests/security/fin-payment-proofs-contract.sql

begin;
set local timezone = 'America/Sao_Paulo';

create temp table ids as
select '00000000-0000-4000-8000-00000000c0b1'::uuid as org,
       '00000000-0000-4000-8000-0000000b0c01'::uuid as org_b,
       '00000000-0000-4000-8000-0000000b0c02'::uuid as admin_b,
       (select id from auth.users where email = 'admin@corban-teste.local') as admin_user,
       (select id from auth.users where email = 'financeiro@corban-teste.local') as fin_user,
       (select id from auth.users where email = 'vendedor@corban-teste.local') as v1;
grant select on ids to authenticated, service_role;
create temp table results (check_name text, ok boolean);
grant insert, select on results to authenticated, service_role;
create temp table made (label text, id uuid);
grant insert, select on made to authenticated, service_role;
create function pg_temp.act_as(p_user uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', 'authenticated')::text, true);
$$;
create function pg_temp.err(p_sql text) returns text language plpgsql as $$
begin execute p_sql; return 'ok'; exception when others then return sqlerrm; end $$;
grant execute on function pg_temp.err(text) to authenticated, service_role;
create function pg_temp.id(p_label text) returns uuid language sql as $$ select id from made where label = p_label $$;
grant execute on function pg_temp.id(text) to authenticated, service_role;
create function pg_temp.chk(p_name text, p_ok boolean) returns void language sql as $$ insert into results values (p_name, p_ok) $$;
grant execute on function pg_temp.chk(text, boolean) to authenticated, service_role;

-- Company B and its administrator.
insert into public.organizations (id, name, document, plan_type, is_active)
select org_b, 'Empresa B Comprovantes', 'comprovantes-' || gen_random_uuid(), 'starter', true from ids;
insert into auth.users (id, email, aud, role) select admin_b, 'admin.b@comprovantes.local', 'authenticated', 'authenticated' from ids;
select set_config('corban.membership_rpc', 'on', true);
insert into public.organization_memberships (organization_id, user_id, role, status) select org_b, admin_b, 'admin', 'active' from ids;
select set_config('corban.membership_rpc', 'off', true);
insert into public.organization_modules (organization_id, module_key, enabled)
select o, m, true from ids, unnest(array[ids.org, ids.org_b]) o, unnest(array['api', 'financeiro']) m
on conflict (organization_id, module_key) do update set enabled = true;

-- Chart and bank account of each company.
select pg_temp.act_as((select admin_user from ids));
set local role authenticated;
select public.fin_setup((select org from ids));
insert into made select 'bank', public.fin_save_bank_account((select org from ids), null, 'C6 Bank', 'C6 Comprovantes', '0001', '99887-1', 0, current_date - 90, true);
reset role;
select pg_temp.act_as((select admin_b from ids));
set local role authenticated;
select public.fin_setup((select org_b from ids));
insert into made select 'bank_b', public.fin_save_bank_account((select org_b from ids), null, 'C6 Bank', 'C6 B', '0001', '11223-4', 0, current_date - 90, true);
reset role;

---------------------------------------------------------------------------------------------------------------------
-- Task 1: names, key scope, receiver links, settings, access.
---------------------------------------------------------------------------------------------------------------------
select pg_temp.chk('norm: accents, case and punctuation do not matter',
  private.fin_norm_name('  Empresa Exêmplo & Cia. LTDA ') = 'EMPRESA EXEMPLO CIA LTDA');
select pg_temp.chk('norm: accents typed as separate marks do not matter',
  private.fin_norm_name('Ac' || U&'\0327' || 'a' || U&'\0303' || 'o') = 'ACAO');
select pg_temp.chk('norm: a CPF inside a name is dropped (11 digits, formatted or masked)',
  private.fin_norm_name('Fulano de Tal 12345678901') = 'FULANO DE TAL'
  and private.fin_norm_name('Fulano de Tal 123.456.789-01') = 'FULANO DE TAL'
  and private.fin_norm_name('Fulano de Tal ***.456.789-**') = 'FULANO DE TAL');
select pg_temp.chk('norm: a CNPJ number inside a name is kept',
  private.fin_norm_name('Loja 12345678000190') = 'LOJA 12345678000190');

select pg_temp.act_as((select admin_user from ids));
set local role authenticated;
select pg_temp.chk('a key may carry proofs.write',
  (select api_key like 'ck_live_%' from public.create_api_key((select org from ids), 'robo', array['proofs.write'])));
select pg_temp.chk('settings refuse another company bank',
  pg_temp.err(format('select public.fin_save_proof_settings(%L, %L, %L, null)', (select org from ids), pg_temp.id('bank_b'), 'rehearsal')) = 'fin_bank_account_invalid');
select pg_temp.chk('settings refuse an unknown mode and a bad chat id',
  pg_temp.err(format('select public.fin_save_proof_settings(%L, %L, %L, null)', (select org from ids), pg_temp.id('bank'), 'on')) = 'fin_proof_settings_invalid'
  and pg_temp.err(format('select public.fin_save_proof_settings(%L, %L, %L, %L)', (select org from ids), pg_temp.id('bank'), 'rehearsal', 'abc')) = 'fin_proof_settings_invalid');
select public.fin_save_proof_settings((select org from ids), pg_temp.id('bank'), null, '-1001234567');
select pg_temp.chk('default mode is rehearsal, start_on null',
  (select mode = 'rehearsal' and start_on is null from public.fin_proof_settings where organization_id = (select org from ids)));
select public.fin_save_proof_settings((select org from ids), pg_temp.id('bank'), 'live', '-1001234567');
select pg_temp.chk('going live records today in Sao Paulo',
  (select mode = 'live' and start_on = (now() at time zone 'America/Sao_Paulo')::date from public.fin_proof_settings where organization_id = (select org from ids)));
select public.fin_save_proof_settings((select org from ids), pg_temp.id('bank'), 'rehearsal', '-1001234567');
select pg_temp.chk('back to rehearsal clears start_on',
  (select mode = 'rehearsal' and start_on is null from public.fin_proof_settings where organization_id = (select org from ids)));

insert into made select 'link1', public.fin_save_payee_link((select org from ids), null, 'Contabil Exemplo Ltda', '12.345.678/0001-90', 'Contabil Exemplo', true);
select pg_temp.chk('the link keeps the CNPJ as 14 digits and both compare keys',
  (select cnpj = '12345678000190' and payee_key = 'CONTABIL EXEMPLO LTDA' and counterpart_key = 'CONTABIL EXEMPLO'
   from public.fin_payee_links where id = pg_temp.id('link1')));
select pg_temp.chk('the same link twice is refused',
  pg_temp.err(format('select public.fin_save_payee_link(%L, null, %L, %L, %L, true)', (select org from ids), 'CONTABIL EXEMPLO LTDA.', '12345678000190', 'Contábil Exemplo')) = 'fin_payee_exists');
select pg_temp.chk('a CPF is not accepted where the CNPJ goes',
  pg_temp.err(format('select public.fin_save_payee_link(%L, null, %L, %L, %L, true)', (select org from ids), 'Pessoa Exemplo', '123.456.789-01', 'Pessoa Exemplo')) = 'fin_payee_invalid');
select pg_temp.chk('a name or supplier too short is refused',
  pg_temp.err(format('select public.fin_save_payee_link(%L, null, %L, null, %L, true)', (select org from ids), '&', 'Fornecedor')) = 'fin_payee_invalid'
  and pg_temp.err(format('select public.fin_save_payee_link(%L, null, %L, null, %L, true)', (select org from ids), 'Fornecedor', ' ')) = 'fin_payee_invalid');
insert into made select 'link_mei', public.fin_save_payee_link((select org from ids), null, 'Maria Exemplo 12345678901', null, 'Maria Exemplo 123.456.789-01', true);
select pg_temp.chk('a CPF typed in the name or supplier is not stored',
  (select payee_name = 'Maria Exemplo' and counterpart = 'Maria Exemplo' from public.fin_payee_links where id = pg_temp.id('link_mei')));
select public.fin_save_payee_link((select org from ids), pg_temp.id('link_mei'), 'Maria Exemplo', null, 'Maria Exemplo', false);
select pg_temp.chk('a link is deactivated, not deleted',
  (select not is_active and updated_by = (select admin_user from ids) from public.fin_payee_links where id = pg_temp.id('link_mei')));
reset role;

select pg_temp.act_as((select fin_user from ids));
set local role authenticated;
select pg_temp.chk('a finance user links a receiver',
  pg_temp.err(format('select public.fin_save_payee_link(%L, null, %L, null, %L, true)', (select org from ids), 'Internet Exemplo SA', 'Internet Exemplo')) = 'ok');
select pg_temp.chk('only the administrator changes settings',
  pg_temp.err(format('select public.fin_save_proof_settings(%L, %L, %L, null)', (select org from ids), pg_temp.id('bank'), 'live')) = 'not_authorized');
reset role;

select pg_temp.act_as((select v1 from ids));
set local role authenticated;
select pg_temp.chk('seller cannot save a receiver link',
  pg_temp.err(format('select public.fin_save_payee_link(%L, null, %L, null, %L, true)', (select org from ids), 'Outro Exemplo', 'Outro Exemplo')) = 'not_authorized');
select pg_temp.chk('seller reads nothing of the proofs',
  (select count(*) = 0 from public.fin_proof_settings) and (select count(*) = 0 from public.fin_payee_links) and (select count(*) = 0 from public.fin_payment_proofs));
reset role;

select pg_temp.act_as((select admin_b from ids));
set local role authenticated;
select pg_temp.chk('manager of another company cannot link',
  pg_temp.err(format('select public.fin_save_payee_link(%L, null, %L, null, %L, true)', (select org from ids), 'Invasor Exemplo', 'Invasor Exemplo')) = 'not_authorized');
select pg_temp.chk('manager of another company cannot edit a link by its id',
  pg_temp.err(format('select public.fin_save_payee_link(%L, %L, %L, null, %L, true)', (select org_b from ids), pg_temp.id('link1'), 'Invasor Exemplo', 'Invasor Exemplo')) = 'fin_payee_invalid');
select pg_temp.chk('another company reads nothing',
  (select count(*) = 0 from public.fin_proof_settings) and (select count(*) = 0 from public.fin_payee_links) and (select count(*) = 0 from public.fin_payment_proofs));
reset role;

select pg_temp.act_as((select admin_user from ids));
set local role authenticated;
select pg_temp.chk('tables are not writable directly',
  pg_temp.err(format('insert into public.fin_proof_settings (organization_id, bank_account_id) values (%L, %L)', (select org from ids), pg_temp.id('bank'))) like 'permission denied%'
  and pg_temp.err('update public.fin_payee_links set is_active = false') like 'permission denied%'
  and pg_temp.err(format('insert into public.fin_payment_proofs (organization_id) values (%L)', (select org from ids))) like 'permission denied%'
  and pg_temp.err('delete from public.fin_payment_proofs') like 'permission denied%');
reset role;
select pg_temp.chk('anon has nothing',
  not has_table_privilege('anon', 'public.fin_payee_links', 'select') and not has_table_privilege('anon', 'public.fin_payment_proofs', 'select')
  and not has_table_privilege('anon', 'public.fin_proof_settings', 'select')
  and not has_function_privilege('anon', 'public.fin_save_payee_link(uuid,uuid,text,text,text,boolean)', 'execute')
  and not has_function_privilege('anon', 'public.fin_save_proof_settings(uuid,uuid,text,text)', 'execute'));

---------------------------------------------------------------------------------------------------------------------
-- Task 2: the rule, the automatic settlement and the two entrances of the key.
---------------------------------------------------------------------------------------------------------------------
insert into public.api_keys (organization_id, name, prefix, key_hash, scopes, created_by, rate_limit_per_minute)
select o, n, left(k, 16), encode(extensions.digest(k, 'sha256'), 'hex'), array[s], u, rl
from ids, lateral (values
  (ids.org,   'robo',     'ck_live_proofs_a_key_00000000000000', 'proofs.write', ids.admin_user, 600),
  (ids.org,   'leads',    'ck_live_leads_a_key_000000000000000', 'leads.write',  ids.admin_user, 600),
  (ids.org,   'revogada', 'ck_live_revoked_a_key_0000000000000', 'proofs.write', ids.admin_user, 600),
  (ids.org,   'limite',   'ck_live_limited_a_key_0000000000000', 'proofs.write', ids.admin_user, 1),
  (ids.org_b, 'robo b',   'ck_live_proofs_b_key_00000000000000', 'proofs.write', ids.admin_b,    600)
) x(o, n, k, s, u, rl);
update public.api_keys set revoked_at = now() where name = 'revogada' and organization_id = (select org from ids);

create temp table calls (label text, r jsonb);
create function pg_temp.key_a() returns text language sql as $$ select 'ck_live_proofs_a_key_00000000000000' $$;
create function pg_temp.key_b() returns text language sql as $$ select 'ck_live_proofs_b_key_00000000000000' $$;
create function pg_temp.today() returns date language sql as $$ select (now() at time zone 'America/Sao_Paulo')::date $$;
grant execute on function pg_temp.today() to authenticated;
create function pg_temp.p(p_msg text, p_payee text, p_amount text, p_day int default 0, p_cnpj text default null,
                          p_kind text default 'sent', p_seen boolean default false) returns jsonb language sql as $$
  select jsonb_build_object('message_id', p_msg, 'kind', p_kind, 'payee_name', p_payee, 'cnpj', p_cnpj, 'amount', p_amount,
    'paid_on', pg_temp.today() + p_day, 'received_at', now(), 'seen', p_seen)
$$;
-- Calls as the server does: service_role, nobody signed in.
create function pg_temp.raw(p_label text, p_key text, p_payload jsonb) returns void language plpgsql as $$
declare v jsonb;
begin
  perform set_config('request.jwt.claims', '', true);
  perform set_config('role', 'service_role', true);
  v := public.api_ingest_payment_proofs(p_key, p_payload);
  perform set_config('role', 'none', true);
  insert into calls values (p_label, v);
end $$;
create function pg_temp.send(p_label text, variadic p_proofs jsonb[]) returns void language sql as $$
  select pg_temp.raw(p_label, pg_temp.key_a(), jsonb_build_object('proofs', to_jsonb(p_proofs)))
$$;
create function pg_temp.fingerprints(p_label text, p_key text) returns void language plpgsql as $$
declare v jsonb;
begin
  perform set_config('request.jwt.claims', '', true);
  perform set_config('role', 'service_role', true);
  v := public.api_payee_fingerprints(p_key);
  perform set_config('role', 'none', true);
  insert into calls values (p_label, v);
end $$;
create function pg_temp.r(p_label text) returns jsonb language sql as $$ select r from calls where label = p_label $$;
create function pg_temp.st(p_label text, p_msg text) returns text language sql as $$
  select x->>'status' from jsonb_array_elements(pg_temp.r(p_label)->'results') x where x->>'message_id' = p_msg limit 1
$$;
-- The notice lines of a call about one receiver, as "outcome/reason,...".
create function pg_temp.note(p_label text, p_payee text) returns text language sql as $$
  select coalesce(string_agg((x->>'outcome') || coalesce('/' || (x->>'reason'), ''), ',' order by x->>'outcome', x->>'reason'), '')
  from jsonb_array_elements(pg_temp.r(p_label)->'notice'->'items') x where x->>'payee' = p_payee
$$;
-- The stored receipt, as "status/reason".
create function pg_temp.stored(p_msg text) returns text language sql as $$
  select status || coalesce('/' || reason, '') from public.fin_payment_proofs
  where organization_id = (select org from ids) and message_id = p_msg
$$;
create function pg_temp.is_open(p_label text) returns boolean language sql as $$
  select status = 'open' and settled_on is null from public.fin_entries where id = pg_temp.id(p_label)
$$;
create function pg_temp.acc(p_code text) returns uuid language sql as $$
  select id from public.fin_chart_accounts where organization_id = (select org from ids) and code = p_code
$$;
grant execute on function pg_temp.acc(text) to authenticated;
-- A payable typed by the administrator, due in p_due days from today.
create function pg_temp.bill(p_label text, p_supplier text, p_amount numeric, p_due int, p_account uuid default null, p_direction text default 'out')
returns void language plpgsql as $$
declare v uuid;
begin
  perform pg_temp.act_as((select admin_user from ids));
  perform set_config('role', 'authenticated', true);
  v := public.fin_create_entry((select org from ids), p_direction, 'Conta ' || p_label,
         coalesce(p_account, pg_temp.acc('4.3')), null, p_supplier, null, p_amount, pg_temp.today() + p_due, null, 1, null, null);
  perform set_config('role', 'none', true);
  insert into made values (p_label, v);
end $$;
create function pg_temp.link(p_label text, p_payee text, p_counterpart text, p_cnpj text default null) returns void language plpgsql as $$
declare v uuid;
begin
  perform pg_temp.act_as((select admin_user from ids));
  perform set_config('role', 'authenticated', true);
  v := public.fin_save_payee_link((select org from ids), null, p_payee, p_cnpj, p_counterpart, true);
  perform set_config('role', 'none', true);
  insert into made values (p_label, v);
end $$;
create function pg_temp.settings(p_mode text) returns void language plpgsql as $$
begin
  perform pg_temp.act_as((select admin_user from ids));
  perform set_config('role', 'authenticated', true);
  perform public.fin_save_proof_settings((select org from ids), pg_temp.id('bank'), p_mode, '-1001234567');
  perform set_config('role', 'none', true);
end $$;

select pg_temp.link('l_energy', 'Energia Exemplo SA', 'Energia Exemplo', '11111111000111');
select pg_temp.bill('energy', 'Energia Exemplo', 100.00, -1);

-- Rehearsal: says what it would do, writes nothing.
select pg_temp.send('reh', pg_temp.p('r1', 'Energia Exemplo SA', '100.00'));
select pg_temp.chk('rehearsal: a matching bill is reported as would settle',
  pg_temp.r('reh')->>'mode' = 'rehearsal' and pg_temp.st('reh', 'r1') = 'received' and pg_temp.note('reh', 'Energia Exemplo SA') = 'settle');
select pg_temp.chk('rehearsal: the bill stays open and nothing is stored',
  pg_temp.is_open('energy') and not exists (select 1 from public.fin_payment_proofs)
  and not exists (select 1 from public.fin_entry_events where entry_id = pg_temp.id('energy') and kind = 'settled'));
select pg_temp.chk('the notice carries the chat of the company', pg_temp.r('reh')->'notice'->>'chat_id' = '-1001234567');
select pg_temp.send('reh_seen', pg_temp.p('r1', 'Energia Exemplo SA', '100.00', p_seen => true));
select pg_temp.chk('rehearsal: a receipt already reported is not announced again', pg_temp.note('reh_seen', 'Energia Exemplo SA') = '');
select pg_temp.send('reh_two', pg_temp.p('r2', 'Energia Exemplo SA', '100.00'), pg_temp.p('r3', 'Energia Exemplo SA', '100.00', -1));
select pg_temp.chk('rehearsal: two Pix of different days never both settle one bill',
  (select count(*) from jsonb_array_elements(pg_temp.r('reh_two')->'notice'->'items') x where x->>'outcome' = 'settle') = 1);

select pg_temp.settings('live');
update public.fin_proof_settings set start_on = pg_temp.today() - 30 where organization_id = (select org from ids);

-- Exactly one bill: settled.
select pg_temp.send('a1', pg_temp.p('a1', 'Energia Exemplo SA', '100.00'));
select pg_temp.chk('live: the exact bill is settled on the Pix date in the configured bank',
  (select status = 'settled' and settled_on = pg_temp.today() and bank_account_id = pg_temp.id('bank') and amount = 100.00 and interest = 0 and discount = 0
   from public.fin_entries where id = pg_temp.id('energy')));
select pg_temp.chk('live: the history says it was automatic, with receipt, receiver and e-mail time, and no person',
  (select actor_user_id is null and (detail->>'auto')::boolean and detail->>'payee' = 'Energia Exemplo SA' and detail->>'email_at' is not null
          and (detail->>'proof')::uuid = (select id from public.fin_payment_proofs where message_id = 'a1') and (detail->>'paid')::numeric = 100.00
   from public.fin_entry_events where entry_id = pg_temp.id('energy') and kind = 'settled'));
select pg_temp.chk('live: the receipt is stored as settled, pointing at the bill',
  pg_temp.stored('a1') = 'settled' and (select entry_id = pg_temp.id('energy') from public.fin_payment_proofs where message_id = 'a1')
  and pg_temp.note('a1', 'Energia Exemplo SA') = 'settle');
select pg_temp.send('a1_again', pg_temp.p('a1', 'Energia Exemplo SA', '100.00'));
select pg_temp.chk('live: the same e-mail again is a duplicate, one settlement only, no new notice',
  pg_temp.st('a1_again', 'a1') = 'duplicate' and pg_temp.note('a1_again', 'Energia Exemplo SA') = ''
  and (select count(*) = 1 from public.fin_entry_events where entry_id = pg_temp.id('energy') and kind = 'settled'));

-- Two equal Pix.
select pg_temp.link('l_water', 'Agua Exemplo', 'Agua Exemplo');
select pg_temp.bill('water', 'Agua Exemplo', 80.00, 0);
select pg_temp.send('w', pg_temp.p('w1', 'Agua Exemplo', '80.00'), pg_temp.p('w2', 'Agua Exemplo', '80.00'));
select pg_temp.chk('two equal Pix in one batch: both in doubt, the bill stays open',
  pg_temp.stored('w1') = 'doubt/duplicate_pix' and pg_temp.stored('w2') = 'doubt/duplicate_pix' and pg_temp.is_open('water'));
select pg_temp.link('l_gas', 'Gas Exemplo', 'Gas Exemplo');
select pg_temp.bill('gas1', 'Gas Exemplo', 60.00, 0);
select pg_temp.send('g1', pg_temp.p('g1', 'Gas Exemplo', '60.00'));
select pg_temp.bill('gas2', 'Gas Exemplo', 60.00, 5);
select pg_temp.send('g2', pg_temp.p('g2', 'Gas Exemplo', '60.00'));
select pg_temp.chk('a second equal Pix in a later call is in doubt',
  pg_temp.stored('g1') = 'settled' and pg_temp.stored('g2') = 'doubt/duplicate_pix' and pg_temp.is_open('gas2'));

-- Window and values.
select pg_temp.link('l_rent', 'Aluguel Exemplo', 'Aluguel Exemplo');
select pg_temp.bill('rent_late', 'Aluguel Exemplo', 900.00, -20);
select pg_temp.bill('rent_next', 'Aluguel Exemplo', 900.00, 5);
select pg_temp.send('rent', pg_temp.p('rent1', 'Aluguel Exemplo', '900.00'));
select pg_temp.chk('a late installment and the next one with the same value: doubt, both open',
  pg_temp.stored('rent1') = 'doubt/multiple' and pg_temp.is_open('rent_late') and pg_temp.is_open('rent_next'));
select pg_temp.link('l_ins', 'Seguro Exemplo', 'Seguro Exemplo');
select pg_temp.bill('ins', 'Seguro Exemplo', 45.00, 11);
select pg_temp.link('l_alarm', 'Alarme Exemplo', 'Alarme Exemplo');
select pg_temp.bill('alarm', 'Alarme Exemplo', 45.01, 10);
select pg_temp.send('window', pg_temp.p('ins1', 'Seguro Exemplo', '45.00'), pg_temp.p('alarm1', 'Alarme Exemplo', '45.01'));
select pg_temp.chk('a bill due 11 days after the Pix: doubt, open',
  pg_temp.stored('ins1') = 'doubt/due_later' and pg_temp.is_open('ins'));
select pg_temp.chk('a bill due exactly 10 days after the Pix is settled',
  pg_temp.stored('alarm1') = 'settled' and not pg_temp.is_open('alarm'));
select pg_temp.send('diff', pg_temp.p('ins2', 'Seguro Exemplo', '45.01'));
select pg_temp.chk('a different value is in doubt', pg_temp.stored('ins2') = 'doubt/amount_mismatch' and pg_temp.is_open('ins'));
select pg_temp.link('l_empty', 'Limpeza Exemplo', 'Limpeza Exemplo');
select pg_temp.send('none', pg_temp.p('n1', 'Limpeza Exemplo', '30.00'));
select pg_temp.chk('no open bill: paid without an entry',
  pg_temp.stored('n1') = 'no_entry' and pg_temp.note('none', 'Limpeza Exemplo') = 'no_entry');

-- Who is the receiver.
select pg_temp.send('unknown', pg_temp.p('u1', 'Pessoa Desconhecida', '100.00'));
select pg_temp.chk('an unknown receiver is ignored and nothing is stored',
  pg_temp.st('unknown', 'u1') = 'ignored' and pg_temp.stored('u1') is null and pg_temp.note('unknown', 'Pessoa Desconhecida') = '');
select pg_temp.link('l_two_a', 'Joao Exemplo', 'Consultoria Exemplo');
select pg_temp.link('l_two_b', 'Joao Exemplo', 'Motorista Exemplo');
select pg_temp.bill('consult', 'Consultoria Exemplo', 200.00, 0);
select pg_temp.send('two', pg_temp.p('j1', 'Joao Exemplo', '200.00'));
select pg_temp.chk('a name linked to two suppliers is in doubt',
  pg_temp.stored('j1') = 'doubt/ambiguous_payee' and pg_temp.is_open('consult'));
select pg_temp.link('l_case', 'EMPRESA EXEMPLO LTDA', 'Empresa Exemplo Ltda.');
select pg_temp.bill('case_ok', 'Empresa Exemplo Ltda.', 10.00, 0);
select pg_temp.bill('case_other', 'Empresa Exemplo Filial', 11.00, 0);
select pg_temp.send('case', pg_temp.p('c1', 'EMPRESA EXEMPLO LTDA', '10.00'), pg_temp.p('c2', 'EMPRESA EXEMPLO LTDA', '11.00'));
select pg_temp.chk('the supplier typed with other case and punctuation is the same supplier',
  pg_temp.stored('c1') = 'settled' and not pg_temp.is_open('case_ok'));
select pg_temp.chk('a truly different supplier text is never settled', pg_temp.is_open('case_other'));
select pg_temp.link('l_cnpj', 'Provedor Exemplo Ltda', 'Provedor Exemplo', '22222222000122');
select pg_temp.bill('cnpj_bill', 'Provedor Exemplo', 99.90, 0);
select pg_temp.send('cnpj', pg_temp.p('p1', 'PROVEDOR EXEMPLO TELECOM', '99.90', p_cnpj => '22222222000122'));
select pg_temp.chk('the CNPJ finds the supplier even with another name',
  pg_temp.stored('p1') = 'settled' and not pg_temp.is_open('cnpj_bill'));

-- Only a payable typed by a person, outside the payout account.
select pg_temp.link('l_mix', 'Fornecedor Misto', 'Fornecedor Misto');
select pg_temp.bill('mix_payout_account', 'Fornecedor Misto', 70.00, 0,
  (select id from public.fin_chart_accounts where organization_id = (select org from ids) and system_key = 'payout'));
select pg_temp.bill('mix_receivable', 'Fornecedor Misto', 70.00, 0,
  (select id from public.fin_chart_accounts where organization_id = (select org from ids) and kind = 'income' and not is_group order by code limit 1), 'in');
with e as (
  insert into public.fin_entries (organization_id, direction, description, account_id, counterpart, amount, due_on, competence_on, source, source_ref)
  select org, 'out', 'Repasse teste', pg_temp.acc('4.3'), 'Fornecedor Misto', 70.00, pg_temp.today(), pg_temp.today(), 'payout', gen_random_uuid() from ids
  returning id)
insert into made select 'mix_automatic', id from e;
select pg_temp.send('mix', pg_temp.p('m1', 'Fornecedor Misto', '70.00'));
select pg_temp.chk('payout account, automatic and receivable entries are never settled',
  pg_temp.stored('m1') = 'no_entry' and pg_temp.is_open('mix_payout_account') and pg_temp.is_open('mix_receivable') and pg_temp.is_open('mix_automatic'));

-- Already settled by hand.
select pg_temp.link('l_acct', 'Contador Exemplo', 'Contador Exemplo');
select pg_temp.bill('acct_now', 'Contador Exemplo', 500.00, 0);
select pg_temp.bill('acct_next', 'Contador Exemplo', 500.00, 8);
select pg_temp.act_as((select admin_user from ids));
set local role authenticated;
select public.fin_settle_entry(pg_temp.id('acct_now'), pg_temp.today(), pg_temp.id('bank'));
reset role;
select pg_temp.send('acct', pg_temp.p('k1', 'Contador Exemplo', '500.00'));
select pg_temp.chk('a bill already settled by hand that day: doubt, next month stays open',
  pg_temp.stored('k1') = 'doubt/already_settled' and pg_temp.is_open('acct_next'));

-- Money that came back.
select pg_temp.link('l_back', 'Estorno Exemplo', 'Estorno Exemplo');
select pg_temp.bill('back', 'Estorno Exemplo', 55.00, 0);
select pg_temp.send('back', pg_temp.p('b1', 'Estorno Exemplo', '55.00'), pg_temp.p('b2', 'Estorno Exemplo', '55.00', p_kind => 'returned'));
select pg_temp.chk('a Pix returned the same day, in the same batch: doubt, open',
  pg_temp.stored('b1') = 'doubt/returned' and pg_temp.stored('b2') = 'returned' and pg_temp.is_open('back')
  and pg_temp.note('back', 'Estorno Exemplo') = 'doubt/returned');
select pg_temp.link('l_after', 'Retorno Exemplo', 'Retorno Exemplo');
select pg_temp.bill('after', 'Retorno Exemplo', 65.00, 0);
select pg_temp.send('after1', pg_temp.p('t1', 'Retorno Exemplo', '65.00'));
select pg_temp.send('after2', pg_temp.p('t2', 'Retorno Exemplo', '65.00', p_kind => 'returned'));
select pg_temp.chk('returned after the settlement: flagged, announced, and the bill is left settled',
  pg_temp.stored('t1') = 'doubt/returned_after_settle' and not pg_temp.is_open('after')
  and pg_temp.note('after2', 'Retorno Exemplo') = 'doubt/returned_after_settle');
select pg_temp.send('pend1', pg_temp.p('d1', 'Limpeza Exemplo', '31.00'));
select pg_temp.send('pend2', pg_temp.p('d2', 'Limpeza Exemplo', '31.00', p_kind => 'returned'));
select pg_temp.chk('a pending receipt whose Pix came back is flagged as returned',
  pg_temp.stored('d1') = 'doubt/returned' and pg_temp.note('pend2', 'Limpeza Exemplo') = 'doubt/returned');

-- Undone on screen stays undone.
select pg_temp.act_as((select admin_user from ids));
set local role authenticated;
select pg_temp.chk('an automatic settlement can be undone on screen',
  pg_temp.err(format('select public.fin_undo_settlement(%L, %L)', pg_temp.id('energy'), 'conta errada')) = 'ok');
reset role;
select pg_temp.send('a1_after_undo', pg_temp.p('a1', 'Energia Exemplo SA', '100.00'));
select pg_temp.chk('after the undo, the same e-mail does not settle again',
  pg_temp.st('a1_after_undo', 'a1') = 'duplicate' and pg_temp.is_open('energy'));

-- Dates.
select pg_temp.send('old', pg_temp.p('o1', 'Energia Exemplo SA', '100.00', -31));
select pg_temp.chk('live: a Pix before going live is ignored', pg_temp.st('old', 'o1') = 'ignored' and pg_temp.stored('o1') is null);
select pg_temp.link('l_future', 'Futuro Exemplo', 'Futuro Exemplo');
select pg_temp.bill('future', 'Futuro Exemplo', 12.00, 0);
select pg_temp.send('future', pg_temp.p('f1', 'Futuro Exemplo', '12.00', 1));
select pg_temp.chk('a Pix dated in the future is in doubt', pg_temp.stored('f1') = 'doubt/future_date' and pg_temp.is_open('future'));

-- A CPF in a legal name never reaches the database.
select pg_temp.link('l_mei2', 'Pintor Exemplo', 'Pintor Exemplo');
select pg_temp.send('mei', pg_temp.p('x1', 'Pintor Exemplo 12345678901', '33.00'));
select pg_temp.chk('a CPF in the receiver name is not stored',
  (select payee_name = 'Pintor Exemplo' and payee_key = 'PINTOR EXEMPLO' from public.fin_payment_proofs where message_id = 'x1'));

-- A settlement that cannot be done becomes a doubt; the request still answers.
select pg_temp.link('l_off', 'Conta Desativada Exemplo', 'Conta Desativada Exemplo');
select pg_temp.bill('off', 'Conta Desativada Exemplo', 14.00, 0, pg_temp.acc('4.9'));
update public.fin_chart_accounts set is_active = false where id = pg_temp.acc('4.9');
select pg_temp.send('off', pg_temp.p('z1', 'Conta Desativada Exemplo', '14.00'));
select pg_temp.chk('a settlement that fails is a doubt, not an error',
  pg_temp.st('off', 'z1') = 'received' and pg_temp.stored('z1') = 'doubt/settle_failed' and pg_temp.is_open('off')
  and pg_temp.note('off', 'Conta Desativada Exemplo') = 'doubt/settle_failed');
update public.fin_chart_accounts set is_active = true where id = pg_temp.acc('4.9');

-- Bad items do not stop the good ones.
select pg_temp.link('l_ok', 'Boa Exemplo', 'Boa Exemplo');
select pg_temp.bill('good', 'Boa Exemplo', 10.00, 0);
select pg_temp.send('bad',
  pg_temp.p('e1', 'Boa Exemplo', '1.5e3'), pg_temp.p('e2', 'Boa Exemplo', '0'), pg_temp.p('e3', 'Boa Exemplo', '10.001'),
  pg_temp.p('e4', 'Boa Exemplo', '10.00') || '{"amount": 10}', pg_temp.p('e5', 'Boa Exemplo', '10.00') || '{"paid_on": "2026-02-30"}',
  pg_temp.p('e6', 'Boa Exemplo', '10.00', p_cnpj => '12345678901'), pg_temp.p('e7', 'Boa Exemplo', '10.00', p_kind => 'other'),
  pg_temp.p('e8', '12345678901', '10.00'), pg_temp.p('ok1', 'Boa Exemplo', '10.00'));
select pg_temp.chk('bad amount, date, CNPJ, kind or name: invalid',
  (select count(*) = 8 from jsonb_array_elements(pg_temp.r('bad')->'results') x where x->>'status' = 'invalid'));
select pg_temp.chk('the good item of the same call is processed', pg_temp.stored('ok1') = 'settled');
select pg_temp.chk('the answer to the key carries only the e-mail id and the status',
  (select bool_and(x - 'message_id' - 'status' = '{}'::jsonb) from calls c, jsonb_array_elements(c.r->'results') x)
  and (select bool_and(c.r - 'mode' - 'results' - 'notice' - 'questions' - 'error' - 'fingerprints' - 'ask_from' = '{}'::jsonb) from calls c));

-- Payload shape.
select pg_temp.raw('no_list', pg_temp.key_a(), '{"proofs": "x"}');
select pg_temp.raw('empty_list', pg_temp.key_a(), '{"proofs": []}');
select pg_temp.raw('too_many', pg_temp.key_a(), jsonb_build_object('proofs', (select jsonb_agg(pg_temp.p('q' || i, 'Ninguem', '1.00')) from generate_series(1, 51) i)));
select pg_temp.raw('not_object', pg_temp.key_a(), '[]');
select pg_temp.chk('a payload that is not a list of 1 to 50 receipts is refused',
  (select count(*) = 4 from calls where label in ('no_list', 'empty_list', 'too_many', 'not_object') and r->>'error' = 'invalid_payload'));

-- The key.
select pg_temp.raw('wrong_key', 'ck_live_nothing_00000000000000000000', jsonb_build_object('proofs', jsonb_build_array(pg_temp.p('y1', 'Boa Exemplo', '10.00'))));
select pg_temp.raw('revoked', 'ck_live_revoked_a_key_0000000000000', jsonb_build_object('proofs', jsonb_build_array(pg_temp.p('y2', 'Boa Exemplo', '10.00'))));
select pg_temp.raw('leads', 'ck_live_leads_a_key_000000000000000', jsonb_build_object('proofs', jsonb_build_array(pg_temp.p('y3', 'Boa Exemplo', '10.00'))));
select pg_temp.fingerprints('fp_leads', 'ck_live_leads_a_key_000000000000000');
select pg_temp.chk('revoked or unknown key: invalid_api_key',
  pg_temp.r('wrong_key')->>'error' = 'invalid_api_key' and pg_temp.r('revoked')->>'error' = 'invalid_api_key');
select pg_temp.chk('a leads key: insufficient_scope',
  pg_temp.r('leads')->>'error' = 'insufficient_scope' and pg_temp.r('fp_leads')->>'error' = 'insufficient_scope');
select pg_temp.fingerprints('limit1', 'ck_live_limited_a_key_0000000000000');
select pg_temp.fingerprints('limit2', 'ck_live_limited_a_key_0000000000000');
select pg_temp.chk('the key has a rate limit', pg_temp.r('limit1')->'fingerprints' is not null and pg_temp.r('limit2')->>'error' = 'rate_limited');

-- Company B: not configured, module off, and never reaching company A.
select pg_temp.raw('b_unset', pg_temp.key_b(), jsonb_build_object('proofs', jsonb_build_array(pg_temp.p('bb1', 'Boa Exemplo', '10.00'))));
select pg_temp.fingerprints('b_unset_fp', pg_temp.key_b());
select pg_temp.chk('a company that did not configure it: not_configured',
  pg_temp.r('b_unset')->>'error' = 'not_configured' and pg_temp.r('b_unset_fp')->>'error' = 'not_configured');
update public.organization_modules set enabled = false where organization_id = (select org_b from ids) and module_key = 'financeiro';
select pg_temp.fingerprints('b_off', pg_temp.key_b());
select pg_temp.chk('finance module off: module_disabled', pg_temp.r('b_off')->>'error' = 'module_disabled');
update public.organization_modules set enabled = true where organization_id = (select org_b from ids) and module_key = 'financeiro';
select pg_temp.act_as((select admin_b from ids));
set local role authenticated;
select public.fin_save_proof_settings((select org_b from ids), pg_temp.id('bank_b'), 'live', '-1009999999');
select public.fin_save_payee_link((select org_b from ids), null, 'Fornecedor So Da B', null, 'Fornecedor So Da B', true);
reset role;
select pg_temp.raw('b_cross', pg_temp.key_b(), jsonb_build_object('proofs', jsonb_build_array(pg_temp.p('bb2', 'Agua Exemplo', '80.00'))));
select pg_temp.chk('a key of company B with a receiver and value of company A: ignored, A untouched',
  pg_temp.st('b_cross', 'bb2') = 'ignored' and pg_temp.is_open('water')
  and not exists (select 1 from public.fin_payment_proofs where organization_id = (select org_b from ids)));
select pg_temp.fingerprints('fp_a', pg_temp.key_a());
select pg_temp.fingerprints('fp_b', pg_temp.key_b());
select pg_temp.chk('fingerprints: SHA-256 of the name and of the CNPJ of the active receivers',
  pg_temp.r('fp_a')->'fingerprints' ? encode(extensions.digest('name:ENERGIA EXEMPLO SA', 'sha256'), 'hex')
  and pg_temp.r('fp_a')->'fingerprints' ? encode(extensions.digest('cnpj:11111111000111', 'sha256'), 'hex')
  and not pg_temp.r('fp_a')->'fingerprints' ? encode(extensions.digest('name:MARIA EXEMPLO', 'sha256'), 'hex'));
select pg_temp.chk('fingerprints of one company never include another',
  jsonb_array_length(pg_temp.r('fp_b')->'fingerprints') = 1
  and pg_temp.r('fp_b')->'fingerprints' ? encode(extensions.digest('name:FORNECEDOR SO DA B', 'sha256'), 'hex')
  and not pg_temp.r('fp_a')->'fingerprints' ? encode(extensions.digest('name:FORNECEDOR SO DA B', 'sha256'), 'hex'));
update public.fin_bank_accounts set is_active = false where id = pg_temp.id('bank_b');
select pg_temp.fingerprints('b_bank_off', pg_temp.key_b());
select pg_temp.chk('a deactivated bank account: not_configured', pg_temp.r('b_bank_off')->>'error' = 'not_configured');

-- Only the server reaches the entrances; nobody reaches the private functions.
select pg_temp.chk('the app and anon cannot call the key entrances',
  (select bool_and(not has_function_privilege(u, f, 'execute'))
   from unnest(array['anon', 'authenticated']) u,
        unnest(array['public.api_ingest_payment_proofs(text,jsonb)', 'public.api_payee_fingerprints(text)']) f)
  and has_function_privilege('service_role', 'public.api_ingest_payment_proofs(text,jsonb)', 'execute')
  and has_function_privilege('service_role', 'public.api_payee_fingerprints(text)', 'execute'));
select pg_temp.chk('the app cannot call the private rule or settlement',
  (select bool_and(not has_function_privilege(u, p.oid, 'execute'))
   from unnest(array['anon', 'authenticated']) u, pg_proc p
   where p.pronamespace = 'private'::regnamespace and (p.proname like 'fin\_proof%' or p.proname = 'fin_settle_by_proof')));

---------------------------------------------------------------------------------------------------------------------
-- Task 3: a signed-in person approves or dismisses what was left in doubt.
---------------------------------------------------------------------------------------------------------------------
select pg_temp.settings('live');  -- keeps the backdated start
create function pg_temp.proof(p_msg text) returns uuid language sql security definer as $$
  select id from public.fin_payment_proofs where organization_id = (select org from ids) and message_id = p_msg
$$;
grant execute on function pg_temp.proof(text) to authenticated;
create function pg_temp.approve(p_msg text, p_entry uuid) returns text language sql as $$
  select pg_temp.err(format('select public.fin_approve_proof(%L, %L)', pg_temp.proof(p_msg), p_entry))
$$;
create function pg_temp.dismiss(p_msg text) returns text language sql as $$
  select pg_temp.err(format('select public.fin_dismiss_proof(%L)', pg_temp.proof(p_msg)))
$$;
grant execute on function pg_temp.approve(text, uuid), pg_temp.dismiss(text) to authenticated;

select pg_temp.bill('returned_bill', 'Limpeza Exemplo', 31.00, 0);
select pg_temp.act_as((select admin_b from ids));
set local role authenticated;
select public.fin_setup((select org_b from ids));
insert into made select 'water_b', public.fin_create_entry((select org_b from ids), 'out', 'Conta da B',
  (select id from public.fin_chart_accounts where organization_id = (select org_b from ids) and code = '4.3'),
  null, 'Agua Exemplo', null, 80.00, current_date, null, 1, null, null);
select pg_temp.chk('manager of another company cannot approve or dismiss',
  pg_temp.approve('w1', pg_temp.id('water')) = 'not_authorized' and pg_temp.dismiss('w1') = 'not_authorized');
reset role;

select pg_temp.act_as((select v1 from ids));
set local role authenticated;
select pg_temp.chk('seller cannot approve or dismiss',
  pg_temp.approve('w1', pg_temp.id('water')) = 'not_authorized' and pg_temp.dismiss('w1') = 'not_authorized');
reset role;

select pg_temp.act_as((select fin_user from ids));
set local role authenticated;
select pg_temp.chk('a receipt that does not exist: not_authorized',
  pg_temp.err(format('select public.fin_approve_proof(%L, %L)', gen_random_uuid(), pg_temp.id('water'))) = 'not_authorized');
select pg_temp.chk('approval refuses a bill of another company',
  pg_temp.approve('w1', pg_temp.id('water_b')) = 'fin_entry_invalid');
select pg_temp.chk('approval refuses a bill of another value', pg_temp.approve('ins2', pg_temp.id('ins')) = 'fin_entry_invalid');
select pg_temp.chk('approval refuses payout account, automatic and receivable entries',
  pg_temp.approve('m1', pg_temp.id('mix_payout_account')) = 'fin_entry_invalid'
  and pg_temp.approve('m1', pg_temp.id('mix_automatic')) = 'fin_entry_invalid'
  and pg_temp.approve('m1', pg_temp.id('mix_receivable')) = 'fin_entry_invalid');
select pg_temp.chk('a person approves a doubt', pg_temp.approve('w1', pg_temp.id('water')) = 'ok');
select pg_temp.chk('the bill is settled on the Pix date in the configured bank, by that person',
  (select status = 'settled' and settled_on = pg_temp.today() and bank_account_id = pg_temp.id('bank') from public.fin_entries where id = pg_temp.id('water'))
  and (select actor_user_id = (select fin_user from ids) and detail->>'auto' is null from public.fin_entry_events where entry_id = pg_temp.id('water') and kind = 'settled'));
select pg_temp.chk('the receipt is approved, pointing at the bill and at who did it',
  (select status = 'approved' and entry_id = pg_temp.id('water') and resolved_by = (select fin_user from ids) and resolved_at is not null
   from public.fin_payment_proofs where message_id = 'w1'));
select pg_temp.chk('the same receipt cannot be approved twice, nor dismissed after',
  pg_temp.approve('w1', pg_temp.id('water')) = 'fin_proof_not_pending' and pg_temp.dismiss('w1') = 'fin_proof_not_pending');
select public.fin_settle_entry(pg_temp.id('rent_late'), current_date, pg_temp.id('bank'));
select pg_temp.chk('approval after the bill was settled by hand: fin_entry_not_open',
  pg_temp.approve('rent1', pg_temp.id('rent_late')) = 'fin_entry_not_open');
select pg_temp.chk('the person picks which of the two bills', pg_temp.approve('rent1', pg_temp.id('rent_next')) = 'ok');
select pg_temp.chk('money that came back cannot be settled from the list',
  pg_temp.approve('d1', pg_temp.id('returned_bill')) = 'fin_proof_not_pending'
  and pg_temp.approve('t1', pg_temp.id('after')) = 'fin_proof_not_pending'
  and pg_temp.approve('b2', pg_temp.id('back')) = 'fin_proof_not_pending'
  and pg_temp.dismiss('b2') = 'fin_proof_not_pending');
select pg_temp.chk('a doubt, no entry or money back can be dismissed', pg_temp.dismiss('n1') = 'ok' and pg_temp.dismiss('t1') = 'ok');
-- a separate statement: a query does not see what a function of the same query wrote
select pg_temp.chk('the dismissed receipt stays recorded, with who and when',
  (select status = 'dismissed' and resolved_by = (select fin_user from ids) and resolved_at is not null from public.fin_payment_proofs where message_id = 'n1'));
select pg_temp.chk('a dismissed receipt cannot be approved', pg_temp.approve('n1', pg_temp.id('good')) = 'fin_proof_not_pending');
reset role;
select pg_temp.chk('anon cannot approve or dismiss',
  not has_function_privilege('anon', 'public.fin_approve_proof(uuid,uuid)', 'execute')
  and not has_function_privilege('anon', 'public.fin_dismiss_proof(uuid)', 'execute'));

---------------------------------------------------------------------------------------------------------------------
-- Review of Phase 1: hand settlements with another date, money back on a later day, a key that only sends receipts.
---------------------------------------------------------------------------------------------------------------------
-- A person gives the payment a date p_day days from today on the entries screen.
create function pg_temp.hand(p_label text, p_day int) returns void language plpgsql as $$
begin
  perform pg_temp.act_as((select admin_user from ids));
  perform set_config('role', 'authenticated', true);
  perform public.fin_settle_entry(pg_temp.id(p_label), pg_temp.today() + p_day, pg_temp.id('bank'));
  perform set_config('role', 'none', true);
end $$;
create function pg_temp.undo(p_label text) returns void language plpgsql as $$
begin
  perform pg_temp.act_as((select admin_user from ids));
  perform set_config('role', 'authenticated', true);
  perform public.fin_undo_settlement(pg_temp.id(p_label), 'conta errada');
  perform set_config('role', 'none', true);
end $$;

select pg_temp.link('l_week', 'Semanal Exemplo', 'Semanal Exemplo');
select pg_temp.bill('week_now', 'Semanal Exemplo', 250.00, -3);
select pg_temp.bill('week_next', 'Semanal Exemplo', 250.00, 4);
select pg_temp.hand('week_now', 0);
select pg_temp.send('week', pg_temp.p('s1', 'Semanal Exemplo', '250.00', -1));
select pg_temp.chk('settled by hand the day after the Pix: doubt, the next bill stays open',
  pg_temp.stored('s1') = 'doubt/already_settled' and pg_temp.is_open('week_next'));

select pg_temp.bill('late_done', 'Atrasado Exemplo', 120.00, -12);
select pg_temp.bill('late_next', 'Atrasado Exemplo', 120.00, 2);
select pg_temp.hand('late_done', -6);
select pg_temp.link('l_late', 'Atrasado Exemplo', 'Atrasado Exemplo');
select pg_temp.send('late', pg_temp.p('s2', 'Atrasado Exemplo', '120.00', -8));
select pg_temp.chk('receiver registered after the Pix was already settled by hand: doubt',
  pg_temp.stored('s2') = 'doubt/already_settled' and pg_temp.is_open('late_next'));

select pg_temp.link('l_before', 'Antes Exemplo', 'Antes Exemplo');
select pg_temp.bill('before_done', 'Antes Exemplo', 130.00, -4);
select pg_temp.bill('before_next', 'Antes Exemplo', 130.00, 3);
select pg_temp.hand('before_done', -4);
select pg_temp.send('before', pg_temp.p('s3', 'Antes Exemplo', '130.00'));
select pg_temp.chk('settled by hand with a date a few days before the Pix: doubt',
  pg_temp.stored('s3') = 'doubt/already_settled' and pg_temp.is_open('before_next'));

select pg_temp.link('l_month', 'Mensal Exemplo', 'Mensal Exemplo');
select pg_temp.bill('month_last', 'Mensal Exemplo', 140.00, -30);
select pg_temp.hand('month_last', -30);
select pg_temp.bill('month_now', 'Mensal Exemplo', 140.00, 0);
select pg_temp.send('month', pg_temp.p('s4', 'Mensal Exemplo', '140.00'));
select pg_temp.chk('last month settled by hand does not block this month',
  pg_temp.stored('s4') = 'settled' and not pg_temp.is_open('month_now'));

select pg_temp.link('l_fort', 'Quinzena Exemplo', 'Quinzena Exemplo');
select pg_temp.bill('fort_one', 'Quinzena Exemplo', 150.00, -7);
select pg_temp.send('fort1', pg_temp.p('s5', 'Quinzena Exemplo', '150.00', -7));
select pg_temp.bill('fort_two', 'Quinzena Exemplo', 150.00, 0);
select pg_temp.send('fort2', pg_temp.p('s6', 'Quinzena Exemplo', '150.00'));
select pg_temp.chk('last week settled by the receipt itself does not block this week',
  pg_temp.stored('s5') = 'settled' and pg_temp.stored('s6') = 'settled' and not pg_temp.is_open('fort_two'));

select pg_temp.link('l_redo', 'Refeito Exemplo', 'Refeito Exemplo');
select pg_temp.bill('redo_one', 'Refeito Exemplo', 160.00, -2);
select pg_temp.send('redo1', pg_temp.p('s7', 'Refeito Exemplo', '160.00', -2));
select pg_temp.undo('redo_one');
select pg_temp.hand('redo_one', 0);
select pg_temp.bill('redo_two', 'Refeito Exemplo', 160.00, 3);
select pg_temp.send('redo2', pg_temp.p('s8', 'Refeito Exemplo', '160.00'));
select pg_temp.chk('a bill undone and then settled by hand counts as settled by hand',
  pg_temp.stored('s8') = 'doubt/already_settled' and pg_temp.is_open('redo_two'));

-- Money back on a later day.
select pg_temp.link('l_slow', 'Devolve Depois', 'Devolve Depois');
select pg_temp.bill('slow', 'Devolve Depois', 170.00, 0);
select pg_temp.send('slow1', pg_temp.p('v1', 'Devolve Depois', '170.00', -3));
select pg_temp.send('slow2', pg_temp.p('v2', 'Devolve Depois', '170.00', p_kind => 'returned'));
select pg_temp.chk('returned days after the settlement: flagged and announced',
  pg_temp.stored('v1') = 'doubt/returned_after_settle' and pg_temp.note('slow2', 'Devolve Depois') = 'doubt/returned_after_settle');
select pg_temp.link('l_slow2', 'Devolve Junto', 'Devolve Junto');
select pg_temp.bill('slow_batch', 'Devolve Junto', 180.00, 0);
select pg_temp.send('slow3', pg_temp.p('v3', 'Devolve Junto', '180.00', -2), pg_temp.p('v4', 'Devolve Junto', '180.00', p_kind => 'returned'));
select pg_temp.chk('sent and returned on different days in the same call: doubt, open',
  pg_temp.stored('v3') = 'doubt/returned' and pg_temp.is_open('slow_batch'));
select pg_temp.link('l_old_back', 'Volta Antiga', 'Volta Antiga');
select pg_temp.send('oldback1', pg_temp.p('v5', 'Volta Antiga', '190.00', -3, p_kind => 'returned'));
select pg_temp.bill('old_back', 'Volta Antiga', 190.00, 0);
select pg_temp.send('oldback2', pg_temp.p('v6', 'Volta Antiga', '190.00'));
select pg_temp.chk('money that came back before this Pix does not block it', pg_temp.stored('v6') = 'settled');
select pg_temp.link('l_far', 'Volta Distante', 'Volta Distante');
select pg_temp.bill('far', 'Volta Distante', 195.00, -9);
select pg_temp.send('far1', pg_temp.p('v7', 'Volta Distante', '195.00', -9));
select pg_temp.send('far2', pg_temp.p('v8', 'Volta Distante', '195.00', p_kind => 'returned'));
select pg_temp.chk('a return more than 7 days after the Pix is not matched to it', pg_temp.stored('v7') = 'settled');

select pg_temp.act_as((select admin_user from ids));
set local role authenticated;
select pg_temp.chk('the receipts scope never comes together with another',
  pg_temp.err(format('select public.create_api_key(%L, %L, array[%L, %L])', (select org from ids), 'mista', 'leads.write', 'proofs.write')) = 'invalid_api_key_scopes');
reset role;
select pg_temp.chk('not even written directly',
  pg_temp.err(format('insert into public.api_keys (organization_id, name, prefix, key_hash, scopes) values (%L, %L, %L, %L, array[%L, %L])',
    (select org from ids), 'mista', 'ck_live_x', repeat('a', 64), 'contracts.write', 'proofs.write')) like '%api_keys_scopes_check%');

---------------------------------------------------------------------------------------------------------------------
-- A notice that does not arrive must be visible (the notice is how the owner learns of every settlement).
---------------------------------------------------------------------------------------------------------------------
create function pg_temp.failed(p_org uuid) returns boolean language sql as $$
  select notice_failed_at is not null from public.fin_proof_settings where organization_id = p_org
$$;
select pg_temp.act_as((select admin_user from ids));
set local role authenticated;
select pg_temp.chk('live needs a Telegram group',
  pg_temp.err(format('select public.fin_save_proof_settings(%L, %L, %L, null)', (select org from ids), pg_temp.id('bank'), 'live')) = 'fin_proof_chat_required');
reset role;
select public.api_note_proof_notice(pg_temp.key_a(), false);
select pg_temp.chk('a notice that failed is remembered, for that company only',
  pg_temp.failed((select org from ids)) and not pg_temp.failed((select org_b from ids)));
select public.api_note_proof_notice(pg_temp.key_a(), true);
select pg_temp.chk('the next notice that arrives clears it', not pg_temp.failed((select org from ids)));
select public.api_note_proof_notice(pg_temp.key_a(), false);
select pg_temp.settings('rehearsal');
select pg_temp.chk('saving the settings again clears it', not pg_temp.failed((select org from ids)));
select public.api_note_proof_notice('ck_live_nada', false);
select pg_temp.chk('an unknown key records nothing', not pg_temp.failed((select org from ids)) and not pg_temp.failed((select org_b from ids)));
select pg_temp.chk('only the server records how a notice went',
  not has_function_privilege('authenticated', 'public.api_note_proof_notice(text,boolean)', 'execute')
  and not has_function_privilege('anon', 'public.api_note_proof_notice(text,boolean)', 'execute')
  and has_function_privilege('service_role', 'public.api_note_proof_notice(text,boolean)', 'execute'));

---------------------------------------------------------------------------------------------------------------------
-- Questions on Telegram: what the system cannot decide is asked; only the owner's private chat answers.
---------------------------------------------------------------------------------------------------------------------
create function pg_temp.settings_chat(p_mode text, p_chat text) returns void language plpgsql as $$
begin
  perform pg_temp.act_as((select admin_user from ids));
  perform set_config('role', 'authenticated', true);
  perform public.fin_save_proof_settings((select org from ids), pg_temp.id('bank'), p_mode, p_chat);
  perform set_config('role', 'none', true);
end $$;
create function pg_temp.asking(p_on boolean) returns text language plpgsql as $$
declare v text;
begin
  perform pg_temp.act_as((select admin_user from ids));
  perform set_config('role', 'authenticated', true);
  v := pg_temp.err(format('select public.fin_set_proof_asking(%L, %L)', (select org from ids), p_on));
  perform set_config('role', 'none', true);
  return v;
end $$;
create function pg_temp.q_of(p_label text, p_payee text) returns jsonb language sql as $$
  select x from jsonb_array_elements(coalesce(pg_temp.r(p_label)->'questions', '[]'::jsonb)) x where x->>'payee' = p_payee limit 1
$$;
create function pg_temp.pid(p_msg text) returns uuid language sql as $$
  select id from public.fin_payment_proofs where organization_id = (select org from ids) and message_id = p_msg
$$;
-- Answers as the server does after checking Telegram's secret.
create function pg_temp.tap(p_label text, p_msg text, p_action text, p_index int default null, p_text text default null,
                            p_chat text default '123456789', p_message bigint default null) returns void language plpgsql as $$
declare v jsonb; v_proof uuid := pg_temp.pid(p_msg);
begin
  perform set_config('request.jwt.claims', '', true);
  perform set_config('role', 'service_role', true);
  v := public.api_answer_proof(p_chat, v_proof, p_action, p_index, p_text, p_message);
  perform set_config('role', 'none', true);
  insert into calls values (p_label, v);
end $$;
create function pg_temp.res(p_label text) returns text language sql as $$ select pg_temp.r(p_label)->>'result' $$;
-- The index of an option by its text, as the person would tap it.
create function pg_temp.idx(p_label text, p_list text, p_like text) returns int language sql as $$
  select (o.ord - 1)::int from jsonb_array_elements(pg_temp.r(p_label)->p_list) with ordinality o(x, ord)
  where coalesce(o.x->>'description', o.x #>> '{}') like p_like limit 1
$$;
create function pg_temp.entry_of(p_msg text) returns public.fin_entries language sql as $$
  select e.* from public.fin_entries e join public.fin_payment_proofs f on f.entry_id = e.id
  where f.organization_id = (select org from ids) and f.message_id = p_msg
$$;
create function pg_temp.links_of(p_payee text) returns text language sql as $$
  select coalesce(string_agg(counterpart, ',' order by counterpart), '') from public.fin_payee_links
  where organization_id = (select org from ids) and payee_name = p_payee and is_active
$$;

grant select, insert on calls to service_role;

select pg_temp.settings_chat('rehearsal', '-1001234567');
select pg_temp.send('tg_off', pg_temp.p('tg_q0', 'Desconhecido Antes', '11.00'));
select pg_temp.fingerprints('tg_off_fp', pg_temp.key_a());
select pg_temp.chk('asking is off until turned on: unknown receivers stay ignored and are not asked for',
  pg_temp.st('tg_off', 'tg_q0') = 'ignored' and pg_temp.r('tg_off_fp')->>'ask_from' is null and pg_temp.q_of('tg_off', 'Desconhecido Antes') is null);
select pg_temp.chk('questions need a private chat, not a group', pg_temp.asking(true) = 'fin_proof_private_chat_required');
select pg_temp.settings_chat('rehearsal', '123456789');
select pg_temp.chk('the administrator turns questions on', pg_temp.asking(true) = 'ok');
select pg_temp.fingerprints('tg_on_fp', pg_temp.key_a());
select pg_temp.chk('the program learns from which day to send unknown receivers',
  pg_temp.r('tg_on_fp')->>'ask_from' = pg_temp.today()::text);
select pg_temp.act_as((select fin_user from ids));
set local role authenticated;
select pg_temp.chk('a finance user cannot turn questions on or off',
  pg_temp.err(format('select public.fin_set_proof_asking(%L, false)', (select org from ids))) = 'not_authorized');
reset role;
select pg_temp.chk('only the server answers and records a question',
  not has_function_privilege('authenticated', 'public.api_answer_proof(text,uuid,text,integer,text,bigint)', 'execute')
  and not has_function_privilege('anon', 'public.api_answer_proof(text,uuid,text,integer,text,bigint)', 'execute')
  and has_function_privilege('service_role', 'public.api_answer_proof(text,uuid,text,integer,text,bigint)', 'execute')
  and not has_function_privilege('authenticated', 'public.api_note_proof_question(text,uuid,bigint)', 'execute')
  and not has_function_privilege('anon', 'public.api_note_proof_question(text,uuid,bigint)', 'execute'));

-- Rehearsal: asks and registers, moves no money.
select pg_temp.bill('tg_t_clean', 'Limpeza Teste', 121.00, 2);
select pg_temp.send('tg_q1', pg_temp.p('tg_q1', 'Maria Nova', '121.00'));
select pg_temp.chk('an unknown receiver is asked about, even in rehearsal',
  pg_temp.st('tg_q1', 'tg_q1') = 'received' and pg_temp.stored('tg_q1') = 'asking/unknown_payee'
  and pg_temp.q_of('tg_q1', 'Maria Nova')->>'step' = 'company' and pg_temp.q_of('tg_q1', 'Maria Nova')->>'amount' = '121.00'
  and pg_temp.note('tg_q1', 'Maria Nova') = '');
select pg_temp.send('tg_q1_old', pg_temp.p('tg_q2', 'Pix Velho', '12.00', -1));
select pg_temp.chk('a Pix from before questions were turned on is not asked about', pg_temp.st('tg_q1_old', 'tg_q2') = 'ignored');
select pg_temp.send('tg_q1_again', pg_temp.p('tg_q1', 'Maria Nova', '121.00'));
select pg_temp.chk('a question that was not delivered goes again', pg_temp.q_of('tg_q1_again', 'Maria Nova') is not null);
select public.api_note_proof_question('123456789', pg_temp.pid('tg_q1'), 501);
select pg_temp.send('tg_q1_third', pg_temp.p('tg_q1', 'Maria Nova', '121.00'));
select pg_temp.chk('a delivered question is not sent again', pg_temp.q_of('tg_q1_third', 'Maria Nova') is null);
select pg_temp.tap('tg_other_chat', 'tg_q1', 'company', p_chat => '987654321');
select pg_temp.tap('tg_step_wrong', 'tg_q1', 'account', 0);
select pg_temp.chk('another chat, or a button of another step, changes nothing',
  pg_temp.res('tg_other_chat') = 'gone' and pg_temp.res('tg_step_wrong') = 'gone' and pg_temp.stored('tg_q1') = 'asking/unknown_payee');
select pg_temp.tap('tg_yes1', 'tg_q1', 'company');
select pg_temp.chk('company: the open bills of that value are offered',
  pg_temp.res('tg_yes1') = 'bill' and pg_temp.idx('tg_yes1', 'bills', 'Conta tg_t_clean') is not null);
select pg_temp.tap('tg_pick1', 'tg_q1', 'bill', pg_temp.idx('tg_yes1', 'bills', 'Conta tg_t_clean'));
select pg_temp.chk('rehearsal: says it would settle, leaves the bill open and registers the receiver',
  pg_temp.res('tg_pick1') = 'settled' and (pg_temp.r('tg_pick1')->>'rehearsal')::boolean and pg_temp.is_open('tg_t_clean')
  and pg_temp.stored('tg_q1') = 'rehearsed/unknown_payee' and pg_temp.links_of('Maria Nova') = 'Limpeza Teste');
select pg_temp.tap('tg_pick_twice', 'tg_q1', 'bill', 0);
select pg_temp.chk('the same question is answered once', pg_temp.res('tg_pick_twice') = 'gone');

select pg_temp.send('tg_q3', pg_temp.p('tg_q3', 'Joao Pessoal', '13.00'));
select pg_temp.tap('tg_no3', 'tg_q3', 'personal');
select pg_temp.chk('personal: set aside, without name, value or document',
  pg_temp.res('tg_no3') = 'personal'
  and (select status = 'personal' and payee_name is null and payee_key is null and amount is null and cnpj is null
       from public.fin_payment_proofs where id = pg_temp.pid('tg_q3'))
  and pg_temp.links_of('Joao Pessoal') = '');
select pg_temp.send('tg_q3_again', pg_temp.p('tg_q3', 'Joao Pessoal', '13.00'));
select pg_temp.chk('and the same receipt is never asked again', pg_temp.st('tg_q3_again', 'tg_q3') = 'duplicate');

-- "É pessoal" tapped by mistake: the mark is removed and the same receipt is read and asked again.
create or replace function pg_temp.undo(p_label text, p_proof uuid, p_chat text default '123456789') returns void language plpgsql as $f$
begin
  perform set_config('role', 'service_role', true);
  insert into calls select p_label, public.api_undo_personal(p_chat, p_proof);
  perform set_config('role', 'none', true);
end $f$;
insert into made select 'undo_q3', pg_temp.pid('tg_q3');
select pg_temp.undo('tg_undo_chat', pg_temp.id('undo_q3'), '987654321');
select pg_temp.undo('tg_undo_other', pg_temp.pid('tg_q1'));
select pg_temp.chk('undo: another chat, or a receipt not set aside as personal, changes nothing',
  pg_temp.res('tg_undo_chat') = 'gone' and pg_temp.res('tg_undo_other') = 'gone'
  and pg_temp.stored('tg_q1') = 'rehearsed/unknown_payee' and exists (select 1 from public.fin_payment_proofs where id = pg_temp.id('undo_q3')));
select pg_temp.undo('tg_undo3', pg_temp.id('undo_q3'));
select pg_temp.chk('undo: the personal mark is removed',
  pg_temp.res('tg_undo3') = 'undone' and not exists (select 1 from public.fin_payment_proofs where id = pg_temp.id('undo_q3')));
select pg_temp.undo('tg_undo3_twice', pg_temp.id('undo_q3'));
select pg_temp.chk('undo: tapping it again finds nothing', pg_temp.res('tg_undo3_twice') = 'gone');
select pg_temp.send('tg_q3_back', pg_temp.p('tg_q3', 'Joao Pessoal', '13.00'));
select pg_temp.chk('undo: the next reading of the same receipt asks again',
  pg_temp.st('tg_q3_back', 'tg_q3') = 'received' and pg_temp.stored('tg_q3') = 'asking/unknown_payee'
  and pg_temp.q_of('tg_q3_back', 'Joao Pessoal') is not null);
select pg_temp.send('tg_u4', pg_temp.p('tg_u4', 'Ana Pessoal', '614.14'));
select pg_temp.tap('tg_u4_no', 'tg_u4', 'personal');
update public.fin_payment_proofs set paid_on = paid_on - 14 where message_id = 'tg_u4';
select pg_temp.undo('tg_u4_undo', pg_temp.pid('tg_u4'));
select pg_temp.chk('undo: a Pix the program no longer reads is not removed',
  pg_temp.res('tg_u4_undo') = 'undo_old' and pg_temp.pid('tg_u4') is not null);
select pg_temp.send('tg_u5', pg_temp.p('tg_u5', 'Rui Pessoal', '615.15'));
select pg_temp.tap('tg_u5_no', 'tg_u5', 'personal');
update public.fin_proof_settings set ask_from = ask_from + 1;
select pg_temp.undo('tg_u5_undo', pg_temp.pid('tg_u5'));
select pg_temp.chk('undo: a Pix from before the questions were turned on again is not removed',
  pg_temp.res('tg_u5_undo') = 'undo_old' and pg_temp.pid('tg_u5') is not null);
update public.fin_proof_settings set ask_from = ask_from - 1;
update public.organization_modules set enabled = false where organization_id = (select org from ids) and module_key = 'financeiro';
select pg_temp.undo('tg_u5_off', pg_temp.pid('tg_u5'));
select pg_temp.chk('undo: with the finance module off the mark is kept, to be undone later',
  pg_temp.res('tg_u5_off') = 'blocked' and pg_temp.pid('tg_u5') is not null);
update public.organization_modules set enabled = true where organization_id = (select org from ids) and module_key = 'financeiro';
select pg_temp.chk('undo: only the server may call it',
  not has_function_privilege('authenticated', 'public.api_undo_personal(text,uuid)', 'execute')
  and not has_function_privilege('anon', 'public.api_undo_personal(text,uuid)', 'execute'));

-- Live.
select pg_temp.settings_chat('live', '123456789');
select pg_temp.bill('tg_t_live', 'Fornecedor Vivo', 131.00, 3);
select pg_temp.send('tg_q4', pg_temp.p('tg_q4', 'Vivo Pix', '131.00', p_cnpj => '98765432000198'));
select pg_temp.tap('tg_yes4', 'tg_q4', 'company');
select pg_temp.tap('tg_pick4', 'tg_q4', 'bill', pg_temp.idx('tg_yes4', 'bills', 'Conta tg_t_live'));
select pg_temp.chk('live: the chosen bill is settled on the Pix date and the receiver registered with its supplier',
  pg_temp.res('tg_pick4') = 'settled' and not (pg_temp.r('tg_pick4')->>'rehearsal')::boolean
  and (select status = 'settled' and settled_on = pg_temp.today() and bank_account_id = pg_temp.id('bank')
       from public.fin_entries where id = pg_temp.id('tg_t_live'))
  and pg_temp.stored('tg_q4') = 'approved/unknown_payee' and pg_temp.links_of('Vivo Pix') = 'Fornecedor Vivo'
  and exists (select 1 from public.fin_entry_events where entry_id = pg_temp.id('tg_t_live') and kind = 'settled' and detail->>'via' = 'telegram'));

select pg_temp.send('tg_q5', pg_temp.p('tg_q5', 'Loja Nova', '85.37'));
select pg_temp.tap('tg_yes5', 'tg_q5', 'company');
select pg_temp.chk('no bill of that value: up to four expense accounts are offered',
  pg_temp.res('tg_yes5') = 'account' and jsonb_array_length(pg_temp.r('tg_yes5')->'accounts') between 1 and 4);
select pg_temp.tap('tg_acc5', 'tg_q5', 'account', 0);
select pg_temp.chk('the tapped account creates a paid entry of that value and date',
  pg_temp.res('tg_acc5') = 'created'
  and (select e.status = 'settled' and e.direction = 'out' and e.source = 'manual' and e.amount = 85.37 and e.settled_on = pg_temp.today()
              and e.due_on = pg_temp.today() and e.bank_account_id = pg_temp.id('bank') and e.branch_id is null
              and e.counterpart = 'Loja Nova' and e.description = 'Pix para Loja Nova'
              and a.name = pg_temp.r('tg_yes5')->'accounts'->>0
       from pg_temp.entry_of('tg_q5') e join public.fin_chart_accounts a on a.id = e.account_id)
  and pg_temp.links_of('Loja Nova') = 'Loja Nova');

select pg_temp.bill('tg_t_none', 'Outro Fornecedor', 86.41, 3);
select pg_temp.send('tg_q6', pg_temp.p('tg_q6', 'Nenhuma Dessas', '86.41'));
select pg_temp.tap('tg_yes6', 'tg_q6', 'company');
select pg_temp.tap('tg_none6', 'tg_q6', 'none');
select pg_temp.tap('tg_other6', 'tg_q6', 'other');
select pg_temp.chk('"none of these" goes to the accounts, and "other" asks for the words',
  pg_temp.res('tg_yes6') = 'bill' and pg_temp.res('tg_none6') = 'account' and pg_temp.res('tg_other6') = 'text' and pg_temp.is_open('tg_t_none'));
select pg_temp.tap('tg_short6', 'tg_q6', 'text', p_text => ' x ');
select pg_temp.chk('words too short are asked again', pg_temp.res('tg_short6') = 'text_invalid' and pg_temp.stored('tg_q6') = 'asking/unknown_payee');
select pg_temp.tap('tg_text6', 'tg_q6', 'text', p_text => 'Conserto do ar 123.456.789-01');
select pg_temp.chk('other words: paid entry in "Outras despesas" with those words, without any CPF',
  pg_temp.res('tg_text6') = 'created'
  and (select e.description = 'Conserto do ar' and a.name = 'Outras despesas' and e.amount = 86.41
       from pg_temp.entry_of('tg_q6') e join public.fin_chart_accounts a on a.id = e.account_id)
  and pg_temp.is_open('tg_t_none'));

select pg_temp.send('tg_q7', pg_temp.p('tg_q7', 'Escreve Categoria', '87.53'));
select pg_temp.tap('tg_yes7', 'tg_q7', 'company');
select pg_temp.tap('tg_other7', 'tg_q7', 'other');
select public.api_note_proof_question('123456789', pg_temp.pid('tg_q7'), 707);
select set_config('role', 'service_role', true);
insert into calls select 'tg_text7', public.api_answer_proof('123456789', null, 'text', null, '  marketing ', 707);
select set_config('role', 'none', true);
select pg_temp.chk('words equal to an account name use that account, found by the message replied to',
  pg_temp.res('tg_text7') = 'created'
  and (select a.name = 'Marketing' from pg_temp.entry_of('tg_q7') e join public.fin_chart_accounts a on a.id = e.account_id));
select set_config('role', 'service_role', true);
insert into calls select 'tg_text_nothing', public.api_answer_proof('123456789', null, 'text', null, 'sobrando', null);
select set_config('role', 'none', true);
select pg_temp.chk('words with no question waiting for them do nothing', pg_temp.res('tg_text_nothing') = 'gone');

-- Already typed by hand.
select pg_temp.bill('tg_t_hand', 'Lancado A Mao', 88.19, 0);
select pg_temp.hand('tg_t_hand', 0);
select pg_temp.send('tg_q8', pg_temp.p('tg_q8', 'Mao Pix', '88.19'));
select pg_temp.tap('tg_yes8', 'tg_q8', 'company');
select pg_temp.chk('a payment of the same value already recorded that day is shown first',
  pg_temp.res('tg_yes8') = 'dup' and pg_temp.r('tg_yes8')->'entry'->>'description' = 'Conta tg_t_hand');
select pg_temp.tap('tg_same8', 'tg_q8', 'dup_same');
select pg_temp.chk('"it is that one": nothing new is recorded',
  pg_temp.res('tg_same8') = 'kept' and pg_temp.stored('tg_q8') = 'dismissed/unknown_payee'
  and (select count(*) = 1 from public.fin_entries where organization_id = (select org from ids) and amount = 88.19)
  and pg_temp.links_of('Mao Pix') = 'Lancado A Mao');
select pg_temp.send('tg_q9', pg_temp.p('tg_q9', 'Mao Dois', '88.19'));
select pg_temp.tap('tg_yes9', 'tg_q9', 'company');
select pg_temp.tap('tg_diff9', 'tg_q9', 'dup_other');
select pg_temp.chk('"it is another": the questions go on', pg_temp.res('tg_yes9') = 'dup' and pg_temp.res('tg_diff9') = 'account');

-- Receivers already registered.
select pg_temp.link('tg_l_kn', 'Conhecido Pix', 'Conhecido Fornecedor');
select pg_temp.send('tg_k1', pg_temp.p('tg_k1', 'Conhecido Pix', '91.23'));
select pg_temp.chk('registered receiver with no open bill: asked whether it is the company''s',
  pg_temp.stored('tg_k1') = 'asking/no_entry' and pg_temp.q_of('tg_k1', 'Conhecido Pix')->>'step' = 'company' and pg_temp.note('tg_k1', 'Conhecido Pix') = '');
select pg_temp.tap('tg_yes_k1', 'tg_k1', 'company');
select pg_temp.tap('tg_acc_k1', 'tg_k1', 'account', 0);
select pg_temp.chk('its entry goes under the registered supplier, with no second registration',
  pg_temp.res('tg_acc_k1') = 'created' and (select counterpart = 'Conhecido Fornecedor' from pg_temp.entry_of('tg_k1'))
  and pg_temp.links_of('Conhecido Pix') = 'Conhecido Fornecedor');
select pg_temp.bill('tg_k_other_value', 'Conhecido Fornecedor', 500.00, 1);
select pg_temp.send('tg_k2', pg_temp.p('tg_k2', 'Conhecido Pix', '92.34'));
select pg_temp.tap('tg_yes_k2', 'tg_k2', 'company');
select pg_temp.chk('registered receiver, value of no bill: asked, and told there is an open bill of another value',
  pg_temp.stored('tg_k2') = 'asking/amount_mismatch' and pg_temp.res('tg_yes_k2') = 'account'
  and (pg_temp.r('tg_yes_k2')->>'other_open')::boolean and pg_temp.is_open('tg_k_other_value'));

select pg_temp.link('tg_l_two', 'Duas Contas', 'Duas Contas');
select pg_temp.bill('tg_two_a', 'Duas Contas', 93.00, -2);
select pg_temp.bill('tg_two_b', 'Duas Contas', 93.00, 1);
select pg_temp.send('tg_k3', pg_temp.p('tg_k3', 'Duas Contas', '93.00'));
select pg_temp.chk('two bills of that value: the question lists both',
  pg_temp.stored('tg_k3') = 'doubt/multiple' and pg_temp.q_of('tg_k3', 'Duas Contas')->>'step' = 'bill'
  and jsonb_array_length(pg_temp.q_of('tg_k3', 'Duas Contas')->'bills') = 2);
select pg_temp.hand('tg_two_a', 0);
select pg_temp.tap('tg_stale', 'tg_k3', 'bill', 0);
select pg_temp.chk('a bill settled meanwhile is not settled again: the list is renewed',
  pg_temp.res('tg_stale') = 'bill' and jsonb_array_length(pg_temp.r('tg_stale')->'bills') = 1 and pg_temp.is_open('tg_two_b'));
select pg_temp.tap('tg_pick_b', 'tg_k3', 'bill', 0);
select pg_temp.chk('then the remaining one', pg_temp.res('tg_pick_b') = 'settled' and not pg_temp.is_open('tg_two_b'));

select pg_temp.bill('tg_three_a', 'Duas Contas', 94.00, -2);
select pg_temp.bill('tg_three_b', 'Duas Contas', 94.00, 1);
select pg_temp.send('tg_k4', pg_temp.p('tg_k4', 'Duas Contas', '94.00'));
select pg_temp.tap('tg_none_k4', 'tg_k4', 'none');
select pg_temp.chk('"none of these" on a registered receiver''s doubt leaves it on the screen',
  pg_temp.res('tg_none_k4') = 'kept' and pg_temp.stored('tg_k4') = 'doubt/multiple' and pg_temp.is_open('tg_three_a') and pg_temp.is_open('tg_three_b'));

-- The same Pix twice, an old message, and the list that was shown.
select pg_temp.send('tg_d', pg_temp.p('tg_d1', 'Gemeo Pix', '97.11'), pg_temp.p('tg_d2', 'Gemeo Pix', '97.11'));
select pg_temp.tap('tg_yes_d1', 'tg_d1', 'company');
select pg_temp.tap('tg_acc_d1', 'tg_d1', 'account', 0);
select pg_temp.tap('tg_yes_d2', 'tg_d2', 'company');
select pg_temp.chk('a second receipt equal to one already recorded from Telegram is shown first',
  pg_temp.res('tg_acc_d1') = 'created' and pg_temp.res('tg_yes_d2') = 'dup'
  and (select count(*) = 1 from public.fin_entries where organization_id = (select org from ids) and amount = 97.11));

select pg_temp.send('tg_s1', pg_temp.p('tg_s1', 'Mensagem Velha', '97.55'));
select pg_temp.tap('tg_yes_s1', 'tg_s1', 'company');
select public.api_note_proof_question('123456789', pg_temp.pid('tg_s1'), 801);
select pg_temp.tap('tg_old_msg', 'tg_s1', 'account', 0, p_message => 800);
select pg_temp.chk('a button of an older message records nothing',
  pg_temp.res('tg_old_msg') = 'stale' and pg_temp.stored('tg_s1') = 'asking/unknown_payee'
  and not exists (select 1 from public.fin_entries where organization_id = (select org from ids) and amount = 97.55));
select pg_temp.tap('tg_new_msg', 'tg_s1', 'account', 0, p_message => 801);
select pg_temp.chk('the button of the current message works', pg_temp.res('tg_new_msg') = 'created');

select pg_temp.send('tg_s2', pg_temp.p('tg_s2', 'Lista Mostrada', '97.77'));
select pg_temp.tap('tg_yes_s2', 'tg_s2', 'company');
select pg_temp.tap('tg_other_s2', 'tg_s2', 'other');
-- The second account becomes the most used one after the list was shown.
select pg_temp.bill('tg_use_' || n, 'Uso Teste', 1.00 + n / 100.0, 9,
         (select a.id from public.fin_chart_accounts a where a.organization_id = (select org from ids)
           and a.name = pg_temp.r('tg_yes_s2')->'accounts'->>1))
from generate_series(1, 200) n;
insert into calls select 'tg_order_now', to_jsonb(a.name) from public.fin_chart_accounts a
where a.id = (private.fin_proof_accounts((select org from ids)))[1];
select pg_temp.tap('tg_acc_s2', 'tg_s2', 'account', 0);
select pg_temp.chk('an account button means the account that was shown, even after the order changes',
  pg_temp.res('tg_acc_s2') = 'created' and pg_temp.r('tg_order_now') #>> '{}' <> pg_temp.r('tg_yes_s2')->'accounts'->>0
  and (select a.name = pg_temp.r('tg_yes_s2')->'accounts'->>0 from pg_temp.entry_of('tg_s2') e join public.fin_chart_accounts a on a.id = e.account_id));

-- What closes a question.
select pg_temp.send('tg_c1', pg_temp.p('tg_c1', 'Fecha Tela', '95.00'));
select pg_temp.act_as((select admin_user from ids));
set local role authenticated;
select public.fin_dismiss_proof(pg_temp.pid('tg_c1'));
reset role;
select pg_temp.tap('tg_after_screen', 'tg_c1', 'company');
select pg_temp.chk('a question dealt with on the screen is closed', pg_temp.res('tg_after_screen') = 'gone');
select pg_temp.send('tg_c2', pg_temp.p('tg_c2', 'Chave Cortada', '96.00'));
update public.api_keys set revoked_at = now() where name = 'robo' and organization_id = (select org from ids);
select pg_temp.tap('tg_revoked', 'tg_c2', 'company');
select pg_temp.chk('revoking the key closes its questions', pg_temp.res('tg_revoked') = 'gone' and pg_temp.stored('tg_c2') = 'asking/unknown_payee');
update public.api_keys set revoked_at = null where name = 'robo' and organization_id = (select org from ids);
select pg_temp.settings_chat('rehearsal', '-1001234567');
select pg_temp.tap('tg_group_now', 'tg_c2', 'company', p_chat => '-1001234567');
select pg_temp.fingerprints('tg_group_fp', pg_temp.key_a());
select pg_temp.chk('changing to a group turns questions off',
  pg_temp.res('tg_group_now') = 'gone' and pg_temp.r('tg_group_fp')->>'ask_from' is null);

-- Changing between rehearsal and live with questions waiting.
select pg_temp.settings_chat('rehearsal', '123456789');
select pg_temp.asking(true);
update public.fin_proof_settings set ask_from = pg_temp.today() - 5 where organization_id = (select org from ids);
select pg_temp.send('tg_m', pg_temp.p('tg_m1', 'Virada Antiga', '613.11', -1), pg_temp.p('tg_m2', 'Virada De Hoje', '613.22'));
select pg_temp.settings_chat('live', '123456789');
select pg_temp.tap('tg_m1_yes', 'tg_m1', 'company');
select pg_temp.tap('tg_m1_acc', 'tg_m1', 'account', 0);
select pg_temp.chk('a Pix from before going live is never recorded by an answer, and the answer says why',
  pg_temp.res('tg_m1_acc') = 'created' and (pg_temp.r('tg_m1_acc')->>'rehearsal')::boolean
  and (pg_temp.r('tg_m1_acc')->>'before_start')::boolean
  and not exists (select 1 from public.fin_entries where organization_id = (select org from ids) and amount = 613.11));
select pg_temp.tap('tg_m2_yes', 'tg_m2', 'company');
select pg_temp.tap('tg_m2_acc', 'tg_m2', 'account', 0);
select pg_temp.chk('a Pix of the day it went live is recorded',
  pg_temp.res('tg_m2_acc') = 'created' and not (pg_temp.r('tg_m2_acc')->>'rehearsal')::boolean
  and (pg_temp.r('tg_m2_acc')->>'before_start')::boolean is not true
  and exists (select 1 from public.fin_entries where organization_id = (select org from ids) and amount = 613.22 and status = 'settled'));
select pg_temp.send('tg_m3', pg_temp.p('tg_m3', 'Virada De Volta', '613.33'));
select pg_temp.settings_chat('rehearsal', '123456789');
select pg_temp.tap('tg_m3_yes', 'tg_m3', 'company');
select pg_temp.chk('back to rehearsal: a real receipt waiting stays on the screen and Telegram stops asking',
  pg_temp.res('tg_m3_yes') = 'gone' and pg_temp.stored('tg_m3') = 'doubt/unknown_payee'
  and (select ask_step is null from public.fin_payment_proofs where id = pg_temp.pid('tg_m3')));

-- The same private chat in two companies.
update public.fin_bank_accounts set is_active = true where id = pg_temp.id('bank_b');
select pg_temp.act_as((select admin_b from ids));
set local role authenticated;
select public.fin_save_proof_settings((select org_b from ids), pg_temp.id('bank_b'), 'rehearsal', '123456789');
select public.fin_set_proof_asking((select org_b from ids), true);
reset role;
select pg_temp.raw('tg_b', pg_temp.key_b(), jsonb_build_object('proofs', jsonb_build_array(pg_temp.p('tg_b1', 'Loja Da B', '613.44'))));
insert into made select 'tg_b1', id from public.fin_payment_proofs where organization_id = (select org_b from ids) and message_id = 'tg_b1';
select pg_temp.send('tg_m4', pg_temp.p('tg_m4', 'Loja Da A', '613.55'));
select pg_temp.tap('tg_m4_yes', 'tg_m4', 'company');
select pg_temp.tap('tg_m4_other', 'tg_m4', 'other');
select set_config('role', 'service_role', true);
select public.api_answer_proof('123456789', pg_temp.id('tg_b1'), 'company', null, null, null);
select public.api_answer_proof('123456789', pg_temp.id('tg_b1'), 'other', null, null, null);
insert into calls select 'tg_loose', public.api_answer_proof('123456789', null, 'text', null, 'palavras soltas', null);
select set_config('role', 'none', true);
select pg_temp.chk('words not replying to a question are refused when two companies wait in the same chat',
  pg_temp.res('tg_loose') = 'which'
  and (select count(*) = 2 from public.fin_payment_proofs where id in (pg_temp.pid('tg_m4'), pg_temp.id('tg_b1')) and ask_step = 'text'));
select public.api_note_proof_question('123456789', pg_temp.pid('tg_m4'), 904);
select set_config('role', 'service_role', true);
insert into calls select 'tg_replied', public.api_answer_proof('123456789', null, 'text', null, 'material de limpeza', 904);
select set_config('role', 'none', true);
select pg_temp.chk('replying to the question answers in that company only',
  pg_temp.res('tg_replied') = 'created' and pg_temp.stored('tg_m4') = 'rehearsed/unknown_payee'
  and (select ask_step = 'text' from public.fin_payment_proofs where id = pg_temp.id('tg_b1')));

---------------------------------------------------------------------------------------------------------------------
-- End
---------------------------------------------------------------------------------------------------------------------
select check_name, ok from results order by ok, check_name;
do $$ begin
  if exists (select 1 from results where ok is not true) or (select count(*) from results) <> 161 then raise exception 'payment proofs contract failed'; end if;
end $$;
select 'payment proofs contract passed' as result;

rollback;

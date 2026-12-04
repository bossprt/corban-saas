-- Contract test for 20261204000000_fin_payment_proofs_v1: a receipt of a Pix sent (C6 e-mail) settles the one matching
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
-- End
---------------------------------------------------------------------------------------------------------------------
select check_name, ok from results order by ok, check_name;
do $$ begin
  if exists (select 1 from results where ok is not true) or (select count(*) from results) < 25 then raise exception 'payment proofs contract failed'; end if;
end $$;
select 'payment proofs contract passed' as result;

rollback;

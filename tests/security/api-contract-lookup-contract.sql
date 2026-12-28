-- Contract test for 20261227210000_api_contract_lookup_v1 (ADR-0079): POST /api/v1/contracts/lookup. A key with
-- contracts.read (alone) reads, for one CPF and its own company only, the PROSESP contracts still being discounted.
-- Anything that cannot be decided asks for a person ("revisar"); nothing is written except the consultation logs.
-- All names, documents and values are fictitious. One transaction, rolled back.
--   psql -v ON_ERROR_STOP=1 -f tests/security/api-contract-lookup-contract.sql

begin;

create temp table results (check_name text, ok boolean);
grant insert, select on results to anon, authenticated, service_role;
create function pg_temp.chk(p_name text, p_ok boolean) returns void language sql as $$ insert into results values (p_name, p_ok) $$;
grant execute on function pg_temp.chk(text, boolean) to anon, authenticated, service_role;
create function pg_temp.err(p_sql text) returns text language plpgsql as $$
begin execute p_sql; return 'ok'; exception when others then return sqlerrm; end $$;
grant execute on function pg_temp.err(text) to anon, authenticated, service_role;

-- Fixtures --------------------------------------------------------------------------------------------------------
-- A: has the PROSESP bank. B: another company, also with PROSESP. C: no PROSESP bank. D: API module off.
create temp table ids as
select '00000000-0000-4000-8000-0000000c7a0a'::uuid as org_a, '00000000-0000-4000-8000-0000000c7a0b'::uuid as org_b,
       '00000000-0000-4000-8000-0000000c7a0c'::uuid as org_c, '00000000-0000-4000-8000-0000000c7a0d'::uuid as org_d,
       '00000000-0000-4000-8000-0000000c7a1a'::uuid as admin_a, '00000000-0000-4000-8000-0000000c7a1b'::uuid as admin_b,
       '00000000-0000-4000-8000-0000000c7a1c'::uuid as seller_a;
grant select on ids to authenticated, service_role;

insert into public.organizations (id, name, document, plan_type, is_active)
select o, 'Lookup ' || o::text, 'lookup-' || gen_random_uuid(), 'starter', true from ids, unnest(array[org_a, org_b, org_c, org_d]) o;
insert into auth.users (id, email, aud, role)
select u, u::text || '@lookup.local', 'authenticated', 'authenticated' from ids, unnest(array[admin_a, admin_b, seller_a]) u;
select set_config('corban.membership_rpc', 'on', true);
insert into public.organization_memberships (organization_id, user_id, role, status)
select org_a, admin_a, 'admin', 'active' from ids union all select org_b, admin_b, 'admin', 'active' from ids
union all select org_c, admin_a, 'admin', 'active' from ids union all select org_d, admin_a, 'admin', 'active' from ids
union all select org_a, seller_a, 'agent', 'active' from ids;
select set_config('corban.membership_rpc', 'off', true);
insert into public.organization_modules (organization_id, module_key, enabled)
select o, m, not (o = ids.org_d and m = 'api') from ids, unnest(array[ids.org_a, ids.org_b, ids.org_c, ids.org_d]) o, unnest(array['api', 'propostas']) m
on conflict (organization_id, module_key) do update set enabled = excluded.enabled;

-- From here on the governed guards and foreign keys are off: the rows are built directly.
set local session_replication_role = replica;

create temp table tables_of (label text primary key, org uuid, version uuid);
create function pg_temp.catalog(p_label text, p_org uuid, p_bank_name text, p_table_name text) returns void language plpgsql as $$
declare v_bank uuid; v_agreement uuid; v_route uuid; v_table uuid; v_version uuid;
begin
  select id into v_bank from public.organization_banks where organization_id = p_org and name = p_bank_name;
  if v_bank is null then
    insert into public.organization_banks (organization_id, name) values (p_org, p_bank_name) returning id into v_bank;
  end if;
  insert into public.organization_agreements (organization_id, name) values (p_org, 'Convenio ' || p_label) returning id into v_agreement;
  insert into public.organization_product_routes (organization_id, org_bank_id, org_agreement_id, production_origin)
  values (p_org, v_bank, v_agreement, 'own') returning id into v_route;
  insert into public.product_tables (organization_id, route_id, code, name) values (p_org, v_route, p_label, p_table_name) returning id into v_table;
  insert into public.product_table_versions (organization_id, product_table_id, version, status, published_at)
  values (p_org, v_table, 1, 'published', now()) returning id into v_version;
  insert into tables_of values (p_label, p_org, v_version);
end $$;
select pg_temp.catalog('a_pro', org_a, 'PROSESP', 'PROSESP - Governo - Temporario') from ids;
select pg_temp.catalog('a_nasp', org_a, 'NASP', 'NASP - Governo') from ids;
select pg_temp.catalog('a_mislabeled', org_a, 'Banco Outro', 'PROSESP - Pref - Efetivo') from ids;
select pg_temp.catalog('b_pro', org_b, 'Prosesp Consignado', 'Tabela B') from ids;
select pg_temp.catalog('c_nasp', org_c, 'NASP', 'NASP - Governo') from ids;

create function pg_temp.client(p_org uuid, p_cpf text) returns uuid language plpgsql as $$
declare v uuid;
begin
  select id into v from public.clients where organization_id = p_org and cpf = p_cpf and deleted_at is null;
  if v is null then insert into public.clients (organization_id, full_name, cpf) values (p_org, 'Cliente ' || p_cpf, p_cpf) returning id into v; end if;
  return v;
end $$;

create function pg_temp.prop(p_table text, p_cpf text, p_status text, p_requested numeric, p_term int, p_paid_on date,
                             p_released numeric default 1.00) returns uuid language plpgsql as $$
declare t tables_of%rowtype; v uuid;
begin
  select * into t from tables_of where label = p_table;
  insert into public.proposals_v2 (organization_id, customer_id, product_table_version_id, status, requested_amount, released_amount,
                                   term, paid_to_client_on, customer_snapshot, commercial_snapshot)
  values (t.org, pg_temp.client(t.org, p_cpf), t.version, p_status, p_requested, p_released, p_term, p_paid_on, '{}', '{}')
  returning id into v;
  return v;
end $$;

create function pg_temp.legacy(p_org uuid, p_cpf text, p_bank text, p_term int, p_paid_on date) returns void language sql as $$
  insert into public.legacy_contracts (organization_id, batch_id, client_id, source_system, bank_name, term, paid_on, requested_amount)
  values (p_org, gen_random_uuid(), pg_temp.client(p_org, p_cpf), '2tech', p_bank, p_term, p_paid_on, 900.00)
$$;

create function pg_temp.chargeback(p_org uuid, p_proposal uuid) returns void language sql as $$
  insert into public.commission_receipts (organization_id, proposal_id, report_id, line_id, entry_kind, amount, reconciliation)
  values (p_org, p_proposal, gen_random_uuid(), gen_random_uuid(), 'chargeback', 10.00, 'matched')
$$;

-- The rule with a fixed "today" (Saturday 12/12/2026).
create function pg_temp.ask(p_cpf text, p_org uuid default null, p_today date default date '2026-12-12') returns jsonb language sql as $$
  select private.mel_prosesp_contracts(coalesce(p_org, (select org_a from ids)), p_cpf, p_today)
$$;
create function pg_temp.rev(p_cpf text) returns text language sql as $$ select coalesce(pg_temp.ask(p_cpf) ->> 'revisar', '-') $$;
create function pg_temp.none(p_cpf text) returns boolean language sql as $$
  select pg_temp.ask(p_cpf) = '{"achou": false, "contratos": []}'::jsonb
$$;

-- 1. Dates ----------------------------------------------------------------------------------------------------------
-- First discount: the month after the payment; the same month when paid on day 1 or 2. Last = first + term - 1.
select pg_temp.chk('first discount is the month after the payment',
  private.mel_prosesp_last_discount(date '2026-06-03', 6) = date '2026-12-01');
select pg_temp.chk('paid on day 2: first discount in the same month',
  private.mel_prosesp_last_discount(date '2026-06-02', 6) = date '2026-11-01');
select pg_temp.chk('paid on day 1: first discount in the same month',
  private.mel_prosesp_last_discount(date '2026-12-01', 1) = date '2026-12-01');
select pg_temp.chk('the count crosses the year',
  private.mel_prosesp_last_discount(date '2026-12-31', 12) = date '2027-12-01');

select pg_temp.prop('a_pro', '90000000001', 'paid', 1500.50, 6, date '2026-10-15', 1400.00);
select pg_temp.chk('active contract: the listed value is the gross one (requested_amount), with term and pay date',
  pg_temp.ask('90000000001') = '{"achou": true, "contratos": [{"consignataria": "PROSESP", "valorLiberado": 1500.50,
    "mensalidade": null, "prazo": 6, "dataContrato": "2026-10-15"}]}'::jsonb);
select pg_temp.prop('a_pro', '90000000001', 'paid', 500.00, 12, date '2026-12-10');
select pg_temp.chk('two active contracts: both, oldest first; one paid this month is already active',
  jsonb_path_query_array(pg_temp.ask('90000000001'), '$.contratos[*].valorLiberado') = '[1500.50, 500.00]'::jsonb);

select pg_temp.prop('a_pro', '90000000002', 'paid', 1000.00, 6, date '2026-04-15');
select pg_temp.chk('last discount two months ago: finished, out of the list (not an error)', pg_temp.none('90000000002'));
select pg_temp.chk('a CPF the company does not know', pg_temp.none('90000000099'));
select pg_temp.prop('a_pro', '90000000003', 'paid', 1000.00, 6, date '2026-06-15');
select pg_temp.chk('last discount this month: fim_incerto', pg_temp.rev('90000000003') = 'fim_incerto');
select pg_temp.prop('a_pro', '90000000004', 'paid', 1000.00, 6, date '2026-05-15');
select pg_temp.chk('last discount last month: fim_incerto', pg_temp.rev('90000000004') = 'fim_incerto');
select pg_temp.prop('a_pro', '90000000005', 'paid', 1000.00, 6, date '2026-05-02');
select pg_temp.chk('paid on day 2 ends one month earlier: finished', pg_temp.none('90000000005'));
select pg_temp.prop('a_pro', '90000000006', 'paid', 1000.00, 6, date '2026-05-03');
select pg_temp.chk('paid on day 3: fim_incerto', pg_temp.rev('90000000006') = 'fim_incerto');
select pg_temp.chk('the same contract a month later is finished',
  pg_temp.ask('90000000006', null, date '2027-01-01') = '{"achou": false, "contratos": []}'::jsonb);

-- 2. Banks ----------------------------------------------------------------------------------------------------------
select pg_temp.prop('a_nasp', '90000000010', 'paid', 1000.00, 12, date '2026-10-15');
select pg_temp.prop('a_nasp', '90000000010', 'submitted', 1000.00, 12, null);
select pg_temp.chk('another bank''s contracts, paid or in progress, do not count', pg_temp.none('90000000010'));
select pg_temp.prop('a_mislabeled', '90000000011', 'paid', 700.00, 12, date '2026-10-15');
select pg_temp.chk('a PROSESP table under another bank name still counts', pg_temp.ask('90000000011') -> 'achou' = 'true'::jsonb);
select pg_temp.chk('company without a PROSESP bank: never "no contracts"',
  pg_temp.ask('90000000099', (select org_c from ids)) = '{"revisar": "banco_nao_configurado"}'::jsonb);
select pg_temp.prop('b_pro', '90000000001', 'paid', 333.00, 12, date '2026-10-15');
select pg_temp.chk('the same CPF in another company: each sees only its own',
  jsonb_path_query_array(pg_temp.ask('90000000001', (select org_b from ids)), '$.contratos[*].valorLiberado') = '[333.00]'::jsonb
  and jsonb_array_length(pg_temp.ask('90000000001') -> 'contratos') = 2);

-- 3. In progress ------------------------------------------------------------------------------------------------------
select pg_temp.prop('a_pro', cpf, st, 1000.00, 12, null)
from (values ('90000000020', 'draft'), ('90000000021', 'documents_pending'), ('90000000022', 'ready_for_digitization'),
             ('90000000023', 'digitization'), ('90000000024', 'submitted'), ('90000000025', 'approved'),
             ('90000000026', 'rejected'), ('90000000027', 'cancelled')) v(cpf, st);
select pg_temp.chk('any open status asks for a person (submitted covers pending_external)',
  (select bool_and(pg_temp.rev('900000000' || n) = 'proposta_em_andamento') from unnest(array['20', '21', '22', '23', '24', '25']) n));
select pg_temp.chk('rejected and cancelled proposals do not count', pg_temp.none('90000000026') and pg_temp.none('90000000027'));
select pg_temp.prop('a_pro', '90000000028', 'paid', 1000.00, 12, date '2026-10-15');
select pg_temp.prop('a_pro', '90000000028', 'submitted', 2000.00, 12, null);
select pg_temp.chk('an open proposal beside an active contract: no list, a person', pg_temp.ask('90000000028') = '{"revisar": "proposta_em_andamento"}'::jsonb);

-- 4. Incomplete data ----------------------------------------------------------------------------------------------------
select pg_temp.prop('a_pro', '90000000030', 'paid', 1000.00, 12, null);
select pg_temp.chk('paid without the pay date', pg_temp.rev('90000000030') = 'dados_incompletos');
select pg_temp.prop('a_pro', '90000000031', 'paid', 1000.00, null, date '2026-10-15');
select pg_temp.chk('paid without the term', pg_temp.rev('90000000031') = 'dados_incompletos');
select pg_temp.prop('a_pro', '90000000032', 'paid', null, 12, date '2026-10-15', 800.00);
select pg_temp.chk('active without the gross value: the net one is never used in its place', pg_temp.rev('90000000032') = 'dados_incompletos');
select pg_temp.prop('a_pro', '90000000033', 'paid', 0, 12, date '2026-10-15', 800.00);
select pg_temp.chk('a zero gross value is missing data', pg_temp.rev('90000000033') = 'dados_incompletos');
select pg_temp.prop('a_pro', '90000000081', 'paid', 500, 12, date '2027-01-05');
select pg_temp.chk('future payment cannot be active on campaign day', pg_temp.ask('90000000081', null, date '2027-01-04')->>'revisar' = 'dados_incompletos');
select pg_temp.chk('payment becomes active on its own date', pg_temp.ask('90000000081', null, date '2027-01-05')->>'achou' = 'true');
select pg_temp.prop('a_pro', '90000000034', 'paid', null, 6, date '2026-01-15');
select pg_temp.chk('a finished contract without value does not matter', pg_temp.none('90000000034'));

-- 5. Chargeback -------------------------------------------------------------------------------------------------------
select pg_temp.chargeback(ids.org_a, pg_temp.prop('a_pro', '90000000040', 'paid', 1000.00, 12, date '2026-10-15')) from ids;
select pg_temp.chk('chargeback on an active contract', pg_temp.rev('90000000040') = 'estorno');
select pg_temp.chargeback(ids.org_a, pg_temp.prop('a_pro', '90000000041', 'paid', 1000.00, 6, date '2026-01-15')) from ids;
select pg_temp.chk('chargeback on a finished contract does not matter', pg_temp.none('90000000041'));
select pg_temp.chargeback(ids.org_a, pg_temp.prop('a_nasp', '90000000042', 'paid', 1000.00, 12, date '2026-10-15')) from ids;
select pg_temp.chk('chargeback on another bank does not matter', pg_temp.none('90000000042'));

-- 6. Legacy base --------------------------------------------------------------------------------------------------------
select pg_temp.legacy(ids.org_a, v.cpf, v.bank, v.term, v.paid_on) from ids, (values
  ('90000000050', 'PROSESP', 24, date '2026-01-10'),
  ('90000000051', 'Prosesp', 6, date '2026-06-10'),
  ('90000000052', 'PROSESP', 12, null::date),
  ('90000000053', 'PROSESP', null::int, date '2020-01-10'),
  ('90000000054', 'PROSESP', 12, date '2020-01-10'),
  ('90000000055', 'Banco Outro', 96, date '2026-01-10'),
  ('90000000056', null, 24, date '2026-01-10'),
  ('90000000057', '  ', null::int, null::date),
  ('90000000058', null, 12, date '2020-01-10')) v(cpf, bank, term, paid_on);
select pg_temp.chk('legacy PROSESP that may still be running, or cannot be computed',
  (select bool_and(pg_temp.rev('900000000' || n) = 'contrato_legado') from unnest(array['50', '51', '52', '53']) n));
select pg_temp.chk('legacy PROSESP clearly finished, and legacy of another bank, do not count',
  pg_temp.none('90000000054') and pg_temp.none('90000000055'));
select pg_temp.chk('legacy without bank could be PROSESP: never "no contracts" while it may be running',
  pg_temp.rev('90000000056') = 'contrato_legado' and pg_temp.rev('90000000057') = 'contrato_legado' and pg_temp.none('90000000058'));

-- A soft-deleted client record with the same CPF still has contracts being discounted.
select pg_temp.prop('a_pro', '90000000060', 'paid', 400.00, 12, date '2026-10-15');
update public.clients set deleted_at = now() where cpf = '90000000060' and organization_id = (select org_a from ids);
select pg_temp.chk('contracts of a deleted client record are still seen', pg_temp.ask('90000000060') -> 'achou' = 'true'::jsonb);

-- Data the system should never hold still cannot turn into "no contracts".
insert into public.proposals_v2 (organization_id, customer_id, product_table_version_id, status, requested_amount, term, paid_to_client_on,
                                 customer_snapshot, commercial_snapshot)
select org_a, pg_temp.client(org_a, '90000000061'), gen_random_uuid(), 'paid', 100.00, 12, date '2026-10-15', '{}', '{}' from ids;
select pg_temp.chk('a contract whose bank cannot be identified might be PROSESP', pg_temp.rev('90000000061') = 'dados_incompletos');
select pg_temp.client(org_a, '900.000.000-62') from ids;
select pg_temp.prop('a_pro', '900.000.000-62', 'paid', 250.00, 12, date '2026-10-15');
select pg_temp.chk('a CPF stored with mask is found', pg_temp.ask('90000000062') -> 'achou' = 'true'::jsonb);

-- Contracts relative to the real today, for the public entrance.
create temp table acre as select (now() at time zone 'America/Rio_Branco')::date as today;
select pg_temp.prop('a_pro', '90000000070', 'paid', 2000.00, 24, (today - interval '3 months')::date) from acre;

set local session_replication_role = origin;

-- 7. Keys ---------------------------------------------------------------------------------------------------------------
select set_config('request.jwt.claims', json_build_object('sub', admin_a, 'role', 'authenticated')::text, true) from ids;
select set_config('role', 'authenticated', true);
create temp table created as select 'read' as label, k.api_key, k.id from ids, lateral public.create_api_key(ids.org_a, 'Mel contratos', array['contracts.read']) k;
select pg_temp.chk('the administrator creates a contracts.read key', (select count(*) = 1 from created where api_key like 'ck_live_%'));
select pg_temp.chk('contracts.read is exclusive on the key',
  pg_temp.err(format('select * from public.create_api_key(%L, %L, array[''contracts.read'',''leads.write''])', org_a, 'Mista')) = 'invalid_api_key_scopes'
  and pg_temp.err(format('select * from public.create_api_key(%L, %L, array[''contracts.write'',''contracts.read''])', org_a, 'Mista2')) = 'invalid_api_key_scopes') from ids;
select pg_temp.chk('the other scopes are still accepted',
  pg_temp.err(format('select * from public.create_api_key(%L, %L, array[%L])', org_a, 'Chave ' || s, s)) = 'ok')
from ids, unnest(array['leads.write', 'contracts.write', 'proofs.write']) s;
select pg_temp.chk('a signed-in user cannot call the lookup',
  pg_temp.err('select public.api_lookup_contracts(''x'', ''90000000001'')') like 'permission denied%'
  and pg_temp.err(format('select private.mel_prosesp_contracts(%L, ''90000000001'', current_date)', org_a)) like 'permission denied%') from ids;
select set_config('role', 'anon', true);
select pg_temp.chk('anonymous cannot call the lookup', pg_temp.err('select public.api_lookup_contracts(''x'', ''90000000001'')') like 'permission denied%');
select set_config('role', 'none', true);
grant select on created to service_role;
select pg_temp.chk('the table itself refuses a mixed scope',
  pg_temp.err(format('update public.api_keys set scopes = array[''contracts.read'',''leads.write''] where id = %L', id)) like '%api_keys_scopes_check%') from created;

create function pg_temp.key(p_org uuid, p_name text, p_scope text, p_owner uuid, p_limit int default 60, p_revoked boolean default false) returns void language sql as $$
  insert into public.api_keys (organization_id, name, prefix, key_hash, scopes, created_by, rate_limit_per_minute, revoked_at)
  values (p_org, p_name, 'ck_live_t', encode(extensions.digest('ck_live_test_' || p_name || '_00000000000000000000', 'sha256'), 'hex'),
          array[p_scope], p_owner, p_limit, case when p_revoked then now() end)
$$;
select pg_temp.key(org_b, 'orgb', 'contracts.read', admin_b) from ids;
select pg_temp.key(org_c, 'orgc', 'contracts.read', admin_a) from ids;
select pg_temp.key(org_d, 'orgd', 'contracts.read', admin_a) from ids;
select pg_temp.key(org_a, 'writer', 'contracts.write', admin_a) from ids;
select pg_temp.key(org_a, 'seller', 'contracts.read', seller_a) from ids;
select pg_temp.key(org_a, 'limited', 'contracts.read', admin_a, 1) from ids;
select pg_temp.key(org_a, 'revoked', 'contracts.read', admin_a, 60, true) from ids;

create temp table calls (label text, r jsonb);
grant insert, select on calls to service_role;
create temp table before as select (select count(*) from public.proposals_v2) p, (select count(*) from public.clients) c, (select count(*) from public.legacy_contracts) l;

create function pg_temp.call(p_label text, p_name text, p_cpf text) returns void language sql as $$
  insert into calls select p_label, public.api_lookup_contracts('ck_live_test_' || p_name || '_00000000000000000000', p_cpf)
$$;
grant execute on function pg_temp.call(text, text, text) to service_role;
create function pg_temp.res(p_label text) returns jsonb language sql as $$ select r from calls where label = p_label $$;

select set_config('role', 'service_role', true);
insert into calls select 'ok', public.api_lookup_contracts(api_key, '90000000070') from created;
insert into calls select 'unknown_cpf', public.api_lookup_contracts(api_key, '90000000098') from created;
insert into calls select 'review', public.api_lookup_contracts(api_key, '90000000024') from created;
insert into calls select 'bad_cpf', public.api_lookup_contracts(api_key, '900.000.000-70') from created;
insert into calls select 'no_cpf', public.api_lookup_contracts(api_key, null) from created;
select pg_temp.call('orgb', 'orgb', '90000000070');
select pg_temp.call('orgc', 'orgc', '90000000070');
select pg_temp.call('orgd', 'orgd', '90000000070');
select pg_temp.call('writer', 'writer', '90000000070');
select pg_temp.call('seller', 'seller', '90000000070');
select pg_temp.call('limited1', 'limited', '90000000070');
select pg_temp.call('limited2', 'limited', '90000000070');
select pg_temp.call('revoked', 'revoked', '90000000070');
select pg_temp.call('nokey', 'does_not_exist', '90000000070');
select set_config('role', 'none', true);

select pg_temp.chk('the key reads its company''s active contract',
  pg_temp.res('ok') -> 'contratos' -> 0 ->> 'valorLiberado' = '2000.00' and pg_temp.res('ok') -> 'achou' = 'true'::jsonb);
select pg_temp.chk('unknown CPF and review answers come through',
  pg_temp.res('unknown_cpf') = '{"achou": false, "contratos": []}'::jsonb and pg_temp.res('review') = '{"revisar": "proposta_em_andamento"}'::jsonb);
select pg_temp.chk('CPF must be 11 digits', pg_temp.res('bad_cpf') ->> 'error' = 'invalid_cpf' and pg_temp.res('no_cpf') ->> 'error' = 'invalid_cpf');
select pg_temp.chk('another company''s key never sees this company''s contract', pg_temp.res('orgb') = '{"achou": false, "contratos": []}'::jsonb);
select pg_temp.chk('company without the bank', pg_temp.res('orgc') = '{"revisar": "banco_nao_configurado"}'::jsonb);
select pg_temp.chk('refusals', pg_temp.res('orgd') ->> 'error' = 'module_disabled' and pg_temp.res('writer') ->> 'error' = 'insufficient_scope'
  and pg_temp.res('seller') ->> 'error' = 'api_key_owner_inactive' and pg_temp.res('revoked') ->> 'error' = 'invalid_api_key'
  and pg_temp.res('nokey') ->> 'error' = 'invalid_api_key');
select pg_temp.chk('rate limit per key', pg_temp.res('limited1') ? 'achou' and pg_temp.res('limited2') ->> 'error' = 'rate_limited');
select pg_temp.chk('every call of a real key is in the request log',
  (select array_agg(l.outcome order by l.id) from public.api_request_log l, created k where l.api_key_id = k.id and l.endpoint = 'contracts.lookup')
  = array['processed', 'processed', 'processed', 'invalid_cpf', 'invalid_cpf']);

-- 8. Consultation log (who, which client and CPF, what for) ----------------------------------------------------------
select pg_temp.chk('each answered consultation is logged with key owner, client, CPF and purpose',
  (select count(*) = 3
      and bool_and(s.actor_user_id = ids.admin_a and s.organization_id = ids.org_a and s.subject_kind = 'api_contract_lookup' and length(s.purpose) > 10)
      and count(s.customer_id) = 2
      and array_agg(s.subject_cpf order by s.subject_cpf) = array['90000000024', '90000000070', '90000000098']
   from public.sensitive_access_log s, ids, created k where s.subject_id = k.id group by ids.admin_a));
select pg_temp.chk('refused calls write no consultation',
  not exists (select 1 from public.sensitive_access_log s join public.api_keys a on a.id = s.subject_id where a.name in ('orgd', 'writer', 'seller', 'revoked')));
select pg_temp.chk('the consultation log cannot be changed or erased',
  pg_temp.err('update public.sensitive_access_log set purpose = ''x'' where subject_kind = ''api_contract_lookup''') <> 'ok'
  and pg_temp.err('delete from public.sensitive_access_log where subject_kind = ''api_contract_lookup''') <> 'ok');
select set_config('request.jwt.claims', json_build_object('sub', admin_b, 'role', 'authenticated')::text, true) from ids;
select set_config('role', 'authenticated', true);
select pg_temp.chk('another company''s administrator does not read this log',
  not exists (select 1 from public.sensitive_access_log s where s.organization_id = (select org_a from ids)));
select set_config('request.jwt.claims', json_build_object('sub', admin_a, 'role', 'authenticated')::text, true) from ids;
select pg_temp.chk('the company''s administrator reads it',
  exists (select 1 from public.sensitive_access_log s where s.subject_kind = 'api_contract_lookup'));
select set_config('role', 'none', true);

select pg_temp.chk('the lookup changes no contract, client or legacy record',
  (select b.p = (select count(*) from public.proposals_v2) and b.c = (select count(*) from public.clients)
      and b.l = (select count(*) from public.legacy_contracts) from before b));

-- The repository rule checked by sao-paulo-today-contract.sql: a function that truncates dates pins the time zone.
select pg_temp.chk('the lookup functions follow the São Paulo time zone rule',
  not exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
              where n.nspname in ('public', 'private') and (p.proname like 'mel\_%' or p.proname = 'api_lookup_contracts')
                and p.prosrc ~* 'current_date|now\(\)::date|localtimestamp|date_trunc\('
                and not exists (select 1 from unnest(p.proconfig) c where lower(c) = lower('TimeZone=America/Sao_Paulo'))));

------------------------------------------------------------------------------------------------------------------------
-- End
------------------------------------------------------------------------------------------------------------------------
select check_name, ok from results order by ok, check_name;
do $$ begin
  if exists (select 1 from results where ok is not true) or (select count(*) from results) <> 59 then raise exception 'contract lookup contract failed'; end if;
end $$;
select 'contract lookup contract passed' as result;

rollback;

-- Contract test for 20261204150000_valor_portal_v1: the login table, the secret, the links and the functions are closed
-- to tenants; the password is stored only in Vault (encrypted); a company never reaches another company's login; saving
-- again replaces the secret and clears the last test; a link points only to a table of the same company.
-- Fictitious credentials. One transaction, rolled back.
--   psql -v ON_ERROR_STOP=1 -f tests/security/valor-portal-contract.sql

begin;

create temp table ids as
select '00000000-0000-4000-8000-00000000c0b1'::uuid as org_a,
       '00000000-0000-4000-8000-0000000bb003'::uuid as org_b,
       (select id from auth.users where email = 'admin@corban-teste.local') as admin_a;
grant select on ids to authenticated;
create temp table results (check_name text, ok boolean);
grant insert, select on results to authenticated;
create function pg_temp.err(p_sql text) returns text language plpgsql as $$
begin execute p_sql; return 'ok'; exception when others then return sqlerrm; end $$;
grant execute on function pg_temp.err(text) to authenticated;
create function pg_temp.act_as(p_user uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', 'authenticated')::text, true);
$$;

insert into public.organizations (id, name, document, plan_type, is_active)
select org_b, 'Empresa B Valor', 'valor-' || gen_random_uuid(), 'starter', true from ids;

create temp table cred as
select public.valor_portal_save_credential(admin_a, org_a, ' Operador@Empresa.Teste ', 'senha-ficticia-01') as id from ids;
grant select on cred to authenticated;

insert into results select 'hint masks the login', c.login_hint = 'ope•••@empresa.teste' from public.valor_portal_credentials c, cred where c.id = cred.id;
insert into results select 'password not stored in the table', position('senha-ficticia' in row_to_json(c)::text) = 0
  from public.valor_portal_credentials c, cred where c.id = cred.id;
insert into results select 'password encrypted in vault', position('senha-ficticia' in coalesce(s.secret, '')) = 0
  from public.valor_portal_credentials c join vault.secrets s on s.id = c.secret_id, cred where c.id = cred.id;
insert into results select 'own company reads the secret',
  public.valor_portal_credential_secret(org_a) = '{"login":"operador@empresa.teste","password":"senha-ficticia-01"}'::jsonb from ids;
insert into results select 'other company gets nothing', public.valor_portal_credential_secret(org_b) is null from ids;
insert into results select 'other company cannot record a test',
  pg_temp.err(format('select public.valor_portal_record_test(%L, true, %L)', org_b, 'ok')) like '%valor_portal_credential_not_found%' from ids;
insert into results select 'short password refused',
  pg_temp.err(format('select public.valor_portal_save_credential(null, %L, %L, %L)', org_a, 'x@y.z', 'abc')) like '%valor_portal_invalid_credential%' from ids;
insert into results select 'other company saves its own login',
  pg_temp.err(format('select public.valor_portal_save_credential(null, %L, %L, %L)', org_b, 'outro@empresa.teste', 'senha-ficticia-02')) = 'ok' from ids;
insert into results select 'other company login is a separate secret',
  public.valor_portal_credential_secret(org_b) ->> 'password' = 'senha-ficticia-02'
  and public.valor_portal_credential_secret(org_a) ->> 'password' = 'senha-ficticia-01' from ids;

select public.valor_portal_record_test(org_a, true, 'Conectou') from ids;
insert into results select 'test recorded', c.last_test_ok and c.last_test_at is not null from public.valor_portal_credentials c, cred where c.id = cred.id;
insert into results select 'saving again keeps one row',
  public.valor_portal_save_credential(admin_a, org_a, 'novo@empresa.teste', 'senha-ficticia-03') = cred.id from ids, cred;
insert into results select 'new password replaces the secret',
  public.valor_portal_credential_secret(org_a) ->> 'password' = 'senha-ficticia-03' from ids;
insert into results select 'new login clears the last test', c.last_test_ok is null and c.login_hint = 'nov•••@empresa.teste'
  from public.valor_portal_credentials c, cred where c.id = cred.id;
insert into results select 'one login per company', (select count(*) from public.valor_portal_credentials where organization_id = (select org_a from ids)) = 1;

-- Import start day.
select public.valor_portal_set_import_from(admin_a, org_a, date '2026-08-01') from ids;
insert into results select 'import start day saved', c.import_from = date '2026-08-01' from public.valor_portal_credentials c, cred where c.id = cred.id;
insert into results select 'saving the login keeps the start day',
  public.valor_portal_save_credential(admin_a, org_a, 'novo@empresa.teste', 'senha-ficticia-03') = cred.id
  and (select import_from from public.valor_portal_credentials where id = cred.id) = date '2026-08-01' from ids, cred;
insert into results select 'absurd start day refused',
  pg_temp.err(format('select public.valor_portal_set_import_from(null, %L, %L)', org_a, '1990-01-01')) like '%valor_portal_invalid_import_from%' from ids;
insert into results select 'start day of a company without login refused',
  pg_temp.err(format('select public.valor_portal_set_import_from(null, %L, %L)', '00000000-0000-4000-8000-0000000bb0ff', '2026-08-01')) like '%valor_portal_credential_not_found%';
select public.valor_portal_set_import_from(admin_a, org_a, null) from ids;
insert into results select 'start day cleared', c.import_from is null from public.valor_portal_credentials c, cred where c.id = cred.id;

-- Links: only a table of the same company.
create temp table tbl as select id from public.product_tables where organization_id = (select org_a from ids) limit 1;
insert into results select 'link to own table',
  pg_temp.err(format('insert into public.valor_links (organization_id, kind, external_key, external_label, target_id) values (%L, %L, %L, %L, %L)',
    org_a, 'table', 'k1', 'Produto · 6-11X', tbl.id)) = 'ok' from ids, tbl;
insert into results select 'link to another company table refused',
  pg_temp.err(format('insert into public.valor_links (organization_id, kind, external_key, external_label, target_id) values (%L, %L, %L, %L, %L)',
    org_b, 'table', 'k1', 'Produto · 6-11X', tbl.id)) like '%valor_link_target_not_in_company%' from ids, tbl;
insert into results select 'link kind other than table refused',
  pg_temp.err(format('insert into public.valor_links (organization_id, kind, external_key, external_label, target_id) values (%L, %L, %L, %L, %L)',
    org_a, 'seller', 'k2', 'x', tbl.id)) like '%check%' from ids, tbl;

-- Tenants (even the company's administrator) reach nothing directly.
set local role authenticated;
select pg_temp.act_as(admin_a) from ids;
insert into results values ('admin cannot read the login table', pg_temp.err('select count(*) from public.valor_portal_credentials') like '%permission denied%');
insert into results values ('admin cannot read the links table', pg_temp.err('select count(*) from public.valor_links') like '%permission denied%');
insert into results select 'admin cannot read the secret',
  pg_temp.err(format('select public.valor_portal_credential_secret(%L)', org_a)) like '%permission denied%' from ids;
insert into results select 'admin cannot save directly',
  pg_temp.err(format('select public.valor_portal_save_credential(null, %L, %L, %L)', org_a, 'x@empresa.teste', 'senha-ficticia-04')) like '%permission denied%' from ids;
insert into results select 'admin cannot set the start day',
  pg_temp.err(format('select public.valor_portal_set_import_from(null, %L, %L)', org_a, '2026-08-01')) like '%permission denied%' from ids;
insert into results select 'admin cannot record a test',
  pg_temp.err(format('select public.valor_portal_record_test(%L, true, %L)', org_a, 'ok')) like '%permission denied%' from ids;
reset role;

select check_name, ok from results order by ok, check_name;
do $$ begin
  if exists (select 1 from results where ok is not true) then raise exception 'valor portal contract failed'; end if;
  if (select count(*) from results) < 28 then raise exception 'valor portal contract incomplete'; end if;
end $$;

rollback;

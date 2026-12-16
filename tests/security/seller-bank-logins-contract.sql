-- Contract test for 20261216000000_seller_bank_logins_v1: supervisor and up read and write their company's bank logins;
-- a seller (agent) reads and writes none; another company sees nothing and cannot point at this company's seller or
-- bank; nothing is deleted; one active login per bank; the company of a row never changes.
-- Fictitious logins. One transaction, rolled back.
--   psql -v ON_ERROR_STOP=1 -f tests/security/seller-bank-logins-contract.sql

begin;

create temp table ids as
select '00000000-0000-4000-8000-00000000c0b1'::uuid as org_a,
       '00000000-0000-4000-8000-0000000bb004'::uuid as org_b,
       (select id from auth.users where email = 'supervisor@corban-teste.local') as sup_a,
       (select id from auth.users where email = 'vendedor@corban-teste.local') as agent_a,
       '00000000-0000-4000-8000-0000000c0801'::uuid as seller_a,
       '00000000-0000-4000-8000-0000000b0001'::uuid as bank_a;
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
select org_b, 'Empresa B Logins', 'logins-' || gen_random_uuid(), 'starter', true from ids;

set local role authenticated;
select pg_temp.act_as(sup_a) from ids;
insert into results select 'supervisor inserts',
  pg_temp.err(format('insert into public.seller_bank_logins (organization_id, seller_id, bank_id, login, certificate_number, certificate_valid_until) values (%L, %L, %L, %L, %L, %L)',
    org_a, seller_a, bank_a, '  Login.Teste ', 'CERT-001', '2027-06-30')) = 'ok' from ids;
insert into results select 'login trimmed and normalized', login = 'Login.Teste' and login_normalized = 'login.teste' and created_by = (select sup_a from ids)
  from public.seller_bank_logins where login_normalized = 'login.teste';
insert into results select 'same login twice in the bank refused',
  pg_temp.err(format('insert into public.seller_bank_logins (organization_id, seller_id, bank_id, login) values (%L, %L, %L, %L)', org_a, seller_a, bank_a, 'LOGIN.TESTE')) like '%seller_bank_logins_active_key%' from ids;
insert into results select 'supervisor updates', pg_temp.err($q$update public.seller_bank_logins set note = 'Loja centro' where login_normalized = 'login.teste'$q$) = 'ok';
insert into results select 'supervisor deactivates', pg_temp.err($q$update public.seller_bank_logins set is_active = false where login_normalized = 'login.teste'$q$) = 'ok';
insert into results select 'same login again after deactivating',
  pg_temp.err(format('insert into public.seller_bank_logins (organization_id, seller_id, bank_id, login) values (%L, %L, %L, %L)', org_a, seller_a, bank_a, 'login.teste')) = 'ok' from ids;
insert into results select 'delete not allowed', pg_temp.err($q$delete from public.seller_bank_logins where login_normalized = 'login.teste'$q$) like '%permission denied%';
insert into results select 'company never changes',
  pg_temp.err(format('update public.seller_bank_logins set organization_id = %L where login_normalized = %L', org_b, 'login.teste')) <> 'ok' from ids;
insert into results select 'cannot write for another company',
  pg_temp.err(format('insert into public.seller_bank_logins (organization_id, seller_id, bank_id, login) values (%L, %L, %L, %L)', org_b, seller_a, bank_a, 'x')) <> 'ok' from ids;

select pg_temp.act_as(agent_a) from ids;
insert into results select 'seller reads none', count(*) = 0 from public.seller_bank_logins;
insert into results select 'seller cannot insert',
  pg_temp.err(format('insert into public.seller_bank_logins (organization_id, seller_id, bank_id, login) values (%L, %L, %L, %L)', org_a, seller_a, bank_a, 'y')) like '%row-level security%' from ids;
reset role;

select check_name, ok from results order by ok, check_name;
do $$ begin
  if exists (select 1 from results where ok is not true) then raise exception 'seller bank logins contract failed'; end if;
  if (select count(*) from results) < 11 then raise exception 'seller bank logins contract incomplete'; end if;
end $$;

rollback;

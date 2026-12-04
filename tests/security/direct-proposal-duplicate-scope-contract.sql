-- Contract test for 20261204120000_direct_proposal_duplicate_scope_v1. create_direct_proposal with a bank + ADE that
-- already exists must hand back the existing contract only to a caller who may see it; for anyone else it refuses with
-- 'proposal_already_exists' (the same refusal as the broker portal), with no id, and creates nothing.
-- Profiles: admin of A (sees all), Vendedor (own scope, linked to the seller record seller_v1).
-- One transaction, rolled back.
--   psql -v ON_ERROR_STOP=1 -f tests/security/direct-proposal-duplicate-scope-contract.sql

begin;

create temp table ids as
select '00000000-0000-4000-8000-00000000c0b1'::uuid as org_a,
       '00000000-0000-4000-8000-0000000c0302'::uuid as tv,
       '00000000-0000-4000-8000-0000000c0801'::uuid as seller_v1,
       '00000000-0000-4000-8000-0000000c0802'::uuid as seller_free,
       (select id from auth.users where email = 'admin@corban-teste.local') as admin_a,
       (select id from auth.users where email = 'vendedor@corban-teste.local') as v1;
grant select on ids to authenticated;
create temp table results (check_name text, ok boolean not null);
grant insert, select on results to authenticated;
create temp table made (label text, id uuid, duplicate boolean);
grant insert, select on made to authenticated;

create function pg_temp.act_as(p_user uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', 'authenticated')::text, true);
$$;
create function pg_temp.err(p_sql text) returns text language plpgsql as $$
begin execute p_sql; return 'ok'; exception when others then return sqlerrm; end $$;
grant execute on function pg_temp.err(text) to authenticated;
create function pg_temp.id(p_label text) returns uuid language sql as $$ select id from made where label = p_label $$;
grant execute on function pg_temp.id(text) to authenticated;
-- Calls create_direct_proposal and records the answer under p_label (12-argument form, as the screens call it).
create function pg_temp.create(p_label text, p_client uuid, p_seller uuid, p_ade text) returns text language plpgsql as $$
begin
  insert into made select p_label, d.proposal_id, d.duplicate
  from public.create_direct_proposal((select org_a from ids), p_client, (select tv from ids), p_seller,
                                     1000, 950, 25, 120, p_ade, 'submitted', null::uuid, null::jsonb) d;
  return 'ok';
exception when others then return sqlerrm;
end $$;
grant execute on function pg_temp.create(text, uuid, uuid, text) to authenticated;

update public.commercial_sellers set user_id = (select v1 from ids) where id = (select seller_v1 from ids);

-- The admin registers two contracts: one out of the Vendedor's scope (unlinked seller), one of the Vendedor.
select pg_temp.act_as((select admin_a from ids));
set local role authenticated;
insert into made select 'client_admin', u.client_id, null from public.upsert_client((select org_a from ids), '11144477735', 'Cliente Duplicado Teste', '68999770044', null, 'manual') u;
insert into results select 'fixture: admin creates the out-of-scope contract',
  pg_temp.create('hidden', pg_temp.id('client_admin'), (select seller_free from ids), 'DUPSC-1') = 'ok';
insert into results select 'fixture: admin creates the Vendedor''s contract',
  pg_temp.create('mine', pg_temp.id('client_admin'), (select seller_v1 from ids), 'DUPSC-2') = 'ok';
reset role;

-- The Vendedor, with a client of their own.
select pg_temp.act_as((select v1 from ids));
set local role authenticated;
insert into made select 'client_v1', u.client_id, null from public.upsert_client((select org_a from ids), '52998224725', 'Cliente Vendedor Duplicado Teste', '68999770045', null, 'manual') u;
insert into results select 'fixture: the Vendedor cannot see the out-of-scope contract',
  not exists (select 1 from public.proposals_v2 where id = pg_temp.id('hidden'));

insert into results select 'out of scope: refused with proposal_already_exists',
  pg_temp.create('try_hidden', pg_temp.id('client_v1'), (select seller_v1 from ids), 'DUPSC-1') ~ 'proposal_already_exists';
insert into results select 'out of scope: no id handed back', pg_temp.id('try_hidden') is null;

insert into results select 'visible duplicate: answered',
  pg_temp.create('try_mine', pg_temp.id('client_v1'), (select seller_v1 from ids), 'DUPSC-2') = 'ok';
insert into results select 'visible duplicate: the existing contract, flagged duplicate',
  (select id = pg_temp.id('mine') and duplicate from made where label = 'try_mine');

insert into results select 'new ADE: created as before',
  pg_temp.create('new_v1', pg_temp.id('client_v1'), (select seller_v1 from ids), 'DUPSC-3') = 'ok';
insert into results select 'new ADE: not flagged duplicate', (select not duplicate from made where label = 'new_v1');
reset role;

-- The admin sees everything: the existing contract comes back.
select pg_temp.act_as((select admin_a from ids));
set local role authenticated;
insert into results select 'admin duplicate: answered',
  pg_temp.create('admin_again', pg_temp.id('client_admin'), null, 'DUPSC-1') = 'ok';
insert into results select 'admin duplicate: the existing contract, flagged duplicate',
  (select id = pg_temp.id('hidden') and duplicate from made where label = 'admin_again');
reset role;

-- Nothing was duplicated: one contract per ADE.
insert into results select 'one contract per ADE',
  (select count(*) from public.proposal_external_identities e
    where e.organization_id = (select org_a from ids) and e.external_proposal_number in ('DUPSC-1', 'DUPSC-2', 'DUPSC-3')) = 3;

select check_name, ok from results order by ok, check_name;
do $$ begin
  if exists (select 1 from results where ok is not true) then raise exception 'direct proposal duplicate scope contract failed'; end if;
  raise notice 'direct proposal duplicate scope contract: % checks ok', (select count(*) from results);
end $$;

rollback;

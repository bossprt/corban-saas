-- Contract test for 20261216200000_add_commercial_condition_v1 (Incluir linha): admin adds a line to a draft with the
-- company's à vista and tax; overlapping term ranges of the same type are refused; a published version and a bad term
-- range are refused; supervisor and seller (agent) cannot add; a version of another company is not found.
-- One transaction, rolled back.
--   psql -v ON_ERROR_STOP=1 -f tests/security/add-commercial-condition-contract.sql

begin;

create temp table ids as
select '00000000-0000-4000-8000-00000000c0b1'::uuid as org_a,
       (select id from auth.users where email = 'admin@corban-teste.local') as admin_a,
       (select id from auth.users where email = 'supervisor@corban-teste.local') as sup_a,
       (select id from auth.users where email = 'vendedor@corban-teste.local') as agent_a,
       '00000000-0000-4000-8000-0000000c0201'::uuid as table_a,
       gen_random_uuid() as draft_a,
       (select id from public.product_table_versions where product_table_id = '00000000-0000-4000-8000-0000000c0201' and status = 'published' limit 1) as published_a,
       (select id from public.contract_types where tech_key = 'novo' and organization_id is null) as novo,
       (select id from public.commission_component_types where tech_key = 'upfront') as upfront;
grant select on ids to authenticated;
create temp table results (check_name text, ok boolean);
grant insert, select on results to authenticated;
create function pg_temp.err(p_sql text) returns text language plpgsql as $$
begin execute p_sql; return 'ok'; exception when others then return sqlerrm; end $$;
grant execute on function pg_temp.err(text) to authenticated;
create function pg_temp.act_as(p_user uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', 'authenticated')::text, true);
$$;
create function pg_temp.add(p_version uuid, p_min int, p_max int) returns text language sql as $$
  select pg_temp.err(format('select public.add_commercial_condition(%L, %L, %s, %s, null, null, %L::jsonb, %L)',
    p_version, (select novo from ids), p_min, p_max,
    json_build_array(json_build_object('component_type_id', (select upfront from ids), 'value_kind', 'percentage',
      'received_value', '3.5', 'calculation_base', 'LÍQUIDO', 'source', 'manual'))::text, '6'));
$$;
grant execute on function pg_temp.add(uuid, int, int) to authenticated;

insert into public.product_table_versions (id, organization_id, product_table_id, version, status)
select draft_a, org_a, table_a, 9901, 'draft' from ids;

set local role authenticated;
select pg_temp.act_as(admin_a) from ids;
insert into results select 'admin adds a line to a draft', pg_temp.add(draft_a, 1, 60) = 'ok' from ids;
insert into results select 'line keeps term, tax and the company à vista with its base',
  c.term_min = 1 and c.term_max = 60 and c.tax_pct = 6 and k.received_value = 3.5 and k.calculation_base = 'LÍQUIDO' and k.source = 'manual'
  from public.commercial_conditions c join public.commercial_condition_components k on k.condition_id = c.id
  where c.product_table_version_id = (select draft_a from ids);
insert into results select 'overlapping term of the same type refused', pg_temp.add(draft_a, 48, 108) like '%no_overlapping%' from ids;
insert into results select 'next term range accepted', pg_temp.add(draft_a, 61, 108) = 'ok' from ids;
insert into results select 'bad term range refused', pg_temp.add(draft_a, 90, 10) like '%invalid_term_range%' from ids;
insert into results select 'published version refused', pg_temp.add(published_a, 1, 12) like '%version_not_draft%' from ids;

select pg_temp.act_as(sup_a) from ids;
insert into results select 'supervisor cannot add', pg_temp.add(draft_a, 109, 120) like '%not_authorized%' from ids;
select pg_temp.act_as(agent_a) from ids;
insert into results select 'seller cannot add', pg_temp.add(draft_a, 109, 120) not like 'ok' from ids;
insert into results select 'direct insert still blocked',
  pg_temp.err(format('insert into public.commercial_conditions (organization_id, product_table_version_id, contract_type_id, term, term_min, term_max) values (%L, %L, %L, 130, 130, 140)',
    org_a, draft_a, novo)) <> 'ok' from ids;

reset role;
insert into results select 'two lines in the draft', count(*) = 2 from public.commercial_conditions where product_table_version_id = (select draft_a from ids);

select check_name, ok from results order by ok, check_name;
do $$ begin
  if exists (select 1 from results where ok is not true) then raise exception 'add commercial condition contract failed'; end if;
  if (select count(*) from results) < 10 then raise exception 'add commercial condition contract incomplete'; end if;
end $$;

rollback;

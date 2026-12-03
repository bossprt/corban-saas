-- Contract test for 20261203003522_ai_assistant_v1 (AI assistant stage 1, ADR-0074). One transaction, rolled back.
--   psql -v ON_ERROR_STOP=1 -f tests/security/ai-assistant-contract.sql
-- Fixtures created here: company A (seed test company) and company B, users: admin of A, seller of A, member of A and B.

begin;

create temp table ids as
select '00000000-0000-4000-8000-00000000c0b1'::uuid as org_a,
       '00000000-0000-4000-8000-0000000a10b2'::uuid as org_b,
       (select id from auth.users where email = 'admin@corban-teste.local') as admin_a,
       '00000000-0000-4000-8000-0000000a1e01'::uuid as seller_a,
       '00000000-0000-4000-8000-0000000a1e02'::uuid as both_ab,
       '00000000-0000-4000-8000-0000000a1f01'::uuid as q1,
       '00000000-0000-4000-8000-0000000a1f02'::uuid as q2,
       '00000000-0000-4000-8000-0000000a1f03'::uuid as q3;
grant select on ids to authenticated, service_role;
create temp table results (check_name text, ok boolean);
grant insert, select on results to authenticated, service_role;

insert into auth.users (id, instance_id, aud, role, email, encrypted_password, email_confirmed_at, created_at, updated_at, raw_app_meta_data, raw_user_meta_data)
select u, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', e, '', now(), now(), now(), '{}', '{}'
from (values ((select seller_a from ids), 'ai-seller-a@corban-teste.local'), ((select both_ab from ids), 'ai-both@corban-teste.local')) v(u, e);
insert into public.organizations (id, name, document) select org_b, 'Empresa B IA teste', '11222333000181' from ids;
insert into public.organization_memberships (organization_id, user_id, role, status)
select org_a, seller_a, 'agent', 'active' from ids
union all select org_a, both_ab, 'agent', 'active' from ids
union all select org_b, both_ab, 'admin', 'active' from ids;

create function pg_temp.act_as(p_user uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', 'authenticated')::text, true);
$$;
create function pg_temp.err(p_sql text) returns text language plpgsql as $$
begin execute p_sql; return 'ok'; exception when others then return sqlerrm; end $$;
grant execute on function pg_temp.err(text) to authenticated, service_role;

-- ---------------------------------------------------------------- admin-only settings
select pg_temp.act_as((select seller_a from ids));
set local role authenticated;
insert into results select 'non-admin cannot turn the company on',
  pg_temp.err(format('select public.ai_assistant_set_org(%L, true, 100)', (select org_a from ids))) like '%not_authorized%';
insert into results select 'non-admin cannot enable a member',
  pg_temp.err(format('select public.ai_assistant_set_member(%L, %L, true, 10)', (select org_a from ids), (select seller_a from ids))) like '%not_authorized%';
insert into results select 'non-admin cannot list members',
  pg_temp.err(format('select * from public.ai_assistant_members_list(%L)', (select org_a from ids))) like '%not_authorized%';
insert into results select 'authenticated cannot run metering functions',
  pg_temp.err(format('select public.ai_assistant_begin(%L, %L, %L)', (select org_a from ids), (select seller_a from ids), (select q1 from ids))) like '%permission denied%';
insert into results select 'authenticated cannot read the ledger',
  pg_temp.err('select count(*) from public.ai_usage_operations') like '%permission denied%';
insert into results select 'authenticated cannot write events',
  pg_temp.err('insert into public.ai_usage_events(operation_id, kind, credits) values (gen_random_uuid(), ''settled'', 0)') like '%permission denied%';
reset role;

select pg_temp.act_as((select admin_a from ids));
set local role authenticated;
insert into results select 'admin of A cannot enable a user of B only',
  pg_temp.err(format('select public.ai_assistant_set_member(%L, %L, true, 10)', (select org_b from ids), (select both_ab from ids))) like '%not_authorized%';
insert into results select 'admin turns the company on (cap 30)',
  pg_temp.err(format('select public.ai_assistant_set_org(%L, true, 30)', (select org_a from ids))) = 'ok';
insert into results select 'admin enables the seller with limit 20',
  pg_temp.err(format('select public.ai_assistant_set_member(%L, %L, true, 20)', (select org_a from ids), (select seller_a from ids))) = 'ok';
insert into results select 'admin enables the A/B member in A with limit 20',
  pg_temp.err(format('select public.ai_assistant_set_member(%L, %L, true, 20)', (select org_a from ids), (select both_ab from ids))) = 'ok';
insert into results select 'admin is not enabled automatically',
  (select (public.ai_assistant_my_status((select org_a from ids)))->>'reason') = 'ai_not_enabled';
reset role;

-- ---------------------------------------------------------------- metering as the server (service_role)
set local role service_role;
insert into results select 'admin without own row cannot begin',
  pg_temp.err(format('select public.ai_assistant_begin(%L, %L, gen_random_uuid())', (select org_a from ids), (select admin_a from ids))) like '%ai_not_enabled%';
insert into results select 'user not member of B cannot begin in B',
  pg_temp.err(format('select public.ai_assistant_begin(%L, %L, gen_random_uuid())', (select org_b from ids), (select seller_a from ids))) like '%ai_not_member%';
insert into results select 'begin creates the question once',
  (select (public.ai_assistant_begin((select org_a from ids), (select seller_a from ids), (select q1 from ids)))->>'created') = 'true';
insert into results select 'begin again does not create it',
  (select (public.ai_assistant_begin((select org_a from ids), (select seller_a from ids), (select q1 from ids)))->>'created') = 'false';
insert into results select 'another user cannot reuse the question id',
  pg_temp.err(format('select public.ai_assistant_begin(%L, %L, %L)', (select org_a from ids), (select both_ab from ids), (select q1 from ids))) like '%ai_question_conflict%';

create temp table ops (label text, id uuid);
grant insert, select on ops to service_role;
insert into ops select 'op1', public.ai_assistant_reserve((select org_a from ids), (select seller_a from ids), (select q1 from ids), 1, 'claude-haiku-5-5', 'v1', 8);
insert into results select 'same reservation again returns the same operation',
  public.ai_assistant_reserve((select org_a from ids), (select seller_a from ids), (select q1 from ids), 1, 'claude-haiku-5-5', 'v1', 8) = (select id from ops where label = 'op1');
insert into results select 'same attempt with other values conflicts',
  pg_temp.err(format('select public.ai_assistant_reserve(%L, %L, %L, 1, ''claude-haiku-5-5'', ''v1'', 9)', (select org_a from ids), (select seller_a from ids), (select q1 from ids))) like '%ai_reserve_conflict%';
insert into results select 'a second call while one is in flight is refused',
  pg_temp.err(format('select public.ai_assistant_reserve(%L, %L, %L, 2, ''claude-haiku-5-5'', ''v1'', 1)', (select org_a from ids), (select seller_a from ids), (select q1 from ids))) like '%ai_call_in_flight%';
insert into results select 'the in-flight rule spans companies (A/B member)',
  (select (public.ai_assistant_begin((select org_a from ids), (select both_ab from ids), (select q3 from ids)))->>'created') = 'true';
reset role;

-- settle after revocation still records the cost
select pg_temp.act_as((select admin_a from ids));
set local role authenticated;
select public.ai_assistant_set_member((select org_a from ids), (select seller_a from ids), false, 20);
reset role;
set local role service_role;
insert into results select 'settle works after the member was disabled',
  pg_temp.err(format('select public.ai_assistant_settle(%L, ''settled'', 100, 0, 0, 50, 1400, 1)', (select id from ops where label = 'op1'))) = 'ok';
insert into results select 'identical settle again is idempotent',
  pg_temp.err(format('select public.ai_assistant_settle(%L, ''settled'', 100, 0, 0, 50, 1400, 1)', (select id from ops where label = 'op1'))) = 'ok';
insert into results select 'conflicting settle is refused',
  pg_temp.err(format('select public.ai_assistant_settle(%L, ''settled'', 100, 0, 0, 50, 1400, 2)', (select id from ops where label = 'op1'))) like '%ai_settle_conflict%';
insert into results select 'negative usage is refused',
  pg_temp.err(format('select public.ai_assistant_settle(%L, ''settled'', -1, 0, 0, 0, 0, 0)', (select id from ops where label = 'op1'))) like '%ai_invalid_request%';
insert into results select 'disabled member cannot reserve again',
  pg_temp.err(format('select public.ai_assistant_reserve(%L, %L, %L, 2, ''claude-haiku-5-5'', ''v1'', 1)', (select org_a from ids), (select seller_a from ids), (select q1 from ids))) like '%ai_not_enabled%';
reset role;

select pg_temp.act_as((select admin_a from ids));
set local role authenticated;
select public.ai_assistant_set_member((select org_a from ids), (select seller_a from ids), true, 20);
reset role;
set local role service_role;
-- limit: used 1 (settled), limit 20 -> 19 more fit, 20 do not
insert into results select 'reserve beyond the user limit is refused',
  pg_temp.err(format('select public.ai_assistant_reserve(%L, %L, %L, 2, ''claude-haiku-5-5'', ''v1'', 20)', (select org_a from ids), (select seller_a from ids), (select q1 from ids))) like '%ai_limit_reached%';
insert into ops select 'op2', public.ai_assistant_reserve((select org_a from ids), (select seller_a from ids), (select q1 from ids), 2, 'claude-haiku-5-5', 'v1', 19);
select public.ai_assistant_settle((select id from ops where label = 'op2'), 'unknown', 0, 0, 0, 0, 0, 0);
insert into results select 'unknown counts the full reservation and still blocks new calls',
  pg_temp.err(format('select public.ai_assistant_reserve(%L, %L, %L, 3, ''claude-haiku-5-5'', ''v1'', 1)', (select org_a from ids), (select seller_a from ids), (select q1 from ids))) like '%ai_call_in_flight%';
insert into results select 'reconcile with evidence unblocks and replaces the value',
  pg_temp.err(format('select public.ai_assistant_reconcile(%L, 10, 0, 0, 5, 140, 1, ''export console 02/12'')', (select id from ops where label = 'op2'))) = 'ok';
insert into results select 'a late settle after reconcile conflicts',
  pg_temp.err(format('select public.ai_assistant_settle(%L, ''settled'', 10, 0, 0, 5, 140, 1)', (select id from ops where label = 'op2'))) like '%ai_settle_conflict%';
insert into results select 'company cap (30) counts every user: A/B member reserve of 29 is refused (seller used 2)',
  pg_temp.err(format('select public.ai_assistant_reserve(%L, %L, %L, 1, ''claude-haiku-5-5'', ''v1'', 29)', (select org_a from ids), (select both_ab from ids), (select q3 from ids))) like '%ai_org_cap_reached%'
  or pg_temp.err(format('select public.ai_assistant_reserve(%L, %L, %L, 1, ''claude-haiku-5-5'', ''v1'', 29)', (select org_a from ids), (select both_ab from ids), (select q3 from ids))) like '%ai_limit_reached%';
insert into results select 'reconcile of a fresh operation without outcome is refused',
  pg_temp.err(format('select public.ai_assistant_reconcile(%L, 0, 0, 0, 0, 0, 0, ''x'')',
    public.ai_assistant_reserve((select org_a from ids), (select seller_a from ids), (select q1 from ids), 3, 'claude-haiku-5-5', 'v1', 1))) like '%ai_operation_not_stale%';
select public.ai_assistant_close_question((select q1 from ids), 'done');
insert into results select 'a closed question gets no new reservation',
  pg_temp.err(format('select public.ai_assistant_reserve(%L, %L, %L, 4, ''claude-haiku-5-5'', ''v1'', 1)', (select org_a from ids), (select seller_a from ids), (select q1 from ids))) like '%ai_question_closed%'
  or pg_temp.err(format('select public.ai_assistant_reserve(%L, %L, %L, 4, ''claude-haiku-5-5'', ''v1'', 1)', (select org_a from ids), (select seller_a from ids), (select q1 from ids))) like '%ai_call_in_flight%';
insert into results select 'operations are append-only even for the server',
  pg_temp.err(format('update public.ai_usage_operations set reserved_credits = 1 where id = %L', (select id from ops where label = 'op1'))) like '%permission denied%'
  or pg_temp.err(format('update public.ai_usage_operations set reserved_credits = 1 where id = %L', (select id from ops where label = 'op1'))) like '%append_only%';
reset role;
insert into results select 'owner path: update is blocked by the trigger',
  pg_temp.err(format('update public.ai_usage_operations set reserved_credits = 1 where id = %L', (select id from ops where label = 'op1'))) like '%ai_history_is_append_only%';
insert into results select 'owner path: delete is blocked by the trigger',
  pg_temp.err('delete from public.ai_usage_events') like '%ai_history_is_append_only%';
insert into results select 'owner path: truncate is blocked by the trigger',
  pg_temp.err('truncate public.ai_usage_events cascade') like '%ai_history_is_append_only%';

-- one unresolved call per user on the whole platform: the A/B member has a call open in A, so B refuses
insert into ops select 'op_ab', public.ai_assistant_reserve((select org_a from ids), (select both_ab from ids), (select q3 from ids), 1, 'claude-haiku-5-5', 'v1', 1);
reset role;
select pg_temp.act_as((select both_ab from ids));
set local role authenticated;
select public.ai_assistant_set_org((select org_b from ids), true, 100);
select public.ai_assistant_set_member((select org_b from ids), (select both_ab from ids), true, 50);
reset role;
set local role service_role;
select public.ai_assistant_begin((select org_b from ids), (select both_ab from ids), (select q2 from ids));
insert into results select 'a call open in A blocks a new call in B for the same user',
  pg_temp.err(format('select public.ai_assistant_reserve(%L, %L, %L, 1, ''claude-haiku-5-5'', ''v1'', 1)', (select org_b from ids), (select both_ab from ids), (select q2 from ids))) like '%ai_call_in_flight%';
select public.ai_assistant_settle((select id from ops where label = 'op_ab'), 'settled', 1, 0, 0, 1, 24, 1);
insert into results select 'after it is settled, B accepts the call with its own limits',
  pg_temp.err(format('select public.ai_assistant_reserve(%L, %L, %L, 1, ''claude-haiku-5-5'', ''v1'', 1)', (select org_b from ids), (select both_ab from ids), (select q2 from ids))) = 'ok';
reset role;

-- rate limit: 10 questions per minute per user
set local role service_role;
insert into results select 'the 11th question in a minute is refused',
  (select count(*) from generate_series(1, 11) g where pg_temp.err(format('select public.ai_assistant_begin(%L, %L, gen_random_uuid())', (select org_a from ids), (select both_ab from ids))) like '%ai_rate_limited%') >= 1;
reset role;

-- my_status shows usage for the user, never another company's data
select pg_temp.act_as((select seller_a from ids));
set local role authenticated;
insert into results select 'my_status of the seller shows the month usage',
  (select (public.ai_assistant_my_status((select org_a from ids)))->>'used_month')::int >= 2;
insert into results select 'my_status in a company the user is not in is refused',
  pg_temp.err(format('select public.ai_assistant_my_status(%L)', (select org_b from ids))) like '%not_authorized%';
reset role;

select check_name, ok from results order by ok, check_name;
do $$ begin
  if exists (select 1 from results where not ok or ok is null) then raise exception 'ai assistant contract failed'; end if;
end $$;
rollback;

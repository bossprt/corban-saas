-- Contract test for 20261205150000_valor_auto_search_v1: the company's system account ("Sistema — busca automática")
-- cannot be taken over (no password, no invitation, no role or status change, its role cannot be edited or given to
-- someone else), is hidden from the team list, has no financial permission, and the run, pause and switch functions are
-- closed to tenants. One lease per company; two refused logins pause; saving the login again clears it; a move happens
-- only from the state the search saw. Fictitious data. One transaction, rolled back.
--   psql -v ON_ERROR_STOP=1 -f tests/security/valor-auto-search-contract.sql

begin;

create temp table ids as
select '00000000-0000-4000-8000-00000000c0b1'::uuid as org_a,
       (select id from auth.users where email = 'admin@corban-teste.local') as admin_a,
       gen_random_uuid() as sys_user;
grant select on ids to authenticated;
create temp table results (check_name text, ok boolean);
grant insert, select on results to authenticated;
create function pg_temp.err(p_sql text) returns text language plpgsql as $$
begin execute p_sql; return 'ok'; exception when others then return sqlerrm; end $$;
grant execute on function pg_temp.err(text) to authenticated;
create function pg_temp.act_as(p_user uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', 'authenticated')::text, true);
$$;

-- A login made like the server does (reserved domain), then the provisioning.
insert into auth.users (id, instance_id, aud, role, email, email_confirmed_at, created_at, updated_at, raw_app_meta_data, raw_user_meta_data)
select sys_user, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'sistema.teste@corban-sistema.invalid', now(), now(), now(), '{}', '{}' from ids;
insert into results select 'a regular login cannot be provisioned',
  pg_temp.err(format('select public.valor_auto_provision(%L, %L)', org_a, admin_a)) like '%valor_auto_user_not_fresh%' from ids;
create temp table sys as select public.valor_auto_provision(org_a, sys_user) as role_id from ids;
grant select on sys to authenticated;
create temp table sys_m as select m.id from public.organization_memberships m, ids where m.user_id = ids.sys_user;
grant select on sys_m to authenticated;
insert into results select 'provisioned once only',
  pg_temp.err(format('select public.valor_auto_provision(%L, %L)', org_a, sys_user)) like '%valor_auto_account_exists%' from ids;
insert into results select 'role is agent with scope all',
  r.tier = 'agent' and r.scope = 'all' and r.is_system from public.organization_roles r, sys where r.id = sys.role_id;
insert into results select 'role has no financial, payout, settings, team or integration permission',
  not exists (select 1 from public.organization_roles r, sys, unnest(r.permissions) p where r.id = sys.role_id
              and split_part(p, '.', 1) in ('financeiro', 'repasse', 'configuracoes', 'equipe', 'integracoes', 'relatorios'))
  from (select 1) x;
insert into results select 'membership never receives leads', not m.receives_leads from public.organization_memberships m, sys_m where m.id = sys_m.id;
insert into results select 'service role cannot change the membership either',
  pg_temp.err(format('update public.organization_memberships set status = %L where id = %L', 'inactive', id)) like '%system_account_protected%' from sys_m;
insert into results select 'service role cannot delete the membership',
  pg_temp.err(format('delete from public.organization_memberships where id = %L', id)) like '%system_account_protected%' from sys_m;
insert into results select 'no membership in another company',
  pg_temp.err(format('insert into public.organization_memberships (organization_id, user_id, role) values (%L, %L, %L)',
    '00000000-0000-4000-8000-0000000bb003', sys_user, 'agent')) like '%system_account_protected%' from ids;

-- Lease: one running run per company; heartbeat and finish need the token.
create temp table run as select * from public.valor_auto_acquire((select org_a from ids), 'auto', 120);
insert into results select 'lease acquired', count(*) = 1 from run;
insert into results select 'second lease refused', (select count(*) from public.valor_auto_acquire((select org_a from ids), 'manual', 120)) = 0;
insert into results select 'heartbeat with a wrong token refused', public.valor_auto_heartbeat(run_id, gen_random_uuid(), 120) = false from run;
insert into results select 'heartbeat with the token', public.valor_auto_heartbeat(run_id, token, 120) from run;
insert into results select 'finish', public.valor_auto_finish(run_id, token, 'done', '{"created":2,"waiting":3}', 'ok') from run;
insert into results select 'counts kept', r.created_count = 2 and r.waiting_count = 3 and r.status = 'done' from public.valor_auto_runs r, run where r.id = run.run_id;
update public.valor_auto_runs set status = 'running', finished_at = null, lease_until = now() - interval '1 minute' where id = (select run_id from run);
insert into results select 'expired lease is taken over', (select count(*) from public.valor_auto_acquire((select org_a from ids), 'auto', 120)) = 1;
insert into results select 'expired run marked abandoned', r.status = 'abandoned' from public.valor_auto_runs r, run where r.id = run.run_id;

-- Portal login refusals pause; saving the login clears.
select public.valor_portal_save_credential(admin_a, org_a, 'operador@empresa.teste', 'senha-ficticia-01') from ids;
insert into results select 'switch needs the account first',
  pg_temp.err(format('select public.valor_auto_set_enabled(null, %L, true)', '00000000-0000-4000-8000-0000000bb003')) like '%valor_auto_account_missing%';
select public.valor_auto_set_enabled(admin_a, org_a, true) from ids;
insert into results select 'company is due when on', (select org_a from ids) in (select public.valor_auto_due_companies());
insert into results select 'one refusal does not pause', public.valor_portal_record_signin(org_a, 'rejected') = false from ids;
insert into results select 'timeout does not count', public.valor_portal_record_signin(org_a, 'timeout') = false from ids;
insert into results select 'second refusal pauses', public.valor_portal_record_signin(org_a, 'rejected') = true from ids;
insert into results select 'paused company is not due', (select org_a from ids) not in (select public.valor_auto_due_companies());
insert into results select 'success does not clear a pause', public.valor_portal_record_signin(org_a, 'ok') = true from ids;
select public.valor_portal_save_credential(admin_a, org_a, 'operador@empresa.teste', 'senha-ficticia-02') from ids;
insert into results select 'saving the login clears the pause', c.auto_paused_at is null and c.signin_refusals = 0
  from public.valor_portal_credentials c, ids where c.organization_id = ids.org_a;

-- History name.
insert into results select 'history shows the system name',
  (select email from public.member_emails_service(array[sys_user])) = 'Sistema — busca automática' from ids;

-- The company's administrator.
set local role authenticated;
select pg_temp.act_as(admin_a) from ids;
insert into results select 'admin does not see it in the team list', not exists (select 1 from public.organization_memberships m, ids where m.user_id = ids.sys_user);
insert into results select 'admin cannot set its password',
  pg_temp.err(format('select public.authorize_member_password(%L)', id)) like '%email_has_other_access%' from sys_m;
insert into results select 'admin cannot invite its e-mail',
  pg_temp.err(format('select public.check_login_email(%L, %L)', org_a, 'sistema.teste@corban-sistema.invalid')) <> 'ok' from ids;
insert into results select 'admin cannot change its role',
  pg_temp.err(format('select public.set_member_role(%L, %L)', id, 'admin')) not in ('ok') from sys_m;
insert into results select 'admin cannot deactivate it',
  pg_temp.err(format('select public.set_member_status(%L, %L)', id, 'inactive')) not in ('ok') from sys_m;
insert into results select 'admin cannot edit its role',
  pg_temp.err(format('select public.save_organization_role(%L, %L, null, %L, %L, %L, %L)', org_a, sys.role_id, 'Robo', 'agent', 'all', '{financeiro.edit}'))
  like '%system_account_protected%' from ids, sys;
insert into results select 'admin cannot give its role to someone else',
  pg_temp.err(format('select public.assign_member_access_role(%L, %L)',
    (select m.id from public.organization_memberships m where m.organization_id = (select org_a from ids) and m.role = 'agent' and m.user_id <> (select sys_user from ids) limit 1), sys.role_id))
  like '%system_account_protected%' from sys;
insert into results values ('admin cannot read the runs', pg_temp.err('select count(*) from public.valor_auto_runs') like '%permission denied%');
insert into results select 'admin cannot take a lease',
  pg_temp.err(format('select public.valor_auto_acquire(%L, %L, 120)', org_a, 'auto')) like '%permission denied%' from ids;
insert into results select 'admin cannot provision',
  pg_temp.err(format('select public.valor_auto_provision(%L, %L)', org_a, admin_a)) like '%permission denied%' from ids;
insert into results select 'admin cannot switch it on directly',
  pg_temp.err(format('select public.valor_auto_set_enabled(null, %L, true)', org_a)) like '%permission denied%' from ids;
insert into results select 'admin cannot record a sign-in',
  pg_temp.err(format('select public.valor_portal_record_signin(%L, %L)', org_a, 'ok')) like '%permission denied%' from ids;
insert into results select 'admin cannot read the system account',
  pg_temp.err(format('select public.valor_auto_account(%L)', org_a)) like '%permission denied%' from ids;

-- Move only from the state the search saw (a contract created by the administrator, as on the screen).
reset role;
create temp table newp as
select p.* from ids, lateral public.create_direct_proposal(ids.org_a,
  (select c.id from public.clients c where c.organization_id = ids.org_a and c.deleted_at is null limit 1),
  (select v.id from public.product_table_versions v where v.organization_id = ids.org_a and v.status = 'published' order by v.id limit 1),
  null, 1000, 1000, 50, 84, null, 'digitization_queue',
  (select cc.contract_type_id from public.commercial_conditions cc where cc.product_table_version_id =
     (select v.id from public.product_table_versions v where v.organization_id = ids.org_a and v.status = 'published' order by v.id limit 1) limit 1),
  null) p;
create temp table kase as select c.id, c.canonical_state, c.current_stage_id from public.operational_cases c, newp where c.proposal_id = newp.proposal_id;
grant select on newp, kase to authenticated;
insert into results select 'fixture contract created', count(*) = 1 from kase;
set local role authenticated;
insert into results select 'move refused when the state changed',
  pg_temp.err(format('select public.move_case_from_state(%L, %L, %L)', id, 'cancelled_x', current_stage_id)) like '%stage_changed_meanwhile%' from kase;
insert into results select 'move from the seen state goes through', pg_temp.err(format('select public.move_case_from_state(%L, %L, %L)', id, canonical_state, current_stage_id)) = 'ok' from kase;
reset role;

-- A member of another company cannot use the move to probe a case.
select pg_temp.act_as((select m.user_id from public.organization_memberships m where m.organization_id <> (select org_a from ids) and m.status = 'active' limit 1));
set local role authenticated;
insert into results select 'other company cannot probe a case',
  pg_temp.err(format('select public.move_case_from_state(%L, %L, %L)', id, 'x', current_stage_id)) like '%operational_case_not_found_or_forbidden%' from kase;
reset role;

select check_name, ok from results order by ok, check_name;
do $$ begin
  if exists (select 1 from results where ok is not true) then raise exception 'valor auto search contract failed'; end if;
  if (select count(*) from results) < 40 then raise exception 'valor auto search contract incomplete'; end if;
end $$;

rollback;

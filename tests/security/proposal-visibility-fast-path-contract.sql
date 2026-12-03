-- Contract test for 20261203052153_proposal_visibility_fast_path_v1 (Contratos page speed). The new SELECT/scope
-- policies of proposals_v2, operational_cases, proposal_commission_calcs and proposal_commission_lines must show every
-- user exactly the rows the previous per-row rules showed. The previous rules are re-evaluated here as the reference
-- (as the table owner, with the same caller), and compared with what the user really reads through RLS.
-- Profiles: admin of A, manager with scope all (non-admin fast path), Financeiro (all), Gerente (branch),
-- Supervisor (team), Vendedor (own, leads none), Vendedor 2 (own, same branch as the Gerente), inactive member,
-- admin of company B only. One transaction, rolled back.
--   psql -v ON_ERROR_STOP=1 -f tests/security/proposal-visibility-fast-path-contract.sql

begin;

create temp table ids as
select '00000000-0000-4000-8000-00000000c0b1'::uuid as org_a,
       '00000000-0000-4000-8000-0000000b10b2'::uuid as org_b,
       '00000000-0000-4000-8000-0000000c0302'::uuid as tv,
       '00000000-0000-4000-8000-0000000c0801'::uuid as seller_v1,
       '00000000-0000-4000-8000-0000000c0802'::uuid as seller_free,
       (select id from auth.users where email = 'admin@corban-teste.local') as admin_a,
       (select id from auth.users where email = 'supervisor@corban-teste.local') as sup,
       (select id from auth.users where email = 'financeiro@corban-teste.local') as fin,
       (select id from auth.users where email = 'vendedor@corban-teste.local') as v1,
       (select id from auth.users where email = 'vendedor2@corban-teste.local') as v2,
       '00000000-0000-4000-8000-0000000b1e01'::uuid as mgr_all,
       '00000000-0000-4000-8000-0000000b1e02'::uuid as gerente,
       '00000000-0000-4000-8000-0000000b1e03'::uuid as inactive_u,
       '00000000-0000-4000-8000-0000000b1e04'::uuid as admin_b,
       '00000000-0000-4000-8000-0000000b1e05'::uuid as no_member,
       '00000000-0000-4000-8000-0000000b1e06'::uuid as admin_norole,
       '00000000-0000-4000-8000-0000000b1e07'::uuid as fin_own,
       '00000000-0000-4000-8000-0000000b1b01'::uuid as branch_1;
grant select on ids to authenticated;
create temp table results (check_name text, ok boolean not null);
grant insert, select on results to authenticated;
create temp table made (label text, id uuid);
grant insert, select on made to authenticated;
create temp table seen (who text, tbl text, id uuid);
grant insert, select on seen to authenticated;

create function pg_temp.act_as(p_user uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', 'authenticated')::text, true);
$$;
create function pg_temp.err(p_sql text) returns text language plpgsql as $$
begin execute p_sql; return 'ok'; exception when others then return sqlerrm; end $$;
grant execute on function pg_temp.err(text) to authenticated;
create function pg_temp.id(p_label text) returns uuid language sql as $$ select id from made where label = p_label $$;
grant execute on function pg_temp.id(text) to authenticated;
create function pg_temp.role_id(p_name text) returns uuid language sql as $$
  select id from public.organization_roles where organization_id = '00000000-0000-4000-8000-00000000c0b1' and name = p_name $$;

-- Fixtures: extra users and company B; the Vendedor seller record belongs to vendedor; the supervisor leads vendedor;
-- the Gerente and vendedor2 share a branch.
insert into auth.users (id, instance_id, aud, role, email, encrypted_password, email_confirmed_at, created_at, updated_at, raw_app_meta_data, raw_user_meta_data)
select u, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', e, '', now(), now(), now(), '{}', '{}'
from (values ((select mgr_all from ids), 'fp-mgr-all@corban-teste.local'), ((select gerente from ids), 'fp-gerente@corban-teste.local'),
             ((select inactive_u from ids), 'fp-inactive@corban-teste.local'), ((select admin_b from ids), 'fp-admin-b@corban-teste.local'),
             ((select no_member from ids), 'fp-no-member@corban-teste.local'), ((select admin_norole from ids), 'fp-admin-norole@corban-teste.local'),
             ((select fin_own from ids), 'fp-fin-own@corban-teste.local')) v(u, e);
insert into public.organizations (id, name, document) select org_b, 'Empresa B visibilidade teste', '11222333000262' from ids;
insert into public.organization_branches (id, organization_id, code, name, branch_type) select branch_1, org_a, 'FP1', 'Filial teste FP', 'branch' from ids;
insert into public.organization_memberships (organization_id, user_id, role, role_id, status, scope_override, branch_id)
select org_a, mgr_all, 'manager', pg_temp.role_id('Gerente'), 'active', 'all', null from ids
union all select org_a, gerente, 'manager', pg_temp.role_id('Gerente'), 'active', null, branch_1 from ids
union all select org_a, inactive_u, 'supervisor', pg_temp.role_id('Financeiro'), 'inactive', null, null from ids
union all select org_b, admin_b, 'admin', null, 'active', null, null from ids
union all select org_a, admin_b, 'supervisor', pg_temp.role_id('Financeiro'), 'inactive', null, null from ids  -- active in B, inactive in A
union all select org_a, admin_norole, 'admin', null, 'active', null, null from ids                              -- second admin (role filled by the database)
union all select org_a, fin_own, 'supervisor', pg_temp.role_id('Financeiro'), 'active', 'own', null from ids;  -- override narrows the role scope
update public.organization_memberships set branch_id = (select branch_1 from ids)
 where organization_id = (select org_a from ids) and user_id = (select v2 from ids);
update public.organization_memberships set team_leader_user_id = (select sup from ids)
 where organization_id = (select org_a from ids) and user_id = (select v1 from ids);
update public.commercial_sellers set user_id = (select v1 from ids) where id = (select seller_v1 from ids);

-- Contracts: by the admin with the Vendedor's seller (owner vendedor), with an unlinked seller and with no seller
-- (owner admin); and by vendedor2 with no seller (owner vendedor2), when the profile may create.
select pg_temp.act_as((select admin_a from ids));
set local role authenticated;
insert into made select 'client', u.client_id from public.upsert_client((select org_a from ids), '11144477735', 'Cliente Visibilidade Teste', '68999770042', null, 'manual') u;
insert into made select 'p' || g, d.proposal_id from generate_series(1, 9) g,
  lateral public.create_direct_proposal((select org_a from ids), pg_temp.id('client'), (select tv from ids),
    case g % 3 when 0 then (select seller_v1 from ids) when 1 then (select seller_free from ids) else null end,
    1000 * g, 950 * g, 25 * g, 120, 'FPV-' || g, 'submitted') d;
reset role;
select pg_temp.act_as((select v2 from ids));
set local role authenticated;
insert into made select 'client_v2', u.client_id from public.upsert_client((select org_a from ids), '52998224725', 'Cliente Vendedor Dois Teste', '68999770043', null, 'manual') u;
insert into results select 'vendedor2 creates a contract of their own',
  pg_temp.err(format('insert into made select %L, d.proposal_id from public.create_direct_proposal(%L, %L, %L, null, 5000, 4750, 125, 120, %L, %L) d',
    'v2own', (select org_a from ids), pg_temp.id('client_v2'), (select tv from ids), 'FPV-V2', 'submitted')) = 'ok';
reset role;
set constraints all immediate; set constraints all deferred;  -- as at commit (contracts are born calculated)

insert into results select 'fixture: contracts and commission lines exist',
  (select count(*) from public.proposals_v2 where organization_id = (select org_a from ids)) >= 9
  and (select count(*) from public.proposal_commission_lines l join public.proposal_commission_calcs k on k.id = l.calc_id
       where k.proposal_id in (select id from made)) > 0;

-- What each user reads through RLS.
create function pg_temp.read_as(p_who text, p_user uuid) returns void language plpgsql as $$
begin
  perform pg_temp.act_as(p_user);
  set local role authenticated;
  insert into seen select p_who, 'proposals', id from public.proposals_v2;
  insert into seen select p_who, 'cases', id from public.operational_cases;
  insert into seen select p_who, 'calcs', id from public.proposal_commission_calcs;
  insert into seen select p_who, 'lines', id from public.proposal_commission_lines;
  reset role;
end $$;

-- The previous rules (before this migration), evaluated as the table owner for the same caller.
create function pg_temp.ref_prop(p_org uuid, p_seller uuid, p_created_by uuid) returns boolean language sql as $$
  select public.is_active_organization_member(p_org) and private.can_see_proposal_row(p_org, p_seller, p_created_by) $$;
create function pg_temp.expected(p_user uuid) returns table (tbl text, id uuid) language plpgsql as $$
begin
  perform pg_temp.act_as(p_user);
  return query
    select 'proposals', p.id from public.proposals_v2 p where pg_temp.ref_prop(p.organization_id, p.seller_id, p.created_by)
    union all
    select 'cases', c.id from public.operational_cases c
     where public.is_active_organization_member(c.organization_id)
       and (c.proposal_id is null or exists (select 1 from public.proposals_v2 p where p.id = c.proposal_id and pg_temp.ref_prop(p.organization_id, p.seller_id, p.created_by)))
    union all
    select 'calcs', k.id from public.proposal_commission_calcs k
     where public.is_active_organization_member(k.organization_id) and public.has_permission(k.organization_id, 'financeiro.view')
       and exists (select 1 from public.proposals_v2 p where p.id = k.proposal_id and pg_temp.ref_prop(p.organization_id, p.seller_id, p.created_by))
    union all
    select 'lines', l.id from public.proposal_commission_lines l
     where public.has_permission(l.organization_id, 'financeiro.view')
       and exists (select 1 from public.proposal_commission_calcs k
                   where k.id = l.calc_id and public.is_active_organization_member(k.organization_id) and public.has_permission(k.organization_id, 'financeiro.view')
                     and exists (select 1 from public.proposals_v2 p where p.id = k.proposal_id and pg_temp.ref_prop(p.organization_id, p.seller_id, p.created_by)));
end $$;

create temp table people (who text, u uuid);
insert into people select * from (values
  ('admin_a', (select admin_a from ids)), ('mgr_all', (select mgr_all from ids)), ('financeiro', (select fin from ids)),
  ('gerente', (select gerente from ids)), ('supervisor', (select sup from ids)), ('vendedor', (select v1 from ids)),
  ('vendedor2', (select v2 from ids)), ('inactive', (select inactive_u from ids)), ('admin_b', (select admin_b from ids)),
  ('no_member', (select no_member from ids)), ('admin_norole', (select admin_norole from ids)), ('fin_own', (select fin_own from ids))) v(who, u);

select pg_temp.read_as(who, u) from people;

create temp table want (who text, tbl text, id uuid);
insert into want select pe.who, e.tbl, e.id from people pe, lateral pg_temp.expected(pe.u) e;
select set_config('request.jwt.claims', '', true);

-- Same rows, per user and table (both directions).
insert into results
select 'same rows as before: ' || pe.who || ' / ' || t.tbl,
  not exists (select id from want w where w.who = pe.who and w.tbl = t.tbl except select id from seen s where s.who = pe.who and s.tbl = t.tbl)
  and not exists (select id from seen s where s.who = pe.who and s.tbl = t.tbl except select id from want w where w.who = pe.who and w.tbl = t.tbl)
from people pe cross join (values ('proposals'), ('cases'), ('calcs'), ('lines')) t(tbl);

-- The fixture really exercises each path (otherwise "same rows" could pass on empty sets).
insert into results select 'admin of A sees all test contracts', (select count(*) from seen where who = 'admin_a' and tbl = 'proposals' and id in (select id from made where label like 'p%')) = 9;
insert into results select 'manager with scope all sees all test contracts (non-admin fast path)', (select count(*) from seen where who = 'mgr_all' and tbl = 'proposals' and id in (select id from made where label like 'p%')) = 9;
insert into results select 'Financeiro sees commission lines', (select count(*) from seen where who = 'financeiro' and tbl = 'lines') > 0;
insert into results select 'vendedor sees only the Vendedor seller contracts', (select count(*) from seen where who = 'vendedor' and tbl = 'proposals' and id in (select id from made where label like 'p%')) = 3;
insert into results select 'supervisor sees the led vendedor contracts', (select count(*) from seen where who = 'supervisor' and tbl = 'proposals' and id in (select id from made where label like 'p%')) >= 3;
insert into results select 'vendedores (no financeiro.view) see no commission lines', not exists (select 1 from seen where who in ('vendedor', 'vendedor2') and tbl in ('calcs', 'lines'));
insert into results select 'supervisor (financeiro.view in the test roles) sees only the lines of visible contracts',
  (select count(*) from seen where who = 'supervisor' and tbl = 'lines') > 0
  and (select count(*) from seen where who = 'supervisor' and tbl = 'lines') < (select count(*) from seen where who = 'admin_a' and tbl = 'lines');
insert into results select 'vendedor2 sees their own contract, vendedor does not', exists (select 1 from seen where who = 'vendedor2' and tbl = 'proposals' and id = pg_temp.id('v2own'))
  and not exists (select 1 from seen where who = 'vendedor' and tbl = 'proposals' and id = pg_temp.id('v2own'));
insert into results select 'vendedor2 does not see the admin contracts',not exists (select 1 from seen where who = 'vendedor2' and tbl = 'proposals' and id in (select id from made where label like 'p%'));
insert into results select 'inactive member sees nothing', not exists (select 1 from seen where who = 'inactive');
insert into results select 'admin of B (inactive in A) sees nothing of company A', not exists (select 1 from seen where who = 'admin_b');
insert into results select 'user without membership sees nothing', not exists (select 1 from seen where who = 'no_member');
insert into results select 'second admin (inserted without role) sees all test contracts', (select count(*) from seen where who = 'admin_norole' and tbl = 'proposals' and id in (select id from made where label like 'p%')) = 9;
insert into results select 'Financeiro with override own sees only own contracts (none here)', not exists (select 1 from seen where who = 'fin_own' and tbl = 'proposals' and id in (select id from made where label like 'p%'));

-- The same predicates on any row values, in the caller's own context (authenticated), as the policies evaluate them:
-- this covers the WITH CHECK of the scope policy (new or changed rows) and the company sets themselves.
create temp table grid as
select o, s, c from (values ((select org_a from ids)), ((select org_b from ids)), (gen_random_uuid())) og(o)
cross join (values ((select seller_v1 from ids)), ((select seller_free from ids)), (null::uuid), (gen_random_uuid())) sg(s)
cross join (values ((select admin_a from ids)), ((select v1 from ids)), ((select v2 from ids)), ((select sup from ids)), ((select admin_b from ids)), (null::uuid)) cg(c);
grant select on grid to authenticated;
create function pg_temp.same_predicates(p_who text, p_user uuid) returns void language plpgsql as $$
begin
  perform pg_temp.act_as(p_user);
  set local role authenticated;
  insert into results select 'scope predicate (USING and WITH CHECK) unchanged on any row: ' || p_who,
    not exists (select 1 from grid g
                where (g.o in (select private.see_all_proposals_org_ids()) or private.can_see_proposal_row(g.o, g.s, g.c))
                      is distinct from private.can_see_proposal_row(g.o, g.s, g.c));
  insert into results select 'member set = is_active_organization_member: ' || p_who,
    not exists (select 1 from (select distinct o from grid) g
                where (g.o in (select private.member_org_ids())) is distinct from public.is_active_organization_member(g.o));
  insert into results select 'finance set = has_permission(financeiro.view): ' || p_who,
    not exists (select 1 from (select distinct o from grid) g
                where (g.o in (select private.permitted_org_ids('financeiro.view'))) is distinct from public.has_permission(g.o, 'financeiro.view'));
  reset role;
end $$;
select pg_temp.same_predicates(who, u) from people;
select set_config('request.jwt.claims', '', true);

-- Helper functions: callable by authenticated only, and they never list another user's companies.
insert into results select 'helpers not executable by anon',
  not has_function_privilege('anon', 'private.member_org_ids()', 'execute')
  and not has_function_privilege('anon', 'private.permitted_org_ids(text)', 'execute')
  and not has_function_privilege('anon', 'private.see_all_proposals_org_ids()', 'execute');
select pg_temp.act_as((select admin_b from ids));
set local role authenticated;
insert into results select 'admin of B: helper sets hold exactly company B',
  coalesce((select array_agg(o) from private.member_org_ids() o) = array[(select org_b from ids)], false)
  and coalesce((select array_agg(o) from private.see_all_proposals_org_ids() o) = array[(select org_b from ids)], false);
reset role;
select pg_temp.act_as((select v1 from ids));
set local role authenticated;
insert into results select 'vendedor: not in the see-all or finance sets',
  not exists (select 1 from private.see_all_proposals_org_ids()) and not exists (select 1 from private.permitted_org_ids('financeiro.view'));
reset role;
select set_config('request.jwt.claims', '', true);
set local role authenticated;
insert into results select 'no caller: helper sets are empty', not exists (select 1 from private.member_org_ids());
reset role;

select check_name, ok from results order by ok, check_name;
do $$ begin
  if exists (select 1 from results where ok is not true) then raise exception 'proposal visibility fast path contract failed'; end if;
  raise notice 'proposal visibility fast path contract: % checks ok', (select count(*) from results);
end $$;

rollback;

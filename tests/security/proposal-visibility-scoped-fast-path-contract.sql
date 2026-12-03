-- Contract test for 20261203200000_proposal_visibility_scoped_fast_path_v1 (Contratos speed, phase 2). The USING of
-- proposals_v2_scope now answers scopes own/team/branch with company-wide sets computed once per query. Every user must
-- read exactly the rows the per-row rule (private.can_see_proposal_row) gives, on the contracts and on everything that
-- cascades from them (cases, commission calcs and lines). The per-row rule is re-evaluated here as the reference.
-- Profiles: admin of A, manager with scope all, Financeiro (all), Gerente (branch, in a branch), Gerente without a
-- branch (branch scope, null branch), Supervisor (team, leads vendedor), Vendedor (own), Vendedor 2 (own, in the
-- Gerente's branch, with a seller of their own), inactive member, admin of B (inactive in A), no membership, second
-- admin, Financeiro with override own. Contracts with and without seller, linked/unlinked sellers, and contracts with
-- no creator (branch scope sees them when the owner is empty), plus every combination of seller (linked, unlinked, of
-- the other company, missing, none) x creator (each profile, inactive member, unknown, none) in both companies.
-- Two references: the per-row rule re-evaluated as the table owner, and the previous policy itself (recreated inside
-- the transaction) read through RLS, including the rows each user can lock for update. One transaction, rolled back.
--   psql -v ON_ERROR_STOP=1 -f tests/security/proposal-visibility-scoped-fast-path-contract.sql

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
       '00000000-0000-4000-8000-0000000b1e08'::uuid as gerente_nb,
       '00000000-0000-4000-8000-0000000c0803'::uuid as seller_v2,
       '00000000-0000-4000-8000-0000000c0804'::uuid as seller_b,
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
             ((select fin_own from ids), 'fp-fin-own@corban-teste.local'), ((select gerente_nb from ids), 'fp-gerente-nb@corban-teste.local')) v(u, e);
insert into public.organizations (id, name, document) select org_b, 'Empresa B visibilidade teste', '11222333000262' from ids;
insert into public.organization_branches (id, organization_id, code, name, branch_type) select branch_1, org_a, 'FP1', 'Filial teste FP', 'branch' from ids;
insert into public.organization_memberships (organization_id, user_id, role, role_id, status, scope_override, branch_id)
select org_a, mgr_all, 'manager', pg_temp.role_id('Gerente'), 'active', 'all', null from ids
union all select org_a, gerente, 'manager', pg_temp.role_id('Gerente'), 'active', null, branch_1 from ids
union all select org_a, inactive_u, 'supervisor', pg_temp.role_id('Financeiro'), 'inactive', null, null from ids
union all select org_b, admin_b, 'admin', null, 'active', null, null from ids
union all select org_a, admin_b, 'supervisor', pg_temp.role_id('Financeiro'), 'inactive', null, null from ids  -- active in B, inactive in A
union all select org_a, admin_norole, 'admin', null, 'active', null, null from ids                              -- second admin (role filled by the database)
union all select org_a, fin_own, 'supervisor', pg_temp.role_id('Financeiro'), 'active', 'own', null from ids   -- override narrows the role scope
union all select org_a, gerente_nb, 'manager', pg_temp.role_id('Gerente'), 'active', null, null from ids;       -- branch scope, no branch
update public.organization_memberships set branch_id = (select branch_1 from ids)
 where organization_id = (select org_a from ids) and user_id = (select v2 from ids);
update public.organization_memberships set team_leader_user_id = (select sup from ids)
 where organization_id = (select org_a from ids) and user_id = (select v1 from ids);
update public.commercial_sellers set user_id = (select v1 from ids) where id = (select seller_v1 from ids);
insert into public.commercial_sellers (id, organization_id, name, seller_category, commission_group_id, branch_id, code, user_id)
select seller_v2, org_a, 'Vendedor Dois Teste', s.seller_category, s.commission_group_id, s.branch_id, 9803, v2
from ids, public.commercial_sellers s where s.id = ids.seller_free;

-- Contracts: by the admin with the Vendedor's seller (owner vendedor), with an unlinked seller and with no seller
-- (owner admin); and by vendedor2 with no seller (owner vendedor2), when the profile may create.
select pg_temp.act_as((select admin_a from ids));
set local role authenticated;
insert into made select 'client', u.client_id from public.upsert_client((select org_a from ids), '11144477735', 'Cliente Visibilidade Teste', '68999770042', null, 'manual') u;
insert into made select 'p' || g, d.proposal_id from generate_series(1, 9) g,
  lateral public.create_direct_proposal((select org_a from ids), pg_temp.id('client'), (select tv from ids),
    case g % 4 when 0 then (select seller_v1 from ids) when 1 then (select seller_free from ids) when 2 then (select seller_v2 from ids) else null end,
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
-- Contracts with no creator (as imported ones may be): p5 (seller_free), p6 (seller_v2), p7 (no seller). Fixture
-- only: triggers are bypassed for this one update.
set local session_replication_role = replica;
update public.proposals_v2 set created_by = null where id in (pg_temp.id('p5'), pg_temp.id('p6'), pg_temp.id('p7'));
-- Combination rows (copies of p1 with other seller/creator; FKs and triggers bypassed for the fixture), and v1 also
-- active in company B with scope team, with a seller of company B linked to v1. inactive_u is led by the supervisor.
insert into public.commercial_sellers (id, organization_id, name, seller_category, commission_group_id, branch_id, code, user_id)
select seller_b, org_b, 'Vendedor B Teste', s.seller_category, s.commission_group_id, s.branch_id, 9804, v1
from ids, public.commercial_sellers s where s.id = ids.seller_free;
insert into public.organization_memberships (organization_id, user_id, role, role_id, status, scope_override, branch_id)
select org_b, v1, 'supervisor', null, 'active', 'team', null from ids;
update public.organization_memberships set team_leader_user_id = (select sup from ids)
 where organization_id = (select org_a from ids) and user_id = (select inactive_u from ids);
with x as (
  select gen_random_uuid() as id, og.o, sg.sl, cg.c
  from (values ((select org_a from ids)), ((select org_b from ids))) og(o)
  cross join (values ((select seller_v1 from ids)), ((select seller_free from ids)), ((select seller_v2 from ids)), ((select seller_b from ids)),
                     (null::uuid), (gen_random_uuid())) sg(sl)
  cross join (values ((select admin_a from ids)), ((select v1 from ids)), ((select v2 from ids)), ((select sup from ids)), ((select gerente from ids)),
                     ((select gerente_nb from ids)), ((select fin from ids)), ((select admin_b from ids)), ((select inactive_u from ids)),
                     (null::uuid), (gen_random_uuid())) cg(c)),
ins as (
  insert into public.proposals_v2
  select (jsonb_populate_record(null::public.proposals_v2, to_jsonb(p) || jsonb_build_object(
    'id', x.id, 'organization_id', x.o, 'seller_id', x.sl, 'created_by', x.c, 'external_proposal_id', 'FPC-' || x.id))).*
  from x cross join public.proposals_v2 p where p.id = pg_temp.id('p1')
  returning id)
insert into made select 'combo', id from ins;
set local session_replication_role = origin;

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
  insert into seen select p_who, 'lockable', id from (select id from public.proposals_v2 for update) l;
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
  ('no_member', (select no_member from ids)), ('admin_norole', (select admin_norole from ids)), ('fin_own', (select fin_own from ids)),
  ('gerente_nb', (select gerente_nb from ids))) v(who, u);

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

-- Second reference: the previous policy (ADR-0075) recreated here, every user read again through RLS, all tables plus
-- the rows lockable for update; then the new policy is put back.
create temp table seen_new as select * from seen;
delete from seen;
create temp table policy_new as select qual, with_check from pg_policies where tablename = 'proposals_v2' and policyname = 'proposals_v2_scope';
drop policy proposals_v2_scope on public.proposals_v2;
create policy proposals_v2_scope on public.proposals_v2 as restrictive for all to authenticated
  using (organization_id in (select private.see_all_proposals_org_ids()) or private.can_see_proposal_row(organization_id, seller_id, created_by))
  with check (organization_id in (select private.see_all_proposals_org_ids()) or private.can_see_proposal_row(organization_id, seller_id, created_by));
select pg_temp.read_as(who, u) from people;
select set_config('request.jwt.claims', '', true);
create temp table seen_old as select * from seen;
delete from seen;
insert into seen select * from seen_new;
drop policy proposals_v2_scope on public.proposals_v2;
create policy proposals_v2_scope on public.proposals_v2 as restrictive for all to authenticated
  using (organization_id in (select private.see_all_proposals_org_ids())
         or (id, organization_id, coalesce(seller_id::text, ''), coalesce(created_by::text, ''))
            in (select v.id, v.organization_id, coalesce(v.seller_id::text, ''), coalesce(v.created_by::text, '')
                from private.visible_proposal_rows() v))
  with check (organization_id in (select private.see_all_proposals_org_ids()) or private.can_see_proposal_row(organization_id, seller_id, created_by));
insert into results select 'test restored exactly the migrated policy',
  exists (select 1 from pg_policies q, policy_new n where q.tablename = 'proposals_v2' and q.policyname = 'proposals_v2_scope'
          and q.qual = n.qual and q.with_check = n.with_check);
insert into results
select 'same rows as the previous policy: ' || pe.who || ' / ' || t.tbl,
  not exists (select id from seen_old o where o.who = pe.who and o.tbl = t.tbl except select id from seen_new n where n.who = pe.who and n.tbl = t.tbl)
  and not exists (select id from seen_new n where n.who = pe.who and n.tbl = t.tbl except select id from seen_old o where o.who = pe.who and o.tbl = t.tbl)
from people pe cross join (values ('proposals'), ('cases'), ('calcs'), ('lines'), ('lockable')) t(tbl);
insert into results select 'combination rows exist and split the profiles (not all-or-nothing)',
  (select count(*) from made where label = 'combo') = 132
  and exists (select 1 from seen where who = 'gerente' and id in (select id from made where label = 'combo'))
  and exists (select 1 from made m where m.label = 'combo' and m.id not in (select id from seen where who = 'gerente'));
insert into results select 'vendedor (team in B) sees B combination rows of seller_b or created by v1, and only those',
  (select count(*) from seen x join public.proposals_v2 p on p.id = x.id where x.who = 'vendedor' and x.tbl = 'proposals' and p.organization_id = (select org_b from ids))
  = (select count(*) from public.proposals_v2 p where p.organization_id = (select org_b from ids) and (p.seller_id = (select seller_b from ids) or p.created_by = (select v1 from ids)));

-- The fixture really exercises each path (otherwise "same rows" could pass on empty sets).
insert into results select 'admin of A sees all test contracts', (select count(*) from seen where who = 'admin_a' and tbl = 'proposals' and id in (select id from made where label like 'p%')) = 9;
insert into results select 'manager with scope all sees all test contracts (non-admin fast path)', (select count(*) from seen where who = 'mgr_all' and tbl = 'proposals' and id in (select id from made where label like 'p%')) = 9;
insert into results select 'Financeiro sees commission lines', (select count(*) from seen where who = 'financeiro' and tbl = 'lines') > 0;
insert into results select 'vendedor sees exactly the Vendedor seller contracts (p4, p8)',
  coalesce((select array_agg(m.label order by m.label) from seen x join made m on m.id = x.id and m.label <> 'combo' where x.who = 'vendedor' and x.tbl = 'proposals'), '{}') = array['p4', 'p8'];
insert into results select 'supervisor (team) sees the led vendedor contracts (p4, p8) and nothing else of the admin',
  coalesce((select array_agg(m.label order by m.label) from seen x join made m on m.id = x.id and m.label <> 'combo' where x.who = 'supervisor' and x.tbl = 'proposals'), '{}') = array['p4', 'p8'];
insert into results select 'gerente (branch) sees the branch seller contracts (p2, p6), vendedor2 own, and the creatorless p5/p7 (empty owner)',
  coalesce((select array_agg(m.label order by m.label) from seen x join made m on m.id = x.id and m.label <> 'combo' where x.who = 'gerente' and x.tbl = 'proposals'), '{}') = array['p2', 'p5', 'p6', 'p7', 'v2own'];
insert into results select 'gerente without branch sees contracts created by members without branch (admin) and empty owners, not p6/v2own (owner in a branch, no such creator)',
  coalesce((select array_agg(m.label order by m.label) from seen x join made m on m.id = x.id and m.label <> 'combo' where x.who = 'gerente_nb' and x.tbl = 'proposals'), '{}')
    = array['p1', 'p2', 'p3', 'p4', 'p5', 'p7', 'p8', 'p9'];
insert into results select 'vendedor2 sees their seller contracts, incl. the creatorless p6',
  (select count(*) from seen where who = 'vendedor2' and tbl = 'proposals' and id in (pg_temp.id('p2'), pg_temp.id('p6'), pg_temp.id('v2own'))) = 3;
insert into results select 'gerente cascades: commission lines only of contracts the gerente sees',
  not exists (select 1 from seen x join public.proposal_commission_lines l on l.id = x.id join public.proposal_commission_calcs k on k.id = l.calc_id
              where x.who = 'gerente' and x.tbl = 'lines' and k.proposal_id not in (select id from seen where who = 'gerente' and tbl = 'proposals'));
insert into results select 'vendedores (no financeiro.view) see no commission lines', not exists (select 1 from seen where who in ('vendedor', 'vendedor2') and tbl in ('calcs', 'lines'));
insert into results select 'supervisor (financeiro.view in the test roles) sees only the lines of visible contracts',
  (select count(*) from seen where who = 'supervisor' and tbl = 'lines') > 0
  and (select count(*) from seen where who = 'supervisor' and tbl = 'lines') < (select count(*) from seen where who = 'admin_a' and tbl = 'lines');
insert into results select 'vendedor2 sees their own contract, vendedor does not', exists (select 1 from seen where who = 'vendedor2' and tbl = 'proposals' and id = pg_temp.id('v2own'))
  and not exists (select 1 from seen where who = 'vendedor' and tbl = 'proposals' and id = pg_temp.id('v2own'));
insert into results select 'vendedor2 does not see the admin contracts without their seller',
  not exists (select 1 from seen where who = 'vendedor2' and tbl = 'proposals' and id in (pg_temp.id('p1'), pg_temp.id('p4'), pg_temp.id('p5'), pg_temp.id('p7')));
insert into results select 'inactive member sees nothing', not exists (select 1 from seen where who = 'inactive');
insert into results select 'admin of B (inactive in A) sees nothing of company A',
  not exists (select 1 from seen x join public.proposals_v2 p on p.id = x.id where x.who = 'admin_b' and p.organization_id = (select org_a from ids))
  and not exists (select 1 from seen where who = 'admin_b' and tbl in ('cases', 'calcs', 'lines'));
insert into results select 'user without membership sees nothing', not exists (select 1 from seen where who = 'no_member');
insert into results select 'second admin (inserted without role) sees all test contracts', (select count(*) from seen where who = 'admin_norole' and tbl = 'proposals' and id in (select id from made where label like 'p%')) = 9;
insert into results select 'Financeiro with override own sees only own contracts (none here)', not exists (select 1 from seen where who = 'fin_own' and tbl = 'proposals' and id in (select id from made where label like 'p%'));

-- The same predicates on any row values, in the caller's own context (authenticated), as the policies evaluate them:
-- this covers the WITH CHECK of the scope policy (new or changed rows) and the company sets themselves.
create temp table grid as
select o, s, c from (values ((select org_a from ids)), ((select org_b from ids)), (gen_random_uuid())) og(o)
cross join (values ((select seller_v1 from ids)), ((select seller_free from ids)), ((select seller_v2 from ids)), (null::uuid), (gen_random_uuid())) sg(s)
cross join (values ((select admin_a from ids)), ((select v1 from ids)), ((select v2 from ids)), ((select sup from ids)), ((select gerente from ids)),
                   ((select gerente_nb from ids)), ((select fin from ids)), ((select admin_b from ids)), ((select inactive_u from ids)), (null::uuid), (gen_random_uuid())) cg(c);
grant select on grid to authenticated;
create function pg_temp.same_predicates(p_who text, p_user uuid) returns void language plpgsql as $$
begin
  perform pg_temp.act_as(p_user);
  set local role authenticated;
  insert into results select 'WITH CHECK predicate unchanged on any row values: ' || p_who,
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
  and not has_function_privilege('anon', 'private.see_all_proposals_org_ids()', 'execute')
  and not has_function_privilege('anon', 'private.visible_proposal_rows()', 'execute');
insert into results select 'scope policy in place uses the scoped sets (USING) and the per-row rule (WITH CHECK)',
  exists (select 1 from pg_policies where tablename = 'proposals_v2' and policyname = 'proposals_v2_scope'
          and qual like '%visible_proposal_rows%' and qual not like '%can_see_proposal_row%'
          and with_check like '%can_see_proposal_row%' and with_check not like '%visible_%');
-- Calling the helper directly reveals nothing beyond what the caller reads: its ids are exactly the caller's visible
-- contracts in companies without scope all (none for scope all / no membership).
-- The helper's seller/creator are the contract's own (key used by the policy against stale re-checks).
create function pg_temp.helper_matches(p_who text, p_user uuid) returns void language plpgsql as $$
begin
  perform pg_temp.act_as(p_user);
  set local role authenticated;
  insert into results select 'helper rows carry each contract''s own company, seller and creator: ' || p_who,
    not exists (select 1 from private.visible_proposal_rows() v join public.proposals_v2 p on p.id = v.id
                where (p.organization_id, p.seller_id, p.created_by) is distinct from (v.organization_id, v.seller_id, v.created_by));
  insert into results select 'helper ids = own visible contracts outside scope-all companies: ' || p_who,
    not exists (select id from (select v.id from private.visible_proposal_rows() v) id(id)
                except select id from public.proposals_v2 where organization_id not in (select private.see_all_proposals_org_ids()))
    and not exists (select id from public.proposals_v2 where organization_id not in (select private.see_all_proposals_org_ids())
                    except select id from (select v.id from private.visible_proposal_rows() v) id(id));
  reset role;
end $$;
select pg_temp.helper_matches(who, u) from people;
select set_config('request.jwt.claims', '', true);
select pg_temp.act_as((select admin_b from ids));
set local role authenticated;
insert into results select 'admin of B (scope all in B, inactive in A): no scoped sets',
  not exists (select 1 from private.visible_proposal_rows());
insert into results select 'admin of B: helper sets hold exactly company B',
  coalesce((select array_agg(o) from private.member_org_ids() o) = array[(select org_b from ids)], false)
  and coalesce((select array_agg(o) from private.see_all_proposals_org_ids() o) = array[(select org_b from ids)], false);
reset role;
select pg_temp.act_as((select v1 from ids));
set local role authenticated;
insert into results select 'vendedor: not in the see-all or finance sets',
  not exists (select 1 from private.see_all_proposals_org_ids()) and not exists (select 1 from private.permitted_org_ids('financeiro.view'));
insert into results select 'vendedor: helper lists p4 and p8 among its contracts, never p1/p2',
  pg_temp.id('p4') in (select v.id from private.visible_proposal_rows() v) and pg_temp.id('p8') in (select v.id from private.visible_proposal_rows() v)
  and pg_temp.id('p1') not in (select v.id from private.visible_proposal_rows() v) and pg_temp.id('p2') not in (select v.id from private.visible_proposal_rows() v);
reset role;
select set_config('request.jwt.claims', '', true);
set local role authenticated;
insert into results select 'no caller: helper sets are empty', not exists (select 1 from private.member_org_ids())
  and not exists (select 1 from private.visible_proposal_rows());
reset role;

select check_name, ok from results order by ok, check_name;
do $$ begin
  if exists (select 1 from results where ok is not true) then raise exception 'proposal visibility scoped fast path contract failed'; end if;
  raise notice 'proposal visibility scoped fast path contract: % checks ok', (select count(*) from results);
end $$;

rollback;

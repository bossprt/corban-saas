-- Contratos page speed (owner, 02/12/2026): the list took ~3.2 s in the database for 264 contracts because the row
-- policies of proposals_v2, operational_cases, proposal_commission_calcs and proposal_commission_lines called
-- per-row functions (can_see_proposal_row ~0.6 ms, has_permission, is_active_organization_member) thousands of times:
-- every commission line re-checks its calc, which re-checks its contract.
--
-- Same rules, cheaper: the caller's company sets below are uncorrelated subqueries, which the planner runs once and
-- probes per row (hashed subplan; measured locally with 264 contracts / 3,738 lines: admin 37.9 s -> 0.24 s,
-- seller 4.2 s -> 0.28 s; checked again in production with EXPLAIN after applying). Nothing is widened:
--   * private.member_org_ids() is the body of is_active_organization_member as a set (same table, same filter, same
--     security invoker), so "organization_id in (member_org_ids())" = is_active_organization_member(organization_id).
--   * private.permitted_org_ids(p) keeps the caller's active companies where public.has_permission(company, p) is
--     true; it calls has_permission itself (no copy of its logic). Outside the caller's active companies
--     has_permission is false anyway (it requires an active membership).
--   * private.see_all_proposals_org_ids() keeps the caller's active companies where private.caller_visibility says
--     scope 'all'. With scope 'all' private.can_see_owner is true for any owner, so can_see_proposal_row is true for
--     every row of that company: the fast path returns exactly what the full check would. Every other scope (own,
--     team, branch) still goes through private.can_see_proposal_row row by row.
-- Only the SELECT policies of these four tables and the restrictive scope policy of proposals_v2 change. The scope
-- policy is FOR ALL, so its WITH CHECK (inserts/updates) gets the same fast path: with scope 'all' the full check was
-- already true for any row values. The permissive insert/update policies are untouched.
-- Not covered here: users with scope own/team/branch and financeiro.view still run can_see_proposal_row per row.

create or replace function private.member_org_ids()
returns setof uuid
language sql
stable
security invoker
set search_path to ''
as $$
  select m.organization_id from public.organization_memberships m
  where m.user_id = auth.uid() and m.status = 'active'
$$;

create or replace function private.permitted_org_ids(p_permission text)
returns setof uuid
language sql
stable
security invoker
set search_path to ''
as $$
  select o from private.member_org_ids() o where public.has_permission(o, p_permission)
$$;

create or replace function private.see_all_proposals_org_ids()
returns setof uuid
language sql
stable
security invoker
set search_path to ''
as $$
  select o from private.member_org_ids() o
  where coalesce((select v.scope = 'all' from private.caller_visibility(o) v), false)
$$;

revoke all on function private.member_org_ids() from public, anon;
revoke all on function private.permitted_org_ids(text) from public, anon;
revoke all on function private.see_all_proposals_org_ids() from public, anon;
grant execute on function private.member_org_ids() to authenticated;
grant execute on function private.permitted_org_ids(text) to authenticated;
grant execute on function private.see_all_proposals_org_ids() to authenticated;

-- proposals_v2 ---------------------------------------------------------------------------------------------------
drop policy if exists proposals_v2_select_member on public.proposals_v2;
create policy proposals_v2_select_member on public.proposals_v2 for select to authenticated
  using (organization_id in (select private.member_org_ids()));

drop policy if exists proposals_v2_scope on public.proposals_v2;
create policy proposals_v2_scope on public.proposals_v2 as restrictive for all to authenticated
  using (organization_id in (select private.see_all_proposals_org_ids())
         or private.can_see_proposal_row(organization_id, seller_id, created_by))
  with check (organization_id in (select private.see_all_proposals_org_ids())
              or private.can_see_proposal_row(organization_id, seller_id, created_by));

-- operational_cases (the scope policy reads proposals_v2, which now uses the fast path) ------------------------------
drop policy if exists operational_cases_select_member on public.operational_cases;
create policy operational_cases_select_member on public.operational_cases for select to authenticated
  using (organization_id in (select private.member_org_ids()));

-- proposal_commission_calcs ----------------------------------------------------------------------------------------
drop policy if exists proposal_commission_calcs_select on public.proposal_commission_calcs;
create policy proposal_commission_calcs_select on public.proposal_commission_calcs for select to authenticated
  using (organization_id in (select private.member_org_ids())
         and exists (select 1 from public.proposals_v2 p where p.id = proposal_commission_calcs.proposal_id)
         and organization_id in (select private.permitted_org_ids('financeiro.view')));

-- proposal_commission_lines ----------------------------------------------------------------------------------------
drop policy if exists proposal_commission_lines_select on public.proposal_commission_lines;
create policy proposal_commission_lines_select on public.proposal_commission_lines for select to authenticated
  using (organization_id in (select private.permitted_org_ids('financeiro.view'))
         and exists (select 1 from public.proposal_commission_calcs c where c.id = proposal_commission_lines.calc_id));

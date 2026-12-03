-- Contratos speed, phase 2 (owner, 03/12/2026): ADR-0075 gave scope 'all' a once-per-query fast path, but users with
-- scope own/team/branch (seller, team supervisor, branch manager) still ran private.can_see_proposal_row per row, and
-- with financeiro.view every commission line re-checks its contract.
--
-- Same rule, computed once per query: private.visible_proposal_rows() lists the contracts of the caller's active
-- companies with scope own/team/branch that can_see_proposal_row(org, seller_id, created_by) accepts, written as one
-- set query over the same tables and the same conditions:
--   owner = the seller's user (seller of that same company), else created_by          (private.proposal_owner)
--   visible when can_see_owner(owner) or (created_by is not null and can_see_owner(created_by)), where can_see_owner is
--     own:    owner = caller
--     team:   owner = caller, or owner has a membership in the company led by the caller (team_leader_user_id)
--     branch: owner is null, owner = caller, or owner has a membership in the company in the caller's branch
--             (branch_id is not distinct from the caller's)                           (private.can_see_owner)
-- The function returns only contracts the caller may see (id, company, seller, creator: columns the caller reads
-- anyway), so calling it directly reveals nothing more than reading proposals_v2. The policy matches the whole key,
-- not just the id: under READ COMMITTED a locking command (UPDATE/DELETE/FOR UPDATE) that waits for a concurrent
-- change re-checks the new row version against the set computed at its start; if company, seller or creator changed,
-- the key no longer matches and the row is refused (fail-closed), instead of passing on a stale visibility.
-- The function is security definer like caller_visibility/can_see_owner/proposal_owner (it must read memberships,
-- sellers and contracts of the company regardless of the caller's own RLS on them; the tables are owned by the
-- function owner without FORCE RLS, so the read does not re-enter this policy), keyed on auth.uid(), no argument.
-- Only the USING of proposals_v2_scope changes (reads, and which rows UPDATE/DELETE can target). WITH CHECK keeps the
-- full per-row function: writes touch one row, and new values stay checked by the original code.

create or replace function private.visible_proposal_rows()
returns table(id uuid, organization_id uuid, seller_id uuid, created_by uuid)
language sql
stable
security definer
set search_path to ''
as $$
  with vis as (
    select m.organization_id, v.user_id, v.scope, v.branch_id
    from public.organization_memberships m
    cross join lateral private.caller_visibility(m.organization_id) v
    where m.user_id = (select auth.uid()) and m.status = 'active' and v.scope <> 'all'
  ),
  owners as (
    select vis.organization_id, vis.user_id from vis
    union
    select vis.organization_id, o.user_id
    from vis
    join public.organization_memberships o on o.organization_id = vis.organization_id
    where o.user_id is not null
      and ((vis.scope = 'branch' and o.branch_id is not distinct from vis.branch_id)
        or (vis.scope = 'team' and o.team_leader_user_id = vis.user_id))
  ),
  rows as (
    select p.id, p.organization_id, p.seller_id, p.created_by, vis.scope,
           coalesce(s.user_id, p.created_by) as owner
    from public.proposals_v2 p
    join vis on vis.organization_id = p.organization_id
    left join public.commercial_sellers s on s.organization_id = p.organization_id and s.id = p.seller_id
  )
  select r.id, r.organization_id, r.seller_id, r.created_by from rows r
  where (r.owner is null and r.scope = 'branch')
     or exists (select 1 from owners w where w.organization_id = r.organization_id and w.user_id = r.owner)
     or exists (select 1 from owners w where w.organization_id = r.organization_id and w.user_id = r.created_by)
$$;

revoke all on function private.visible_proposal_rows() from public, anon;
grant execute on function private.visible_proposal_rows() to authenticated;

drop policy if exists proposals_v2_scope on public.proposals_v2;
create policy proposals_v2_scope on public.proposals_v2 as restrictive for all to authenticated
  using (organization_id in (select private.see_all_proposals_org_ids())
         or (id, organization_id, coalesce(seller_id::text, ''), coalesce(created_by::text, ''))
            in (select v.id, v.organization_id, coalesce(v.seller_id::text, ''), coalesce(v.created_by::text, '')
                from private.visible_proposal_rows() v))
  with check (organization_id in (select private.see_all_proposals_org_ids())
              or private.can_see_proposal_row(organization_id, seller_id, created_by));

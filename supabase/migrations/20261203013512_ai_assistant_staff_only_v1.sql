-- AI assistant: staff only (owner decision 02/12/2026, ADR-0074). Only the company team may use the assistant:
-- membership role admin, manager or supervisor. Role agent (profiles "Vendedor" and "Corretor externo") never may,
-- even if a row in ai_assistant_members says enabled. The check uses the membership role, not the seller record:
-- a manager who also has a seller record keeps access. A user moved to agent loses access immediately.

create or replace function private.ai_access_reason(p_org uuid, p_user uuid) returns text language sql stable set search_path = '' as $$
  select case
    when not exists (select 1 from public.organization_memberships m where m.organization_id = p_org and m.user_id = p_user and m.status = 'active') then 'ai_not_member'
    when not exists (select 1 from public.organization_memberships m where m.organization_id = p_org and m.user_id = p_user and m.status = 'active'
                       and m.role in ('admin', 'manager', 'supervisor')) then 'ai_not_staff'
    when not coalesce((select s.enabled from public.ai_assistant_settings s where s.organization_id = p_org), false) then 'ai_org_disabled'
    when not coalesce((select a.enabled from public.ai_assistant_members a where a.organization_id = p_org and a.user_id = p_user), false) then 'ai_not_enabled'
  end
$$;

create or replace function public.ai_assistant_set_member(p_org uuid, p_user uuid, p_enabled boolean, p_monthly_limit integer) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null or p_org is null or not public.has_active_organization_role(p_org, array['admin']) then raise exception 'not_authorized'; end if;
  if p_user is null or p_enabled is null or p_monthly_limit is null or p_monthly_limit not between 0 and 50000 then raise exception 'ai_invalid_request'; end if;
  if not exists (select 1 from public.organization_memberships m where m.organization_id = p_org and m.user_id = p_user and m.status = 'active') then
    raise exception 'ai_not_member';
  end if;
  -- turning someone off is always allowed; turning on only for the team
  if p_enabled and not exists (select 1 from public.organization_memberships m where m.organization_id = p_org and m.user_id = p_user
                                 and m.status = 'active' and m.role in ('admin', 'manager', 'supervisor')) then
    raise exception 'ai_not_staff';
  end if;
  perform private.ai_lock_user(p_user);
  perform private.ai_lock_org(p_org);
  insert into public.ai_assistant_members(organization_id, user_id, enabled, monthly_limit_credits, updated_by)
  values (p_org, p_user, p_enabled, p_monthly_limit, auth.uid())
  on conflict (organization_id, user_id) do update set enabled = excluded.enabled, monthly_limit_credits = excluded.monthly_limit_credits,
    updated_at = now(), updated_by = excluded.updated_by;
end $$;

create or replace function public.ai_assistant_members_list(p_org uuid)
returns table(user_id uuid, email text, full_name text, role text, enabled boolean, monthly_limit integer, used_month integer)
language plpgsql stable security definer set search_path = '' as $$
begin
  if auth.uid() is null or p_org is null or not public.has_active_organization_role(p_org, array['admin']) then raise exception 'not_authorized'; end if;
  return query
  select m.user_id, u.email::text, nullif(btrim(coalesce(u.raw_user_meta_data->>'full_name', u.raw_user_meta_data->>'name', '')), ''),
         m.role, coalesce(a.enabled, false), coalesce(a.monthly_limit_credits, 500), private.ai_used(p_org, m.user_id, private.ai_month())
  from public.organization_memberships m
  join auth.users u on u.id = m.user_id
  left join public.ai_assistant_members a on a.organization_id = p_org and a.user_id = m.user_id
  where m.organization_id = p_org and m.status = 'active' and m.role in ('admin', 'manager', 'supervisor')
  order by m.role, u.email;
end $$;

-- Server-only re-check before each provider call of an open question (also before count_tokens, so nothing about the
-- question reaches the provider after access was removed): access reason, or ai_question_closed, or null when allowed.
create or replace function public.ai_assistant_check(p_org uuid, p_user uuid, p_question uuid) returns text
language plpgsql stable security definer set search_path = '' as $$
declare v_reason text;
begin
  if p_org is null or p_user is null or p_question is null then raise exception 'ai_invalid_request'; end if;
  v_reason := private.ai_access_reason(p_org, p_user);
  if v_reason is not null then return v_reason; end if;
  if not exists (select 1 from public.ai_questions q where q.id = p_question and q.organization_id = p_org and q.user_id = p_user
                   and q.status = 'open') then
    return 'ai_question_closed';
  end if;
  return null;
end $$;

revoke all on function private.ai_access_reason(uuid, uuid) from public, anon, authenticated;
revoke all on function public.ai_assistant_check(uuid, uuid, uuid) from public, anon, authenticated;
grant execute on function public.ai_assistant_check(uuid, uuid, uuid) to service_role;
revoke all on function public.ai_assistant_set_member(uuid, uuid, boolean, integer), public.ai_assistant_members_list(uuid) from public, anon;
grant execute on function public.ai_assistant_set_member(uuid, uuid, boolean, integer), public.ai_assistant_members_list(uuid) to authenticated;

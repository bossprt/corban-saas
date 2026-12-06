-- Busca automática no portal da Valor a cada 3 horas (owner, 05/12/2026: "no meu entender tinha que ser automatico";
-- design D reviewed twice by Codex and a clean Claude, adapted because ~484 functions read auth.uid()).
--
-- Who writes: one hidden account per company, "Sistema — busca automática" (private.system_accounts). It runs the very
-- same import code and RPCs as a person, through RLS, so it only reaches its own company and the history shows it as
-- the author. It has no password; the server opens a short session for it only during a run. Locks:
--   * the database refuses every request of that account whose session is not the one bound to a live run of its
--     company (public.corban_pre_request, PostgREST db_pre_request): a leaked token or any other login is useless;
--   * nobody (not even the company's administrator) can give it a password, invite its e-mail, change, deactivate,
--     move or delete its membership, edit its role or give that role to someone else;
--   * its role has no financial, payout, settings, team or integration permission, and tier 'agent' (never admin);
--   * it is hidden from the team lists; history shows it by name.
-- Runs (public.valor_auto_runs): one running run per company at a time, shared by the 3-hour job and the manual
-- "Buscar na Valor" import (lease with expiry and an owner token), with the counts shown on screen.
-- Portal login: two refusals in a row (wrong e-mail or password, from the job or a person) pause the searches until the
-- login is saved again, so the portal never locks the company's user. The switch is per company and starts off.
-- Moves: move_case_from_state moves only if the contract is still where the search saw it (no step back when a person
-- or the other search moved it meanwhile).
-- Contract: tests/security/valor-auto-search-contract.sql

-- 1. The system accounts.
create table private.system_accounts (
  user_id uuid primary key references auth.users(id) on delete restrict,
  organization_id uuid not null unique references public.organizations(id) on delete restrict,
  role_id uuid not null unique,
  label text not null default 'Sistema — busca automática',
  created_at timestamptz not null default now()
);
revoke all on private.system_accounts from public, anon, authenticated;

create or replace function private.is_system_account(p_user uuid)
returns boolean language sql stable security definer set search_path to '' as $$
  select exists (select 1 from private.system_accounts s where s.user_id = p_user)
$$;
revoke all on function private.is_system_account(uuid) from public, anon, authenticated;
-- Read by the membership list policy below (only says whether an id is a system account).
grant execute on function private.is_system_account(uuid) to authenticated;

create or replace function private.is_system_role(p_role uuid)
returns boolean language sql stable security definer set search_path to '' as $$
  select exists (select 1 from private.system_accounts s where s.role_id = p_role)
$$;
revoke all on function private.is_system_role(uuid) from public, anon, authenticated;
-- The membership and role guards run with the caller's rights.
grant execute on function private.is_system_role(uuid) to authenticated;

-- 2. Membership: the system account's row is fixed; only the provisioning below writes it. Its role is never given to
-- anyone else. (Same rules as before for everything else.)
create or replace function public.guard_membership_write()
 returns trigger
 language plpgsql
 set search_path to ''
as $function$
begin
 if current_user in ('authenticated','anon') then
  if tg_op='DELETE' then raise exception 'membership_delete_forbidden'; end if;
  if current_setting('corban.membership_rpc',true) is distinct from 'on' then raise exception 'membership_write_requires_governed_rpc'; end if;
 end if;
 if current_setting('corban.system_account_rpc',true) is distinct from 'on' then
  if (tg_op in ('UPDATE','DELETE') and private.is_system_account(old.user_id))
     or (tg_op in ('INSERT','UPDATE') and private.is_system_account(new.user_id)) then
   raise exception 'system_account_protected';
  end if;
 end if;
 if tg_op in ('INSERT','UPDATE') and new.role_id is not null and private.is_system_role(new.role_id)
    and not private.is_system_account(new.user_id) then
  raise exception 'system_account_protected';
 end if;
 if tg_op='UPDATE' and (new.organization_id is distinct from old.organization_id or new.user_id is distinct from old.user_id) then raise exception 'membership_identity_immutable'; end if;
 if tg_op='DELETE' then return old; end if;
 return new;
end $function$;

-- 3. The system account's role cannot be edited by anyone through the screens.
create or replace function public.guard_organization_role_write()
 returns trigger
 language plpgsql
 set search_path to ''
as $function$
begin
  if current_user in ('authenticated','anon') and current_setting('corban.role_rpc', true) is distinct from 'on' then
    raise exception 'organization_role_write_requires_governed_rpc';
  end if;
  if tg_op = 'DELETE' then raise exception 'organization_role_delete_forbidden'; end if;
  if tg_op = 'UPDATE' then
    if new.id is distinct from old.id or new.organization_id is distinct from old.organization_id
       or new.key is distinct from old.key or new.is_system is distinct from old.is_system
       or new.created_at is distinct from old.created_at or new.created_by is distinct from old.created_by then
      raise exception 'organization_role_identity_immutable';
    end if;
    if old.is_system and new.tier is distinct from old.tier then raise exception 'system_role_tier_immutable'; end if;
    if private.is_system_role(old.id) and current_setting('corban.system_account_rpc', true) is distinct from 'on' then
      raise exception 'system_account_protected';
    end if;
    new.updated_at := now();
  end if;
  return new;
end
$function$;

-- 4. No password, no invitation: a manager can never complete or change the system account's login.
create or replace function private.login_only_in(p_org uuid, p_user uuid)
returns boolean
language sql
stable
security definer
set search_path to ''
as $$
  select not exists (select 1 from public.organization_memberships m where m.user_id = p_user and m.organization_id <> p_org)
     and not exists (select 1 from public.platform_administrators pa where pa.user_id = p_user)
     and not private.is_system_account(p_user)
$$;
revoke all on function private.login_only_in(uuid, uuid) from public, anon, authenticated;

-- 5. Hidden from the lists (Equipe, Metas, Repasse, CRM...). The account still reads its own row.
create policy organization_memberships_hide_system on public.organization_memberships as restrictive for select to authenticated
  using (user_id = (select auth.uid()) or not private.is_system_account(user_id));

-- History shows the account by name instead of its reserved e-mail.
create or replace function public.member_emails_service(p_ids uuid[])
 returns table(user_id uuid, email text)
 language sql
 stable security definer
 set search_path to ''
as $function$
  select u.id, coalesce(s.label, u.email::text) from auth.users u
  left join private.system_accounts s on s.user_id = u.id
  where u.id = any (p_ids[1:1000]) and (u.email is not null or s.user_id is not null)
$function$;

-- 6. The switch, the pause and the counter of refused logins.
alter table public.valor_portal_credentials
  add column auto_enabled boolean not null default false,
  add column auto_paused_at timestamptz,
  add column signin_refusals integer not null default 0 check (signin_refusals >= 0);

-- Saving the login again clears the pause and the counter (rest as in 20261204145548).
create or replace function public.valor_portal_save_credential(p_actor uuid, p_org uuid, p_login text, p_password text)
returns uuid language plpgsql security definer set search_path to '' as $$
declare
  v_login text := lower(btrim(coalesce(p_login, '')));
  v_password text := coalesce(p_password, '');
  v_hint text;
  v_secret uuid;
  v_id uuid;
begin
  if p_org is null then raise exception 'valor_portal_org_required'; end if;
  if length(v_login) not between 3 and 120 or length(v_password) not between 4 and 200 then raise exception 'valor_portal_invalid_credential'; end if;
  v_hint := left(v_login, 3) || '•••' || coalesce(nullif(substring(v_login from '@.*$'), ''), right(v_login, 2));
  select id, secret_id into v_id, v_secret from public.valor_portal_credentials where organization_id = p_org for update;
  if v_id is null then
    v_secret := vault.create_secret(jsonb_build_object('login', v_login, 'password', v_password)::text);
    insert into public.valor_portal_credentials (organization_id, login_hint, secret_id, created_by, updated_by)
    values (p_org, v_hint, v_secret, p_actor, p_actor) returning id into v_id;
    return v_id;
  end if;
  perform vault.update_secret(v_secret, jsonb_build_object('login', v_login, 'password', v_password)::text);
  update public.valor_portal_credentials set login_hint = v_hint, last_test_at = null, last_test_ok = null, last_test_message = null,
    auto_paused_at = null, signin_refusals = 0, updated_at = now(), updated_by = p_actor where id = v_id;
  return v_id;
end
$$;

-- The result of each sign-in to the portal ('ok', 'rejected' or anything else, which changes nothing). Returns whether
-- the searches are paused now.
create or replace function public.valor_portal_record_signin(p_org uuid, p_result text)
returns boolean language plpgsql security definer set search_path to '' as $$
declare v_paused timestamptz;
begin
  if p_result = 'ok' then
    update public.valor_portal_credentials set signin_refusals = 0 where organization_id = p_org and auto_paused_at is null;
  elsif p_result = 'rejected' then
    update public.valor_portal_credentials
    set signin_refusals = signin_refusals + 1,
        auto_paused_at = case when auto_paused_at is null and signin_refusals + 1 >= 2 then now() else auto_paused_at end
    where organization_id = p_org;
  end if;
  select auto_paused_at into v_paused from public.valor_portal_credentials where organization_id = p_org;
  return v_paused is not null;
end
$$;

create or replace function public.valor_auto_set_enabled(p_actor uuid, p_org uuid, p_enabled boolean)
returns void language plpgsql security definer set search_path to '' as $$
begin
  if p_enabled and not exists (select 1 from private.system_accounts where organization_id = p_org) then
    raise exception 'valor_auto_account_missing';
  end if;
  update public.valor_portal_credentials set auto_enabled = coalesce(p_enabled, false), updated_at = now(), updated_by = p_actor
  where organization_id = p_org;
  if not found then raise exception 'valor_portal_credential_not_found'; end if;
end
$$;

-- 7. Creates the company's system account: its fixed role, its membership and the link. The login itself (no password)
-- is created before by the server with the Auth admin API. Once per company.
create or replace function public.valor_auto_provision(p_org uuid, p_user uuid)
returns uuid language plpgsql security definer set search_path to '' as $$
declare v_role uuid;
begin
  if p_org is null or p_user is null then raise exception 'valor_auto_invalid'; end if;
  if exists (select 1 from private.system_accounts where organization_id = p_org) then raise exception 'valor_auto_account_exists'; end if;
  if exists (select 1 from public.organization_memberships where user_id = p_user)
     or exists (select 1 from public.platform_administrators where user_id = p_user)
     or not exists (select 1 from auth.users u where u.id = p_user and u.email like '%@corban-sistema.invalid') then
    raise exception 'valor_auto_user_not_fresh';
  end if;
  perform set_config('corban.system_account_rpc', 'on', true);
  perform set_config('corban.role_rpc', 'on', true);
  perform set_config('corban.membership_rpc', 'on', true);
  insert into public.organization_roles (organization_id, key, name, tier, scope, permissions, is_system, is_active)
  values (p_org, 'sistema_busca_automatica', 'Sistema — busca automática', 'agent', 'all',
          array['clientes.create','clientes.edit','clientes.view','comercial.view','esteira.edit','esteira.view',
                'propostas.create','propostas.edit','propostas.view'], true, true)
  returning id into v_role;
  insert into private.system_accounts (user_id, organization_id, role_id) values (p_user, p_org, v_role);
  insert into public.organization_memberships (organization_id, user_id, role, role_id, status) values (p_org, p_user, 'agent', v_role, 'active');
  perform set_config('corban.membership_rpc', 'off', true);
  perform set_config('corban.role_rpc', 'off', true);
  perform set_config('corban.system_account_rpc', 'off', true);
  return v_role;
end
$$;

-- 8. Runs: one running run per company (the job and the manual import share it).
create table public.valor_auto_runs (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete restrict,
  origin text not null check (origin in ('auto', 'manual')),
  status text not null default 'running' check (status in ('running', 'done', 'failed', 'abandoned')),
  lease_token uuid not null default gen_random_uuid(),
  lease_until timestamptz not null,
  session_id uuid,
  started_at timestamptz not null default now(),
  finished_at timestamptz,
  created_count integer not null default 0 check (created_count >= 0),
  moved_count integer not null default 0 check (moved_count >= 0),
  existed_count integer not null default 0 check (existed_count >= 0),
  waiting_count integer not null default 0 check (waiting_count >= 0),
  failed_count integer not null default 0 check (failed_count >= 0),
  message text check (message is null or length(message) <= 300)
);
create unique index valor_auto_runs_one_running on public.valor_auto_runs (organization_id) where status = 'running';
create index valor_auto_runs_org_started on public.valor_auto_runs (organization_id, started_at desc);
alter table public.valor_auto_runs enable row level security;
revoke all on public.valor_auto_runs from anon, authenticated;

-- Takes the company's lease, or returns nothing when another run holds it. A run whose lease expired is closed first.
create or replace function public.valor_auto_acquire(p_org uuid, p_origin text, p_seconds integer)
returns table (run_id uuid, token uuid) language plpgsql security definer set search_path to '' as $$
begin
  if p_seconds is null or p_seconds not between 30 and 900 then raise exception 'valor_auto_invalid_lease'; end if;
  update public.valor_auto_runs r set status = 'abandoned', finished_at = now(), message = 'Interrompida antes de terminar.'
  where r.organization_id = p_org and r.status = 'running' and r.lease_until < now();
  begin
    return query insert into public.valor_auto_runs (organization_id, origin, lease_until)
      values (p_org, p_origin, now() + make_interval(secs => p_seconds)) returning valor_auto_runs.id, valor_auto_runs.lease_token;
  exception when unique_violation then return;
  end;
end
$$;

-- Extends the lease; false when the run is no longer the holder (it must stop writing).
create or replace function public.valor_auto_heartbeat(p_run uuid, p_token uuid, p_seconds integer)
returns boolean language plpgsql security definer set search_path to '' as $$
begin
  if p_seconds is null or p_seconds not between 30 and 900 then raise exception 'valor_auto_invalid_lease'; end if;
  update public.valor_auto_runs set lease_until = now() + make_interval(secs => p_seconds)
  where id = p_run and lease_token = p_token and status = 'running' and lease_until >= now();
  return found;
end
$$;

-- Binds the system account's session to the run: only that session may write, and only while the lease lives.
create or replace function public.valor_auto_bind_session(p_run uuid, p_token uuid, p_session uuid)
returns boolean language plpgsql security definer set search_path to '' as $$
begin
  update public.valor_auto_runs set session_id = p_session
  where id = p_run and lease_token = p_token and status = 'running' and lease_until >= now() and session_id is null;
  return found;
end
$$;

create or replace function public.valor_auto_finish(p_run uuid, p_token uuid, p_status text, p_counts jsonb, p_message text)
returns boolean language plpgsql security definer set search_path to '' as $$
begin
  if p_status not in ('done', 'failed') then raise exception 'valor_auto_invalid_status'; end if;
  update public.valor_auto_runs set status = p_status, finished_at = now(), session_id = null,
    created_count = greatest(coalesce((p_counts->>'created')::int, 0), 0), moved_count = greatest(coalesce((p_counts->>'moved')::int, 0), 0),
    existed_count = greatest(coalesce((p_counts->>'existed')::int, 0), 0), waiting_count = greatest(coalesce((p_counts->>'waiting')::int, 0), 0),
    failed_count = greatest(coalesce((p_counts->>'failed')::int, 0), 0), message = left(p_message, 300)
  where id = p_run and lease_token = p_token and status = 'running';
  return found;
end
$$;

-- The companies the 3-hour job visits: only ids. Everything else is checked again per company.
create or replace function public.valor_auto_due_companies()
returns setof uuid language sql stable security definer set search_path to '' as $$
  select c.organization_id from public.valor_portal_credentials c
  join public.organizations o on o.id = c.organization_id and o.is_active
  join private.system_accounts s on s.organization_id = c.organization_id
  where c.auto_enabled and c.auto_paused_at is null
  order by c.organization_id
$$;

-- The company's system account id, for the server (null when not created yet).
create or replace function public.valor_auto_account(p_org uuid)
returns uuid language sql stable security definer set search_path to '' as $$
  select s.user_id from private.system_accounts s where s.organization_id = p_org
$$;

-- 9. Every API request of a system account must come from the session bound to a live run of its company.
-- Runs for every request (PostgREST db_pre_request): one primary-key lookup for everyone else.
create or replace function public.corban_pre_request()
returns void language plpgsql stable security definer set search_path to '' as $$
declare
  v_claims jsonb;
  v_sub text;
  v_org uuid;
begin
  v_claims := nullif(current_setting('request.jwt.claims', true), '')::jsonb;
  v_sub := v_claims ->> 'sub';
  if v_sub is null or v_sub !~ '^[0-9a-fA-F-]{36}$' then return; end if;
  select s.organization_id into v_org from private.system_accounts s where s.user_id = v_sub::uuid;
  if v_org is null then return; end if;
  if not exists (
    select 1 from public.valor_auto_runs r
    where r.organization_id = v_org and r.status = 'running' and r.lease_until >= now()
      and r.session_id is not null and r.session_id::text = (v_claims ->> 'session_id')
  ) then
    raise exception 'system_account_outside_run' using errcode = '42501';
  end if;
end
$$;
revoke all on function public.corban_pre_request() from public;
grant execute on function public.corban_pre_request() to anon, authenticated, service_role;
alter role authenticator set pgrst.db_pre_request = 'public.corban_pre_request';
notify pgrst, 'reload config';

-- 10. Moves only if the contract is still in the state the search saw (compare-and-set), through the same function.
create or replace function public.move_case_from_state(p_case_id uuid, p_from_state text, p_stage_id uuid, p_note text default null,
  p_pendency_due_at timestamptz default null, p_paid_on date default null)
returns text language plpgsql security definer set search_path to '' as $$
declare v_state text; v_org uuid;
begin
  select c.canonical_state, c.organization_id into v_state, v_org from public.operational_cases c where c.id = p_case_id;
  if not found or auth.uid() is null or not public.is_active_organization_member(v_org) or not public.has_permission(v_org, 'esteira.edit')
     or not exists (select 1 from public.operational_cases c join public.proposals_v2 p on p.id = c.proposal_id
                    where c.id = p_case_id and private.can_see_proposal_row(p.organization_id, p.seller_id, p.created_by)) then
    raise exception 'operational_case_not_found_or_forbidden';
  end if;
  select c.canonical_state into v_state from public.operational_cases c where c.id = p_case_id for update;
  if v_state is distinct from p_from_state then raise exception 'stage_changed_meanwhile'; end if;
  return public.move_case_to_stage(p_case_id, p_stage_id, p_note, p_pendency_due_at, p_paid_on);
end
$$;
revoke all on function public.move_case_from_state(uuid, text, uuid, text, timestamptz, date) from public, anon;
grant execute on function public.move_case_from_state(uuid, text, uuid, text, timestamptz, date) to authenticated;

revoke all on function public.valor_portal_save_credential(uuid, uuid, text, text) from public, anon, authenticated;
grant execute on function public.valor_portal_save_credential(uuid, uuid, text, text) to service_role;
do $$ declare f text; begin
  foreach f in array array['public.valor_portal_record_signin(uuid, text)', 'public.valor_auto_set_enabled(uuid, uuid, boolean)',
    'public.valor_auto_provision(uuid, uuid)', 'public.valor_auto_acquire(uuid, text, integer)', 'public.valor_auto_heartbeat(uuid, uuid, integer)',
    'public.valor_auto_bind_session(uuid, uuid, uuid)', 'public.valor_auto_finish(uuid, uuid, text, jsonb, text)', 'public.valor_auto_due_companies()', 'public.valor_auto_account(uuid)'] loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
    execute format('grant execute on function %s to service_role', f);
  end loop;
end $$;

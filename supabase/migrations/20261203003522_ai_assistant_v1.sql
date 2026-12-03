-- AI assistant, stage 1 (read-only assistant; plan docs/superpowers/plans/2026-12-02-assistente-ia-etapa1.md, ADR-0074).
-- Who may use it: the company switch (ai_assistant_settings) and one row per user enabled by the company admin
-- (ai_assistant_members), each with a monthly credit limit; the company has a mandatory monthly cap (<= 50000).
-- Metering is server-only: begin/reserve/settle/reconcile run only as service_role, with the org and user taken from the
-- server-verified session (begin/reserve re-check access) or from the operation itself (settle/reconcile never re-check,
-- so a cost already incurred is always recorded). One unresolved paid call per user on the whole platform.
-- Effective credits of an operation = reconciled ?? settled ?? reserved. Operations and events are append-only.
-- Lock order in every function that touches the budget: user (global) -> organization -> row.
-- 1 credit = US$ 0.001 of provider cost (cost kept apart in micro-USD).

create table public.ai_assistant_settings(
  organization_id uuid primary key references public.organizations(id) on delete cascade,
  enabled boolean not null default false,
  monthly_cap_credits integer not null default 20000 check (monthly_cap_credits between 0 and 50000),
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users(id) on delete set null
);

create table public.ai_assistant_members(
  organization_id uuid not null references public.organizations(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  enabled boolean not null default false,
  monthly_limit_credits integer not null default 500 check (monthly_limit_credits between 0 and 50000),
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users(id) on delete set null,
  primary key (organization_id, user_id)
);

create table public.ai_questions(
  id uuid primary key,
  organization_id uuid not null references public.organizations(id) on delete restrict,
  user_id uuid not null references auth.users(id) on delete restrict,
  created_at timestamptz not null default now(),
  status text not null default 'open' check (status in ('open', 'done', 'stopped')),
  closed_at timestamptz
);
create index ai_questions_user_recent on public.ai_questions(user_id, created_at desc);

create table public.ai_usage_operations(
  id uuid primary key default gen_random_uuid(),
  question_id uuid not null references public.ai_questions(id) on delete restrict,
  attempt integer not null check (attempt between 1 and 5),
  organization_id uuid not null references public.organizations(id) on delete restrict,
  user_id uuid not null references auth.users(id) on delete restrict,
  created_at timestamptz not null default now(),
  month date not null,
  model text not null check (length(model) between 1 and 80),
  price_version text not null check (length(price_version) between 1 and 40),
  reserved_credits integer not null check (reserved_credits between 1 and 5000),
  unique (question_id, attempt)
);
create index ai_usage_operations_user on public.ai_usage_operations(user_id, created_at desc);
create index ai_usage_operations_org_month on public.ai_usage_operations(organization_id, month);

create table public.ai_usage_events(
  id bigint generated always as identity primary key,
  operation_id uuid not null references public.ai_usage_operations(id) on delete restrict,
  kind text not null check (kind in ('settled', 'unknown', 'reconciled')),
  created_at timestamptz not null default now(),
  input_tokens integer not null default 0 check (input_tokens >= 0),
  cache_read_tokens integer not null default 0 check (cache_read_tokens >= 0),
  cache_write_tokens integer not null default 0 check (cache_write_tokens >= 0),
  output_tokens integer not null default 0 check (output_tokens >= 0),
  cost_usd_micro bigint not null default 0 check (cost_usd_micro >= 0),
  credits integer not null check (credits between 0 and 100000),
  evidence text check (evidence is null or length(evidence) between 1 and 500)
);
create unique index ai_usage_events_one_outcome on public.ai_usage_events(operation_id) where kind in ('settled', 'unknown');
create unique index ai_usage_events_one_reconcile on public.ai_usage_events(operation_id) where kind = 'reconciled';

alter table public.ai_assistant_settings enable row level security;
alter table public.ai_assistant_members enable row level security;
alter table public.ai_questions enable row level security;
alter table public.ai_usage_operations enable row level security;
alter table public.ai_usage_events enable row level security;
revoke all on public.ai_assistant_settings, public.ai_assistant_members, public.ai_questions,
              public.ai_usage_operations, public.ai_usage_events from public, anon, authenticated;

-- Append-only: operations and events never change; a question only moves open -> done|stopped.
create or replace function private.ai_append_only() returns trigger language plpgsql set search_path = '' as $$
begin
  if tg_table_name = 'ai_questions' and tg_op = 'UPDATE' then
    if old.status = 'open' and new.status in ('done', 'stopped') and new.id = old.id and new.organization_id = old.organization_id
       and new.user_id = old.user_id and new.created_at = old.created_at then
      return new;
    end if;
  end if;
  raise exception 'ai_history_is_append_only';
end $$;
create trigger ai_questions_append_only before update or delete on public.ai_questions for each row execute function private.ai_append_only();
create trigger ai_operations_append_only before update or delete on public.ai_usage_operations for each row execute function private.ai_append_only();
create trigger ai_events_append_only before update or delete on public.ai_usage_events for each row execute function private.ai_append_only();
create trigger ai_questions_no_truncate before truncate on public.ai_questions for each statement execute function private.ai_append_only();
create trigger ai_operations_no_truncate before truncate on public.ai_usage_operations for each statement execute function private.ai_append_only();
create trigger ai_events_no_truncate before truncate on public.ai_usage_events for each statement execute function private.ai_append_only();

-- ---------------------------------------------------------------- helpers (private)
create or replace function private.ai_month() returns date language sql stable set search_path = '' as $$
  select date_trunc('month', now() at time zone 'America/Sao_Paulo')::date
$$;

create or replace function private.ai_lock_user(p_user uuid) returns void language sql set search_path = '' as $$
  select pg_advisory_xact_lock(hashtextextended('ai:user:' || p_user::text, 0))
$$;
create or replace function private.ai_lock_org(p_org uuid) returns void language sql set search_path = '' as $$
  select pg_advisory_xact_lock(hashtextextended('ai:org:' || p_org::text, 0))
$$;

create or replace function private.ai_effective_credits(p_op uuid, p_reserved integer) returns integer language sql stable set search_path = '' as $$
  select coalesce(
    (select e.credits from public.ai_usage_events e where e.operation_id = p_op and e.kind = 'reconciled'),
    (select e.credits from public.ai_usage_events e where e.operation_id = p_op and e.kind = 'settled'),
    p_reserved)
$$;

create or replace function private.ai_used(p_org uuid, p_user uuid, p_month date) returns integer language sql stable set search_path = '' as $$
  select coalesce(sum(private.ai_effective_credits(o.id, o.reserved_credits)), 0)::integer
  from public.ai_usage_operations o
  where o.organization_id = p_org and o.month = p_month and (p_user is null or o.user_id = p_user)
$$;

-- Unresolved = no outcome yet, or 'unknown' not reconciled. Platform-wide for the user.
create or replace function private.ai_user_unresolved(p_user uuid) returns boolean language sql stable set search_path = '' as $$
  select exists (
    select 1 from public.ai_usage_operations o
    where o.user_id = p_user
      and not exists (select 1 from public.ai_usage_events e where e.operation_id = o.id and e.kind in ('settled', 'reconciled'))
  )
$$;

-- Access of a user in a company: null when allowed, otherwise the reason.
create or replace function private.ai_access_reason(p_org uuid, p_user uuid) returns text language sql stable set search_path = '' as $$
  select case
    when not exists (select 1 from public.organization_memberships m where m.organization_id = p_org and m.user_id = p_user and m.status = 'active') then 'ai_not_member'
    when not coalesce((select s.enabled from public.ai_assistant_settings s where s.organization_id = p_org), false) then 'ai_org_disabled'
    when not coalesce((select a.enabled from public.ai_assistant_members a where a.organization_id = p_org and a.user_id = p_user), false) then 'ai_not_enabled'
  end
$$;

-- ---------------------------------------------------------------- server-only metering
create or replace function public.ai_assistant_begin(p_org uuid, p_user uuid, p_question uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare q public.ai_questions%rowtype; v_reason text;
begin
  if p_org is null or p_user is null or p_question is null then raise exception 'ai_invalid_request'; end if;
  perform private.ai_lock_user(p_user);
  perform private.ai_lock_org(p_org);
  select * into q from public.ai_questions x where x.id = p_question for update;
  if q.id is not null then
    if q.organization_id <> p_org or q.user_id <> p_user then raise exception 'ai_question_conflict'; end if;
    return jsonb_build_object('created', false, 'status', q.status);
  end if;
  v_reason := private.ai_access_reason(p_org, p_user);
  if v_reason is not null then raise exception '%', v_reason; end if;
  update public.ai_questions set status = 'stopped', closed_at = now()
  where user_id = p_user and organization_id = p_org and status = 'open' and created_at < now() - interval '2 minutes';
  if (select count(*) from public.ai_questions x where x.user_id = p_user and x.created_at > now() - interval '60 seconds') >= 10 then
    raise exception 'ai_rate_limited';
  end if;
  insert into public.ai_questions(id, organization_id, user_id) values (p_question, p_org, p_user);
  return jsonb_build_object('created', true, 'status', 'open');
end $$;

create or replace function public.ai_assistant_close_question(p_question uuid, p_status text) returns void
language plpgsql security definer set search_path = '' as $$
declare q public.ai_questions%rowtype;
begin
  if p_status not in ('done', 'stopped') then raise exception 'ai_invalid_request'; end if;
  select * into q from public.ai_questions x where x.id = p_question;
  if q.id is null then raise exception 'ai_question_not_found'; end if;
  perform private.ai_lock_user(q.user_id);
  perform private.ai_lock_org(q.organization_id);
  update public.ai_questions set status = p_status, closed_at = now() where id = p_question and status = 'open';
end $$;

create or replace function public.ai_assistant_reserve(p_org uuid, p_user uuid, p_question uuid, p_attempt integer,
  p_model text, p_price_version text, p_credits integer) returns uuid
language plpgsql security definer set search_path = '' as $$
declare o public.ai_usage_operations%rowtype; q public.ai_questions%rowtype; v_reason text; v_month date := private.ai_month(); v_id uuid;
begin
  if p_org is null or p_user is null or p_question is null or p_attempt not between 1 and 5 or p_credits not between 1 and 5000
     or coalesce(length(p_model), 0) not between 1 and 80 or coalesce(length(p_price_version), 0) not between 1 and 40 then
    raise exception 'ai_invalid_request';
  end if;
  perform private.ai_lock_user(p_user);
  perform private.ai_lock_org(p_org);
  select * into o from public.ai_usage_operations x where x.question_id = p_question and x.attempt = p_attempt;
  if o.id is not null then
    if o.organization_id = p_org and o.user_id = p_user and o.model = p_model and o.price_version = p_price_version and o.reserved_credits = p_credits then
      return o.id;
    end if;
    raise exception 'ai_reserve_conflict';
  end if;
  v_reason := private.ai_access_reason(p_org, p_user);
  if v_reason is not null then raise exception '%', v_reason; end if;
  select * into q from public.ai_questions x where x.id = p_question for update;
  if q.id is null or q.organization_id <> p_org or q.user_id <> p_user or q.status <> 'open' then raise exception 'ai_question_closed'; end if;
  if private.ai_user_unresolved(p_user) then raise exception 'ai_call_in_flight'; end if;
  if private.ai_used(p_org, p_user, v_month) + p_credits >
     (select a.monthly_limit_credits from public.ai_assistant_members a where a.organization_id = p_org and a.user_id = p_user) then
    raise exception 'ai_limit_reached';
  end if;
  if private.ai_used(p_org, null, v_month) + p_credits >
     (select s.monthly_cap_credits from public.ai_assistant_settings s where s.organization_id = p_org) then
    raise exception 'ai_org_cap_reached';
  end if;
  insert into public.ai_usage_operations(question_id, attempt, organization_id, user_id, month, model, price_version, reserved_credits)
  values (p_question, p_attempt, p_org, p_user, v_month, p_model, p_price_version, p_credits)
  returning id into v_id;
  return v_id;
end $$;

create or replace function public.ai_assistant_settle(p_op uuid, p_status text, p_input integer, p_cache_read integer,
  p_cache_write integer, p_output integer, p_cost_micro bigint, p_credits integer) returns void
language plpgsql security definer set search_path = '' as $$
declare o public.ai_usage_operations%rowtype; e public.ai_usage_events%rowtype;
begin
  if p_status not in ('settled', 'unknown') or least(p_input, p_cache_read, p_cache_write, p_output) < 0 or p_cost_micro < 0
     or p_credits not between 0 and 100000 then
    raise exception 'ai_invalid_request';
  end if;
  select * into o from public.ai_usage_operations x where x.id = p_op;
  if o.id is null then raise exception 'ai_operation_not_found'; end if;
  perform private.ai_lock_user(o.user_id);
  perform private.ai_lock_org(o.organization_id);
  perform 1 from public.ai_usage_operations x where x.id = p_op for update;
  select * into e from public.ai_usage_events x where x.operation_id = p_op and x.kind in ('settled', 'unknown');
  if e.id is not null then
    if e.kind = p_status and e.input_tokens = p_input and e.cache_read_tokens = p_cache_read and e.cache_write_tokens = p_cache_write
       and e.output_tokens = p_output and e.cost_usd_micro = p_cost_micro and e.credits = p_credits then
      return;
    end if;
    raise exception 'ai_settle_conflict';
  end if;
  insert into public.ai_usage_events(operation_id, kind, input_tokens, cache_read_tokens, cache_write_tokens, output_tokens, cost_usd_micro, credits)
  values (p_op, p_status, p_input, p_cache_read, p_cache_write, p_output, p_cost_micro,
          case when p_status = 'unknown' then o.reserved_credits else p_credits end);
end $$;

create or replace function public.ai_assistant_op_status(p_op uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'outcome', (select e.kind from public.ai_usage_events e where e.operation_id = p_op and e.kind in ('settled', 'unknown')),
    'reconciled', exists (select 1 from public.ai_usage_events e where e.operation_id = p_op and e.kind = 'reconciled'))
  from public.ai_usage_operations o where o.id = p_op
$$;

create or replace function public.ai_assistant_reconcile(p_op uuid, p_input integer, p_cache_read integer, p_cache_write integer,
  p_output integer, p_cost_micro bigint, p_credits integer, p_evidence text) returns void
language plpgsql security definer set search_path = '' as $$
declare o public.ai_usage_operations%rowtype; v_outcome text; r public.ai_usage_events%rowtype;
begin
  if least(p_input, p_cache_read, p_cache_write, p_output) < 0 or p_cost_micro < 0 or p_credits not between 0 and 100000
     or coalesce(length(btrim(p_evidence)), 0) not between 1 and 500 then
    raise exception 'ai_invalid_request';
  end if;
  select * into o from public.ai_usage_operations x where x.id = p_op;
  if o.id is null then raise exception 'ai_operation_not_found'; end if;
  perform private.ai_lock_user(o.user_id);
  perform private.ai_lock_org(o.organization_id);
  perform 1 from public.ai_usage_operations x where x.id = p_op for update;
  select * into r from public.ai_usage_events x where x.operation_id = p_op and x.kind = 'reconciled';
  if r.id is not null then
    if r.input_tokens = p_input and r.cache_read_tokens = p_cache_read and r.cache_write_tokens = p_cache_write and r.output_tokens = p_output
       and r.cost_usd_micro = p_cost_micro and r.credits = p_credits and r.evidence = btrim(p_evidence) then
      return;
    end if;
    raise exception 'ai_settle_conflict';
  end if;
  select x.kind into v_outcome from public.ai_usage_events x where x.operation_id = p_op and x.kind in ('settled', 'unknown');
  if v_outcome = 'settled' then raise exception 'ai_settle_conflict'; end if;
  if v_outcome is null then
    if o.created_at > now() - interval '15 minutes' then raise exception 'ai_operation_not_stale'; end if;
    insert into public.ai_usage_events(operation_id, kind, credits) values (p_op, 'unknown', o.reserved_credits);
  end if;
  insert into public.ai_usage_events(operation_id, kind, input_tokens, cache_read_tokens, cache_write_tokens, output_tokens, cost_usd_micro, credits, evidence)
  values (p_op, 'reconciled', p_input, p_cache_read, p_cache_write, p_output, p_cost_micro, p_credits, btrim(p_evidence));
end $$;

-- ---------------------------------------------------------------- user-facing (authenticated)
create or replace function public.ai_assistant_my_status(p_org uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v_user uuid := auth.uid(); v_reason text; v_month date := private.ai_month(); v_limit integer; v_cap integer; v_used integer; v_org_used integer;
begin
  if v_user is null or p_org is null or not public.is_active_organization_member(p_org) then raise exception 'not_authorized'; end if;
  v_reason := private.ai_access_reason(p_org, v_user);
  select a.monthly_limit_credits into v_limit from public.ai_assistant_members a where a.organization_id = p_org and a.user_id = v_user;
  select s.monthly_cap_credits into v_cap from public.ai_assistant_settings s where s.organization_id = p_org;
  v_used := private.ai_used(p_org, v_user, v_month);
  v_org_used := private.ai_used(p_org, null, v_month);
  if v_reason is null and v_used >= v_limit then v_reason := 'ai_limit_reached'; end if;
  if v_reason is null and v_org_used >= v_cap then v_reason := 'ai_org_cap_reached'; end if;
  return jsonb_build_object('allowed', v_reason is null, 'reason', v_reason, 'limit', v_limit, 'used_month', v_used,
                            'org_cap', v_cap, 'org_used', v_org_used, 'busy', private.ai_user_unresolved(v_user));
end $$;

create or replace function public.ai_assistant_set_org(p_org uuid, p_enabled boolean, p_monthly_cap integer) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null or p_org is null or not public.has_active_organization_role(p_org, array['admin']) then raise exception 'not_authorized'; end if;
  if p_enabled is null or p_monthly_cap is null or p_monthly_cap not between 0 and 50000 then raise exception 'ai_invalid_request'; end if;
  perform private.ai_lock_org(p_org);
  insert into public.ai_assistant_settings(organization_id, enabled, monthly_cap_credits, updated_by)
  values (p_org, p_enabled, p_monthly_cap, auth.uid())
  on conflict (organization_id) do update set enabled = excluded.enabled, monthly_cap_credits = excluded.monthly_cap_credits,
    updated_at = now(), updated_by = excluded.updated_by;
end $$;

create or replace function public.ai_assistant_set_member(p_org uuid, p_user uuid, p_enabled boolean, p_monthly_limit integer) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null or p_org is null or not public.has_active_organization_role(p_org, array['admin']) then raise exception 'not_authorized'; end if;
  if p_user is null or p_enabled is null or p_monthly_limit is null or p_monthly_limit not between 0 and 50000 then raise exception 'ai_invalid_request'; end if;
  if not exists (select 1 from public.organization_memberships m where m.organization_id = p_org and m.user_id = p_user and m.status = 'active') then
    raise exception 'ai_not_member';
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
  where m.organization_id = p_org and m.status = 'active'
  order by m.role, u.email;
end $$;

create or replace function public.ai_assistant_org_settings(p_org uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if auth.uid() is null or p_org is null or not public.has_active_organization_role(p_org, array['admin']) then raise exception 'not_authorized'; end if;
  return coalesce((select jsonb_build_object('enabled', s.enabled, 'monthly_cap', s.monthly_cap_credits)
                   from public.ai_assistant_settings s where s.organization_id = p_org),
                  jsonb_build_object('enabled', false, 'monthly_cap', 20000))
         || jsonb_build_object('org_used', private.ai_used(p_org, null, private.ai_month()));
end $$;

-- ---------------------------------------------------------------- grants
revoke all on function private.ai_append_only(), private.ai_month(), private.ai_lock_user(uuid), private.ai_lock_org(uuid),
  private.ai_effective_credits(uuid, integer), private.ai_used(uuid, uuid, date), private.ai_user_unresolved(uuid),
  private.ai_access_reason(uuid, uuid) from public, anon, authenticated;

revoke all on function public.ai_assistant_begin(uuid, uuid, uuid), public.ai_assistant_close_question(uuid, text),
  public.ai_assistant_reserve(uuid, uuid, uuid, integer, text, text, integer),
  public.ai_assistant_settle(uuid, text, integer, integer, integer, integer, bigint, integer),
  public.ai_assistant_op_status(uuid),
  public.ai_assistant_reconcile(uuid, integer, integer, integer, integer, bigint, integer, text) from public, anon, authenticated;
grant execute on function public.ai_assistant_begin(uuid, uuid, uuid), public.ai_assistant_close_question(uuid, text),
  public.ai_assistant_reserve(uuid, uuid, uuid, integer, text, text, integer),
  public.ai_assistant_settle(uuid, text, integer, integer, integer, integer, bigint, integer),
  public.ai_assistant_op_status(uuid),
  public.ai_assistant_reconcile(uuid, integer, integer, integer, integer, bigint, integer, text) to service_role;

revoke all on function public.ai_assistant_my_status(uuid), public.ai_assistant_set_org(uuid, boolean, integer),
  public.ai_assistant_set_member(uuid, uuid, boolean, integer), public.ai_assistant_members_list(uuid),
  public.ai_assistant_org_settings(uuid) from public, anon;
grant execute on function public.ai_assistant_my_status(uuid), public.ai_assistant_set_org(uuid, boolean, integer),
  public.ai_assistant_set_member(uuid, uuid, boolean, integer), public.ai_assistant_members_list(uuid),
  public.ai_assistant_org_settings(uuid) to authenticated;

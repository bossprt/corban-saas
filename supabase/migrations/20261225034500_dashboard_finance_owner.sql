-- Per-organization dashboard restriction. No row preserves existing permissions.
create table private.dashboard_finance_owner (
  organization_id uuid primary key references public.organizations(id) on delete cascade,
  user_id uuid references auth.users(id) on delete set null
);
alter table private.dashboard_finance_owner enable row level security;
revoke all on private.dashboard_finance_owner from public, anon, authenticated, service_role;

-- Keep only operational measures. Never return financial values to the browser or assistant.
create function private.production_board(b jsonb) returns jsonb
language sql immutable set search_path = '' as $$
  select jsonb_build_object(
    'finance_visible', false,
    'period', b->'period',
    'current', jsonb_build_object('production', b#>'{current,production}', 'contracts', b#>'{current,contracts}'),
    'previous', jsonb_build_object('production', b#>'{previous,production}', 'contracts', b#>'{previous,contracts}'),
    'attention', jsonb_build_object('overdue', jsonb_build_object('n', b#>'{attention,overdue,n}')),
    'pipeline', b->'pipeline',
    'series', (select coalesce(jsonb_agg(jsonb_build_object('day', s->'day',
      'contracts', s->'contracts', 'production', s->'production') order by i), '[]'::jsonb)
      from jsonb_array_elements(b->'series') with ordinality as x(s,i)),
    'sellers', (select coalesce(jsonb_agg(jsonb_build_object('id', s->'id', 'name', s->'name',
      'contracts', s->'contracts', 'production', s->'production') order by i), '[]'::jsonb)
      from jsonb_array_elements(b->'sellers') with ordinality as x(s,i)),
    'banks', '[]'::jsonb
  )
$$;
revoke all on function private.production_board(jsonb) from public, anon, authenticated, service_role;

-- Preserve the deployed calculation, period checks, tenant checks and execute grants.
do $migration$
declare
  original text := pg_get_functiondef('public.owner_dashboard(uuid,date,date,date,date)'::regprocedure);
  guard text := $guard$  if exists (
    select 1 from private.dashboard_finance_owner d
    where d.organization_id = p_org and d.user_id is distinct from auth.uid()
  ) then
    return private.production_board(v_result);
  end if;
  return v_result;$guard$;
begin
  if regexp_count(original, '  return v_result;') <> 1
     or strpos(original, 'public.has_permission') = 0 or strpos(original, 'private.production_board') > 0 then
    raise exception 'Unexpected dashboard definition';
  end if;
  execute replace(original, '  return v_result;', guard);
end
$migration$;

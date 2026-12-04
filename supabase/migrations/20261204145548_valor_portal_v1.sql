-- Banco Valor Titan portal login kept per company (owner, 04/12/2026). The portal has no export; the server reads the
-- company's operations through the portal's own API with this login and turns them into contracts (Propostas >
-- Importar contratos > Banco Valor (portal)). One login per company. The e-mail and password are stored together in
-- Supabase Vault (encrypted); the table keeps only a masked hint of the e-mail and the result of the last connection
-- test. Tenants never read the table or the secret: only the server (service role), after checking the user is the
-- company's administrator (or may import contracts, for the search), calls these functions.
-- import_from: operations created in the portal before this day are never imported (owner, 04/12/2026: nothing from
-- July 2026 or before); null means only the period chosen on the search applies.
-- valor_links: the Corban table the owner picked for a portal product + table ("variante"), remembered for later
-- searches; the administrator can forget one in Configuração > Banco Valor. Same rules as bevicred_links.
-- Contract: tests/security/valor-portal-contract.sql

create table public.valor_portal_credentials (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null unique references public.organizations(id) on delete restrict,
  login_hint text not null,
  import_from date check (import_from is null or import_from >= date '2020-01-01'),
  secret_id uuid not null unique,
  last_test_at timestamptz,
  last_test_ok boolean,
  last_test_message text check (last_test_message is null or length(last_test_message) <= 300),
  created_at timestamptz not null default now(),
  created_by uuid references auth.users(id) on delete set null,
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users(id) on delete set null
);

alter table public.valor_portal_credentials enable row level security;
revoke all on public.valor_portal_credentials from anon, authenticated;

-- Creates the company's login or replaces it (same row, same secret).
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
    updated_at = now(), updated_by = p_actor where id = v_id;
  return v_id;
end
$$;

-- The decrypted login and password of the company, for the server to sign in to the portal. Null when none.
create or replace function public.valor_portal_credential_secret(p_org uuid)
returns jsonb language sql stable security definer set search_path to '' as $$
  select s.decrypted_secret::jsonb from public.valor_portal_credentials c join vault.decrypted_secrets s on s.id = c.secret_id
  where c.organization_id = p_org;
$$;

create or replace function public.valor_portal_record_test(p_org uuid, p_ok boolean, p_message text)
returns void language plpgsql security definer set search_path to '' as $$
begin
  update public.valor_portal_credentials set last_test_at = now(), last_test_ok = p_ok, last_test_message = left(p_message, 300)
  where organization_id = p_org;
  if not found then raise exception 'valor_portal_credential_not_found'; end if;
end
$$;

-- The first day whose operations may be imported (null clears it).
create or replace function public.valor_portal_set_import_from(p_actor uuid, p_org uuid, p_day date)
returns void language plpgsql security definer set search_path to '' as $$
begin
  if p_day is not null and (p_day < date '2020-01-01' or p_day > current_date + 366) then raise exception 'valor_portal_invalid_import_from'; end if;
  update public.valor_portal_credentials set import_from = p_day, updated_at = now(), updated_by = p_actor where organization_id = p_org;
  if not found then raise exception 'valor_portal_credential_not_found'; end if;
end
$$;

revoke all on function public.valor_portal_save_credential(uuid, uuid, text, text) from public, anon, authenticated;
revoke all on function public.valor_portal_credential_secret(uuid) from public, anon, authenticated;
revoke all on function public.valor_portal_record_test(uuid, boolean, text) from public, anon, authenticated;
grant execute on function public.valor_portal_save_credential(uuid, uuid, text, text) to service_role;
grant execute on function public.valor_portal_credential_secret(uuid) to service_role;
grant execute on function public.valor_portal_record_test(uuid, boolean, text) to service_role;
revoke all on function public.valor_portal_set_import_from(uuid, uuid, date) from public, anon, authenticated;
grant execute on function public.valor_portal_set_import_from(uuid, uuid, date) to service_role;

create table public.valor_links (
  organization_id uuid not null references public.organizations(id) on delete restrict,
  kind text not null check (kind = 'table'),
  external_key text not null check (length(external_key) between 1 and 200),
  external_label text not null check (length(external_label) between 1 and 200),
  target_id uuid not null,
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users(id) on delete set null,
  primary key (organization_id, kind, external_key)
);

alter table public.valor_links enable row level security;
revoke all on public.valor_links from anon, authenticated;

-- A link must point to a table of the same company.
create or replace function private.guard_valor_link_target()
returns trigger language plpgsql set search_path to '' as $$
begin
  if not exists (select 1 from public.product_tables t where t.id = new.target_id and t.organization_id = new.organization_id) then
    raise exception 'valor_link_target_not_in_company';
  end if;
  return new;
end
$$;
revoke all on function private.guard_valor_link_target() from public, anon, authenticated;
create trigger valor_links_target before insert or update on public.valor_links
  for each row execute function private.guard_valor_link_target();

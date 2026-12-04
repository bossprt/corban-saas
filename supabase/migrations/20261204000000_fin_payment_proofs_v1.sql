-- Automatic settlement of payables from the receipt of a Pix sent (design v2, approved 03/12/2026).
--
-- A program in the owner's Google account reads the bank e-mail and sends receipts of registered receivers with a key
-- that can do nothing else. All decisions are here: it settles only when exactly one open manual payable of that supplier
-- has that value (overdue, or due within 10 days of the Pix); anything unsure waits for a signed-in person.
-- It starts in rehearsal (says what it would do, writes nothing). It never creates, changes the value of, cancels or
-- deletes an entry. CPF, Pix key, agency and account of the receiver are never stored.

-- 1. Names ------------------------------------------------------------------------------------------------------------

-- A name without CPF: MEI legal names carry the owner's CPF. 11 digits (plain, formatted or masked) are removed;
-- a longer run (a CNPJ) is left alone.
create or replace function private.fin_clean_name(p text)
returns text language sql immutable set search_path to '' as $$
  select btrim(regexp_replace(regexp_replace(coalesce(p, ''),
    '(?<![0-9*])[0-9*]{3}\.?[0-9]{3}\.?[0-9]{3}-?[0-9*]{2}(?![0-9*])', ' ', 'g'), '\s+', ' ', 'g'), ' -')
$$;

-- How names are compared: without CPF, accents, case or punctuation. The Gmail program does the same.
create or replace function private.fin_norm_name(p text)
returns text language sql immutable set search_path to '' as $$
  select btrim(regexp_replace(
    upper(regexp_replace(normalize(private.fin_clean_name(p), NFD), '[̀-ͯ]', '', 'g')),
    '[^A-Z0-9]+', ' ', 'g'))
$$;

revoke all on function private.fin_clean_name(text) from public;
revoke all on function private.fin_norm_name(text) from public;

-- 2. Tables -----------------------------------------------------------------------------------------------------------

create table public.fin_proof_settings (
  organization_id uuid primary key references public.organizations(id) on delete cascade,
  mode text not null default 'rehearsal' check (mode in ('rehearsal', 'live')),
  bank_account_id uuid not null,
  start_on date,
  telegram_chat_id text check (telegram_chat_id is null or telegram_chat_id ~ '^-?[0-9]{5,20}$'),
  updated_by uuid,
  updated_at timestamptz not null default now(),
  foreign key (organization_id, bank_account_id) references public.fin_bank_accounts (organization_id, id),
  check ((mode = 'live') = (start_on is not null))
);
create index fin_proof_settings_bank on public.fin_proof_settings (bank_account_id);

-- Receiver of a Pix -> supplier. The company has no supplier registry: the supplier is the text of the entries
-- (fin_entries.counterpart). Deactivated, never deleted.
create table public.fin_payee_links (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  payee_name text not null check (length(payee_name) between 2 and 120),
  payee_key text not null check (length(payee_key) >= 2),
  cnpj text check (cnpj is null or cnpj ~ '^[0-9]{14}$'),
  counterpart text not null check (length(counterpart) between 2 and 120),
  counterpart_key text not null check (length(counterpart_key) >= 2),
  is_active boolean not null default true,
  created_by uuid,
  created_at timestamptz not null default now(),
  updated_by uuid,
  updated_at timestamptz not null default now()
);
create unique index fin_payee_links_once on public.fin_payee_links (organization_id, payee_key, coalesce(cnpj, ''), counterpart_key);

-- Each e-mail receipt used, once.
create table public.fin_payment_proofs (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  api_key_id uuid not null references public.api_keys(id) on delete restrict,
  message_id text not null check (length(message_id) between 1 and 64),
  kind text not null check (kind in ('sent', 'returned')),
  payee_name text not null check (length(payee_name) between 2 and 120),
  payee_key text not null check (length(payee_key) >= 2),
  cnpj text check (cnpj is null or cnpj ~ '^[0-9]{14}$'),
  amount numeric(15,2) not null check (amount > 0),
  paid_on date not null,
  received_at timestamptz not null,
  status text not null check (status in ('settled', 'doubt', 'no_entry', 'approved', 'dismissed', 'returned')),
  reason text check (reason is null or reason ~ '^[a-z_]{3,40}$'),
  entry_id uuid,
  created_at timestamptz not null default now(),
  resolved_by uuid,
  resolved_at timestamptz,
  unique (organization_id, message_id),
  foreign key (organization_id, entry_id) references public.fin_entries (organization_id, id)
);
create index fin_payment_proofs_status on public.fin_payment_proofs (organization_id, status, paid_on);
create index fin_payment_proofs_equal on public.fin_payment_proofs (organization_id, amount, paid_on);
create index fin_payment_proofs_entry on public.fin_payment_proofs (entry_id) where entry_id is not null;
create index fin_payment_proofs_key on public.fin_payment_proofs (api_key_id);

alter table public.fin_proof_settings enable row level security;
alter table public.fin_payee_links enable row level security;
alter table public.fin_payment_proofs enable row level security;
revoke all on table public.fin_proof_settings, public.fin_payee_links, public.fin_payment_proofs from anon, authenticated;
grant select on public.fin_proof_settings, public.fin_payee_links, public.fin_payment_proofs to authenticated;
create policy fin_proof_settings_select on public.fin_proof_settings for select to authenticated
  using (public.has_permission(organization_id, 'financeiro.view'));
create policy fin_payee_links_select on public.fin_payee_links for select to authenticated
  using (public.has_permission(organization_id, 'financeiro.view'));
create policy fin_payment_proofs_select on public.fin_payment_proofs for select to authenticated
  using (public.has_permission(organization_id, 'financeiro.view'));

-- 3. Receiver links and settings --------------------------------------------------------------------------------------

create or replace function public.fin_save_payee_link(p_org uuid, p_id uuid, p_payee_name text, p_cnpj text, p_counterpart text, p_active boolean)
returns uuid
language plpgsql
security definer
set search_path to ''
as $$
declare
  v_name text := private.fin_clean_name(p_payee_name);
  v_supplier text := private.fin_clean_name(p_counterpart);
  v_cnpj text := nullif(regexp_replace(coalesce(p_cnpj, ''), '[./\s-]', '', 'g'), '');
  v_id uuid;
begin
  if auth.uid() is null or not public.has_permission(p_org, 'financeiro.edit') then raise exception 'not_authorized'; end if;
  if length(v_name) not between 2 and 120 or length(private.fin_norm_name(v_name)) < 2
     or length(v_supplier) not between 2 and 120 or length(private.fin_norm_name(v_supplier)) < 2
     or (v_cnpj is not null and v_cnpj !~ '^[0-9]{14}$') then
    raise exception 'fin_payee_invalid';
  end if;
  begin
    if p_id is null then
      insert into public.fin_payee_links (organization_id, payee_name, payee_key, cnpj, counterpart, counterpart_key, is_active, created_by, updated_by)
      values (p_org, v_name, private.fin_norm_name(v_name), v_cnpj, v_supplier, private.fin_norm_name(v_supplier), coalesce(p_active, true), auth.uid(), auth.uid())
      returning id into v_id;
    else
      update public.fin_payee_links
      set payee_name = v_name, payee_key = private.fin_norm_name(v_name), cnpj = v_cnpj, counterpart = v_supplier,
          counterpart_key = private.fin_norm_name(v_supplier), is_active = coalesce(p_active, true), updated_by = auth.uid(), updated_at = now()
      where id = p_id and organization_id = p_org
      returning id into v_id;
      if v_id is null then raise exception 'fin_payee_invalid'; end if;
    end if;
  exception when unique_violation then raise exception 'fin_payee_exists';
  end;
  return v_id;
end
$$;

-- The administrator chooses the bank account, the mode and where the notice goes. Going live starts today: older Pix
-- are not settled.
create or replace function public.fin_save_proof_settings(p_org uuid, p_bank_account uuid, p_mode text, p_telegram_chat_id text)
returns void
language plpgsql
security definer
set search_path to ''
as $$
declare
  v_mode text := coalesce(p_mode, 'rehearsal');
  v_chat text := nullif(btrim(coalesce(p_telegram_chat_id, '')), '');
  v_today date := (now() at time zone 'America/Sao_Paulo')::date;
begin
  if auth.uid() is null or private.caller_role_in(p_org) is distinct from 'admin' or not public.has_permission(p_org, 'financeiro.edit') then
    raise exception 'not_authorized';
  end if;
  if v_mode not in ('rehearsal', 'live') or (v_chat is not null and v_chat !~ '^-?[0-9]{5,20}$') then raise exception 'fin_proof_settings_invalid'; end if;
  if not exists (select 1 from public.fin_bank_accounts b where b.id = p_bank_account and b.organization_id = p_org and b.is_active) then
    raise exception 'fin_bank_account_invalid';
  end if;
  insert into public.fin_proof_settings as s (organization_id, mode, bank_account_id, start_on, telegram_chat_id, updated_by)
  values (p_org, v_mode, p_bank_account, case when v_mode = 'live' then v_today end, v_chat, auth.uid())
  on conflict (organization_id) do update
  set mode = excluded.mode, bank_account_id = excluded.bank_account_id,
      start_on = case when excluded.mode = 'live' then coalesce(s.start_on, excluded.start_on) end,
      telegram_chat_id = excluded.telegram_chat_id, updated_by = excluded.updated_by, updated_at = now();
end
$$;

revoke all on function public.fin_save_payee_link(uuid, uuid, text, text, text, boolean) from public, anon;
grant execute on function public.fin_save_payee_link(uuid, uuid, text, text, text, boolean) to authenticated;
revoke all on function public.fin_save_proof_settings(uuid, uuid, text, text) from public, anon;
grant execute on function public.fin_save_proof_settings(uuid, uuid, text, text) to authenticated;

-- 4. A key that only sends receipts -----------------------------------------------------------------------------------

alter table public.api_keys drop constraint if exists api_keys_scopes_check;
alter table public.api_keys add constraint api_keys_scopes_check
  check (array_length(scopes, 1) >= 1 and scopes <@ array['leads.write', 'contracts.write', 'proofs.write']);

create or replace function public.create_api_key(p_org uuid, p_name text, p_scopes text[])
returns table (id uuid, api_key text, prefix text)
language plpgsql
security definer
set search_path to ''
as $$
declare
  v_key text;
  v_id uuid;
begin
  if auth.uid() is null or private.caller_role_in(p_org) is distinct from 'admin' then raise exception 'not_authorized'; end if;
  if p_name is null or length(btrim(p_name)) not between 2 and 60 then raise exception 'invalid_api_key_name'; end if;
  if p_scopes is null or array_length(p_scopes, 1) is null or not p_scopes <@ array['leads.write', 'contracts.write', 'proofs.write'] then raise exception 'invalid_api_key_scopes'; end if;
  v_key := 'ck_live_' || translate(encode(extensions.gen_random_bytes(32), 'base64'), '+/=', '-_');
  insert into public.api_keys (organization_id, name, prefix, key_hash, scopes, created_by)
  values (p_org, btrim(p_name), left(v_key, 16), encode(extensions.digest(v_key, 'sha256'), 'hex'), p_scopes, auth.uid())
  returning api_keys.id into v_id;
  perform set_config('corban.membership_rpc', 'on', true);
  insert into public.organization_admin_events (organization_id, actor_user_id, event_type, details)
  values (p_org, auth.uid(), 'api_key_created', jsonb_build_object('api_key_id', v_id, 'name', btrim(p_name), 'scopes', p_scopes));
  perform set_config('corban.membership_rpc', 'off', true);
  return query select v_id, v_key, left(v_key, 16);
end
$$;

revoke all on function public.create_api_key(uuid, text, text[]) from public, anon;
grant execute on function public.create_api_key(uuid, text, text[]) to authenticated;

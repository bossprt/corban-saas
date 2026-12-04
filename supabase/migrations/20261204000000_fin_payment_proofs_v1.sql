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
  -- When the last notice did not arrive (null: it arrived, or nothing was sent yet). No content is kept.
  notice_failed_at timestamptz,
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
  -- Settling on its own without telling anyone is not offered: the notice is how a wrong settlement gets noticed.
  if v_mode = 'live' and v_chat is null then raise exception 'fin_proof_chat_required'; end if;
  if not exists (select 1 from public.fin_bank_accounts b where b.id = p_bank_account and b.organization_id = p_org and b.is_active) then
    raise exception 'fin_bank_account_invalid';
  end if;
  insert into public.fin_proof_settings as s (organization_id, mode, bank_account_id, start_on, telegram_chat_id, updated_by)
  values (p_org, v_mode, p_bank_account, case when v_mode = 'live' then v_today end, v_chat, auth.uid())
  on conflict (organization_id) do update
  set mode = excluded.mode, bank_account_id = excluded.bank_account_id,
      start_on = case when excluded.mode = 'live' then coalesce(s.start_on, excluded.start_on) end,
      telegram_chat_id = excluded.telegram_chat_id, notice_failed_at = null, updated_by = excluded.updated_by, updated_at = now();
end
$$;

revoke all on function public.fin_save_payee_link(uuid, uuid, text, text, text, boolean) from public, anon;
grant execute on function public.fin_save_payee_link(uuid, uuid, text, text, text, boolean) to authenticated;
revoke all on function public.fin_save_proof_settings(uuid, uuid, text, text) from public, anon;
grant execute on function public.fin_save_proof_settings(uuid, uuid, text, text) to authenticated;

-- 4. A key that only sends receipts -----------------------------------------------------------------------------------

alter table public.api_keys drop constraint if exists api_keys_scopes_check;
alter table public.api_keys add constraint api_keys_scopes_check
  check (array_length(scopes, 1) >= 1 and scopes <@ array['leads.write', 'contracts.write', 'proofs.write']
         and (not 'proofs.write' = any (scopes) or array_length(scopes, 1) = 1));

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
  if p_scopes is null or array_length(p_scopes, 1) is null or not p_scopes <@ array['leads.write', 'contracts.write', 'proofs.write']
     or ('proofs.write' = any (p_scopes) and array_length(p_scopes, 1) > 1) then raise exception 'invalid_api_key_scopes'; end if;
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

-- 5. The rule ----------------------------------------------------------------------------------------------------------

-- What to do with one receipt of a Pix sent. Reads only. p_batch holds the other receipts of the same call:
-- [{message_id, kind, payee_key, cnpj, amount, paid_on}]. The first test that matches decides.
create or replace function private.fin_proof_decide(p_org uuid, p_message_id text, p_payee_key text, p_cnpj text,
                                                    p_amount numeric, p_paid_on date, p_batch jsonb)
returns table (outcome text, reason text, entry_id uuid)
language plpgsql
stable
security definer
set search_path to ''
as $$
declare
  v_suppliers text[];
  v_open int;
  v_same_value int;
  v_exact uuid[];
  v_equal text[];
begin
  -- The receiver: same CNPJ, or same name when one of the two sides has no CNPJ.
  select array_agg(distinct l.counterpart_key) into v_suppliers
  from public.fin_payee_links l
  where l.organization_id = p_org and l.is_active
    and (l.cnpj = p_cnpj or (l.payee_key = p_payee_key and (l.cnpj is null or p_cnpj is null)));
  if v_suppliers is null
     or exists (select 1 from public.fin_proof_settings s where s.organization_id = p_org and s.mode = 'live' and p_paid_on < s.start_on) then
    return query select 'ignored'::text, null::text, null::uuid; return;
  end if;
  if p_paid_on > (now() at time zone 'America/Sao_Paulo')::date then
    return query select 'doubt'::text, 'future_date'::text, null::uuid; return;
  end if;
  if array_length(v_suppliers, 1) > 1 then
    return query select 'doubt'::text, 'ambiguous_payee'::text, null::uuid; return;
  end if;

  -- Another receipt of the same receiver and value: sent twice the same day, or the money came back (that day or up
  -- to 7 days later).
  select array_agg(distinct o.kind) into v_equal
  from (
    select f.kind, f.paid_on from public.fin_payment_proofs f
    where f.organization_id = p_org and f.message_id <> p_message_id and f.amount = p_amount
      and (f.payee_key = p_payee_key or f.cnpj = p_cnpj)
    union all
    select b->>'kind', (b->>'paid_on')::date from jsonb_array_elements(coalesce(p_batch, '[]'::jsonb)) b
    where b->>'message_id' <> p_message_id and (b->>'amount')::numeric = p_amount
      and (b->>'payee_key' = p_payee_key or b->>'cnpj' = p_cnpj)
  ) o
  where (o.kind = 'sent' and o.paid_on = p_paid_on) or (o.kind = 'returned' and o.paid_on between p_paid_on and p_paid_on + 7);
  if 'sent' = any (v_equal) then return query select 'doubt'::text, 'duplicate_pix'::text, null::uuid; return; end if;
  if 'returned' = any (v_equal) then return query select 'doubt'::text, 'returned'::text, null::uuid; return; end if;

  -- Someone already settled this one by hand (or from the bank statement), with whatever date they typed from 10 days
  -- before the Pix on: never take the next bill instead. Bills a receipt itself settled do not count, unless the
  -- settlement was undone afterwards.
  if exists (
    select 1 from public.fin_entries e
    where e.organization_id = p_org and e.direction = 'out' and e.source = 'manual' and e.status = 'settled'
      and e.settled_on >= p_paid_on - 10 and e.amount + e.interest - e.discount = p_amount
      and private.fin_norm_name(e.counterpart) = v_suppliers[1]
      and not exists (
        select 1 from public.fin_payment_proofs f
        where f.organization_id = p_org and f.entry_id = e.id
          and not exists (select 1 from public.fin_entry_events v
                          where v.entry_id = e.id and v.kind = 'settlement_undone' and v.created_at >= coalesce(f.resolved_at, f.created_at)))
  ) then
    return query select 'doubt'::text, 'already_settled'::text, null::uuid; return;
  end if;

  -- Open payables of the supplier typed by a person, outside the seller payout account.
  select count(*), count(*) filter (where e.amount = p_amount),
         array_agg(e.id) filter (where e.amount = p_amount and e.due_on <= p_paid_on + 10)
  into v_open, v_same_value, v_exact
  from public.fin_entries e
  join public.fin_chart_accounts a on a.organization_id = e.organization_id and a.id = e.account_id
  where e.organization_id = p_org and e.direction = 'out' and e.source = 'manual' and e.status = 'open'
    and a.system_key is distinct from 'payout' and private.fin_norm_name(e.counterpart) = v_suppliers[1];

  if v_open = 0 then
    return query select 'no_entry'::text, null::text, null::uuid;
  elsif array_length(v_exact, 1) = 1 then
    return query select 'settle'::text, null::text, v_exact[1];
  elsif array_length(v_exact, 1) > 1 then
    return query select 'doubt'::text, 'multiple'::text, null::uuid;
  elsif v_same_value > 0 then
    return query select 'doubt'::text, 'due_later'::text, null::uuid;
  else
    return query select 'doubt'::text, 'amount_mismatch'::text, null::uuid;
  end if;
end
$$;

-- Settles the bill of a stored receipt on the Pix date, without a person (the history says so). Value never changes.
create or replace function private.fin_settle_by_proof(p_entry uuid, p_bank uuid, p_proof uuid)
returns void
language plpgsql
security definer
set search_path to ''
set "TimeZone" to 'America/Sao_Paulo'
as $$
declare e public.fin_entries%rowtype; f public.fin_payment_proofs%rowtype;
begin
  select * into e from public.fin_entries where id = p_entry for update;
  select * into f from public.fin_payment_proofs where id = p_proof;
  if e.id is null or f.id is null or e.organization_id <> f.organization_id or e.status <> 'open' or e.direction <> 'out'
     or e.source <> 'manual' or e.amount <> f.amount or f.paid_on > current_date then
    raise exception 'fin_entry_invalid';
  end if;
  perform private.fin_check_refs(e.organization_id, e.account_id, e.branch_id, p_bank);
  update public.fin_entries
  set status = 'settled', settled_on = f.paid_on, bank_account_id = p_bank, interest = 0, discount = 0, updated_at = now()
  where id = e.id;
  perform private.fin_event(e.organization_id, e.id, 'settled', jsonb_build_object('on', f.paid_on, 'bank', p_bank,
    'paid', e.amount, 'interest', 0, 'discount', 0, 'auto', true, 'proof', f.id, 'payee', f.payee_name, 'email_at', f.received_at), null);
end
$$;

-- 6. The two entrances of the key (server only) -------------------------------------------------------------------------

-- Same key rules as the other entrances of the public API: hash, revocation, rate limit, scope, modules; and the
-- company must have configured the feature, with an active bank account.
create or replace function private.fin_proof_key(p_key text, p_endpoint text)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $$
declare
  k public.api_keys%rowtype;
  v_error text;
begin
  select * into k from public.api_keys where key_hash = encode(extensions.digest(coalesce(p_key, ''), 'sha256'), 'hex');
  if not found or k.revoked_at is not null then return jsonb_build_object('error', 'invalid_api_key'); end if;
  if (select count(*) from public.api_request_log l where l.api_key_id = k.id and l.occurred_at > now() - interval '1 minute') >= k.rate_limit_per_minute then
    v_error := 'rate_limited';
  elsif not ('proofs.write' = any (k.scopes)) then
    v_error := 'insufficient_scope';
  elsif not exists (select 1 from public.organization_modules m where m.organization_id = k.organization_id and m.module_key = 'api' and m.enabled)
     or not exists (select 1 from public.organization_modules m where m.organization_id = k.organization_id and m.module_key = 'financeiro' and m.enabled)
     or not exists (select 1 from public.organizations o where o.id = k.organization_id and coalesce(o.is_active, true)) then
    v_error := 'module_disabled';
  elsif not exists (select 1 from public.fin_proof_settings s join public.fin_bank_accounts b on b.organization_id = s.organization_id and b.id = s.bank_account_id
                    where s.organization_id = k.organization_id and b.is_active) then
    v_error := 'not_configured';
  end if;
  insert into public.api_request_log (api_key_id, organization_id, endpoint, outcome)
  values (k.id, k.organization_id, p_endpoint, case v_error when 'rate_limited' then 'rate_limited' when 'insufficient_scope' then 'forbidden'
          else coalesce(v_error, 'processed') end);
  if v_error is distinct from 'rate_limited' then update public.api_keys set last_used_at = now() where id = k.id; end if;
  if v_error is not null then return jsonb_build_object('error', v_error); end if;
  return jsonb_build_object('org', k.organization_id, 'key', k.id);
end
$$;

-- Fingerprints of the registered receivers, so the program only sends their receipts: no names, values or accounts.
create or replace function public.api_payee_fingerprints(p_key text)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $$
declare k jsonb; v_org uuid;
begin
  k := private.fin_proof_key(p_key, 'proofs.receivers');
  if k ? 'error' then return k; end if;
  v_org := (k->>'org')::uuid;
  return jsonb_build_object(
    'mode', (select s.mode from public.fin_proof_settings s where s.organization_id = v_org),
    'fingerprints', coalesce((
      select jsonb_agg(h order by h) from (
        select distinct encode(extensions.digest(x.v, 'sha256'), 'hex') as h
        from public.fin_payee_links l
        cross join lateral (values ('name:' || l.payee_key), ('cnpj:' || l.cnpj)) x(v)
        where l.organization_id = v_org and l.is_active and x.v is not null
      ) d), '[]'::jsonb));
end
$$;

-- Receipts of Pix: {"proofs":[{message_id, kind: sent|returned, payee_name, cnpj?, amount: "123.45",
-- paid_on: "YYYY-MM-DD", received_at: ISO, seen?}]}, 1 to 50. The answer says only received, duplicate, ignored or
-- invalid per e-mail; what happened to the money goes in "notice", which the server sends to the owner and drops.
create or replace function public.api_ingest_payment_proofs(p_key text, p_payload jsonb)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $$
declare
  k jsonb;
  v_org uuid;
  v_key_id uuid;
  s public.fin_proof_settings%rowtype;
  v_raw jsonb;
  v_item jsonb;
  v_items jsonb[] := '{}';
  v_batch jsonb := '[]'::jsonb;
  v_status text[] := '{}';
  v_notice jsonb := '[]'::jsonb;
  v_name text;
  v_cnpj text;
  v_amount text;
  v_paid date;
  v_received timestamptz;
  v_valid boolean;
  i int;
  d record;
  f record;
  v_proof uuid;
  v_outcome text;
  v_reason text;
begin
  k := private.fin_proof_key(p_key, 'proofs.ingest');
  if k ? 'error' then return k; end if;
  v_org := (k->>'org')::uuid;
  v_key_id := (k->>'key')::uuid;

  if p_payload is null or jsonb_typeof(p_payload) <> 'object' or jsonb_typeof(p_payload->'proofs') is distinct from 'array' then
    return jsonb_build_object('error', 'invalid_payload');
  end if;
  if jsonb_array_length(p_payload->'proofs') not between 1 and 50 then return jsonb_build_object('error', 'invalid_payload'); end if;

  -- One call at a time per company.
  perform pg_advisory_xact_lock(hashtextextended('fin_proofs:' || v_org::text, 0));
  select * into s from public.fin_proof_settings where organization_id = v_org;

  -- Read every item first: the rule compares the receipts of the same call among themselves.
  for v_raw in select x.value from jsonb_array_elements(p_payload->'proofs') with ordinality x order by x.ordinality loop
    v_valid := false;
    begin
      if jsonb_typeof(v_raw) = 'object'
         and jsonb_typeof(v_raw->'message_id') = 'string' and length(v_raw->>'message_id') between 1 and 64
         and v_raw->>'kind' in ('sent', 'returned')
         and jsonb_typeof(v_raw->'payee_name') = 'string'
         and jsonb_typeof(v_raw->'amount') = 'string' and v_raw->>'amount' ~ '^[0-9]{1,9}(\.[0-9]{1,2})?$'
         and v_raw->>'paid_on' ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
         and jsonb_typeof(v_raw->'received_at') = 'string' then
        v_name := private.fin_clean_name(v_raw->>'payee_name');
        v_cnpj := nullif(regexp_replace(coalesce(v_raw->>'cnpj', ''), '[./\s-]', '', 'g'), '');
        v_amount := v_raw->>'amount';
        v_paid := (v_raw->>'paid_on')::date;
        v_received := (v_raw->>'received_at')::timestamptz;
        v_valid := length(v_name) between 2 and 120 and length(private.fin_norm_name(v_name)) >= 2
          and (v_cnpj is null or v_cnpj ~ '^[0-9]{14}$') and v_amount::numeric > 0;
      end if;
    exception when others then v_valid := false;
    end;
    if v_valid then
      v_item := jsonb_build_object('valid', true, 'message_id', v_raw->>'message_id', 'kind', v_raw->>'kind', 'payee_name', v_name,
        'payee_key', private.fin_norm_name(v_name), 'cnpj', v_cnpj, 'amount', v_amount::numeric(15,2)::text, 'paid_on', v_paid,
        'received_at', v_received, 'seen', coalesce(v_raw->'seen' = 'true'::jsonb, false));
      v_batch := v_batch || v_item;
    else
      v_item := jsonb_build_object('valid', false, 'message_id', left(v_raw->>'message_id', 64));
    end if;
    v_items := v_items || v_item;
    v_status := v_status || 'invalid'::text;
  end loop;

  -- Rehearsal runs the very same steps and then undoes them: it can never promise something live would not do.
  begin
    for i, v_item in
      select x.ord, x.item from unnest(v_items) with ordinality x(item, ord)
      where (x.item->>'valid')::boolean
      order by x.item->>'paid_on', x.item->>'received_at', x.ord
    loop
      if exists (select 1 from public.fin_payment_proofs p where p.organization_id = v_org and p.message_id = v_item->>'message_id') then
        v_status[i] := 'duplicate';
        continue;
      end if;
      select * into d from private.fin_proof_decide(v_org, v_item->>'message_id', v_item->>'payee_key', v_item->>'cnpj',
        (v_item->>'amount')::numeric, (v_item->>'paid_on')::date, v_batch);
      if d.outcome = 'ignored' then
        v_status[i] := 'ignored';
        continue;
      end if;
      v_status[i] := 'received';

      v_outcome := case when v_item->>'kind' = 'returned' then 'returned' else d.outcome end;
      v_reason := case when v_item->>'kind' = 'returned' then null else d.reason end;
      insert into public.fin_payment_proofs (organization_id, api_key_id, message_id, kind, payee_name, payee_key, cnpj, amount,
                                             paid_on, received_at, status, reason, entry_id)
      values (v_org, v_key_id, v_item->>'message_id', v_item->>'kind', v_item->>'payee_name', v_item->>'payee_key', v_item->>'cnpj',
              (v_item->>'amount')::numeric, (v_item->>'paid_on')::date, (v_item->>'received_at')::timestamptz,
              case v_outcome when 'settle' then 'settled' else v_outcome end, v_reason, case when v_outcome = 'settle' then d.entry_id end)
      returning id into v_proof;

      if v_outcome = 'returned' then
        -- The money came back: whatever was done or waiting for that Pix is flagged. A settled bill is left as it is.
        for f in
          update public.fin_payment_proofs p
          set status = 'doubt', reason = case when p.status in ('settled', 'approved') then 'returned_after_settle' else 'returned' end,
              resolved_by = null, resolved_at = null
          where p.organization_id = v_org and p.kind = 'sent' and p.amount = (v_item->>'amount')::numeric
            and p.paid_on between (v_item->>'paid_on')::date - 7 and (v_item->>'paid_on')::date
            and (p.payee_key = v_item->>'payee_key' or p.cnpj = v_item->>'cnpj')
            and p.status in ('settled', 'approved', 'doubt', 'no_entry')
            and coalesce(p.reason, '') not in ('returned', 'returned_after_settle')
          returning p.reason, p.payee_name, p.amount, p.paid_on
        loop
          v_notice := v_notice || jsonb_build_object('outcome', 'doubt', 'reason', f.reason, 'payee', f.payee_name,
                                                     'amount', f.amount::text, 'paid_on', f.paid_on);
        end loop;
        continue;
      end if;

      if v_outcome = 'settle' then
        begin
          perform private.fin_settle_by_proof(d.entry_id, s.bank_account_id, v_proof);
        exception when others then
          v_outcome := 'doubt'; v_reason := 'settle_failed';
          update public.fin_payment_proofs set status = 'doubt', reason = v_reason, entry_id = null where id = v_proof;
        end;
      end if;
      if s.mode = 'live' or not (v_item->>'seen')::boolean then
        v_notice := v_notice || jsonb_build_object('outcome', v_outcome, 'reason', v_reason, 'payee', v_item->>'payee_name',
                                                   'amount', v_item->>'amount', 'paid_on', v_item->>'paid_on');
      end if;
    end loop;
    if s.mode = 'rehearsal' then raise exception using errcode = 'RH001'; end if;
  exception when sqlstate 'RH001' then null;  -- the variables keep the answer; the writes are undone
  end;

  return jsonb_build_object(
    'mode', s.mode,
    'results', (select jsonb_agg(jsonb_build_object('message_id', x.item->>'message_id', 'status', v_status[x.ord]) order by x.ord)
                from unnest(v_items) with ordinality x(item, ord)),
    'notice', jsonb_build_object('chat_id', s.telegram_chat_id, 'items', v_notice));
end
$$;

-- The server says whether the notice arrived, so a notice that stopped working shows on screen instead of passing for
-- silence. It records only that moment, for the company of a living receipts key.
create or replace function public.api_note_proof_notice(p_key text, p_ok boolean)
returns void
language sql
security definer
set search_path to ''
as $$
  update public.fin_proof_settings s
  set notice_failed_at = case when p_ok then null else now() end
  from public.api_keys k
  where k.key_hash = encode(extensions.digest(coalesce(p_key, ''), 'sha256'), 'hex') and k.revoked_at is null
    and 'proofs.write' = any (k.scopes) and s.organization_id = k.organization_id
$$;
revoke all on function public.api_note_proof_notice(text, boolean) from public, anon, authenticated;
grant execute on function public.api_note_proof_notice(text, boolean) to service_role;

revoke all on function private.fin_proof_decide(uuid, text, text, text, numeric, date, jsonb) from public;
revoke all on function private.fin_settle_by_proof(uuid, uuid, uuid) from public;
revoke all on function private.fin_proof_key(text, text) from public;
revoke all on function public.api_payee_fingerprints(text) from public, anon, authenticated;
grant execute on function public.api_payee_fingerprints(text) to service_role;
revoke all on function public.api_ingest_payment_proofs(text, jsonb) from public, anon, authenticated;
grant execute on function public.api_ingest_payment_proofs(text, jsonb) to service_role;

-- 7. What was left in doubt: only a signed-in person decides --------------------------------------------------------------

-- Settles the chosen bill with the same screen function a person already uses (permission, open bill, active account).
-- Money that came back cannot be settled from here.
create or replace function public.fin_approve_proof(p_proof uuid, p_entry uuid)
returns void
language plpgsql
security definer
set search_path to ''
as $$
declare f public.fin_payment_proofs%rowtype;
begin
  select * into f from public.fin_payment_proofs where id = p_proof for update;
  if f.id is null or auth.uid() is null or not public.has_permission(f.organization_id, 'financeiro.edit') then raise exception 'not_authorized'; end if;
  if f.kind <> 'sent' or f.status not in ('doubt', 'no_entry') or coalesce(f.reason, '') in ('returned', 'returned_after_settle') then
    raise exception 'fin_proof_not_pending';
  end if;
  if not exists (
    select 1 from public.fin_entries e
    join public.fin_chart_accounts a on a.organization_id = e.organization_id and a.id = e.account_id
    where e.id = p_entry and e.organization_id = f.organization_id and e.direction = 'out' and e.source = 'manual'
      and e.amount = f.amount and a.system_key is distinct from 'payout'
  ) then
    raise exception 'fin_entry_invalid';
  end if;
  perform public.fin_settle_entry(p_entry, f.paid_on,
    (select s.bank_account_id from public.fin_proof_settings s where s.organization_id = f.organization_id));
  update public.fin_payment_proofs set status = 'approved', entry_id = p_entry, resolved_by = auth.uid(), resolved_at = now() where id = f.id;
end
$$;

create or replace function public.fin_dismiss_proof(p_proof uuid)
returns void
language plpgsql
security definer
set search_path to ''
as $$
declare f public.fin_payment_proofs%rowtype;
begin
  select * into f from public.fin_payment_proofs where id = p_proof for update;
  if f.id is null or auth.uid() is null or not public.has_permission(f.organization_id, 'financeiro.edit') then raise exception 'not_authorized'; end if;
  if f.status not in ('doubt', 'no_entry') then raise exception 'fin_proof_not_pending'; end if;
  update public.fin_payment_proofs set status = 'dismissed', resolved_by = auth.uid(), resolved_at = now() where id = f.id;
end
$$;

revoke all on function public.fin_approve_proof(uuid, uuid) from public, anon;
grant execute on function public.fin_approve_proof(uuid, uuid) to authenticated;
revoke all on function public.fin_dismiss_proof(uuid) from public, anon;
grant execute on function public.fin_dismiss_proof(uuid) to authenticated;

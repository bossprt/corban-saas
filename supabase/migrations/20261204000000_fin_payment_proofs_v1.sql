-- Automatic settlement of payables from the receipt of a Pix sent (design v2, approved 03/12/2026).
--
-- A program in the owner's Google account reads the bank e-mail and sends receipts of registered receivers with a key
-- that can do nothing else. With questions turned on, it also sends receipts of receivers not yet known, and what the
-- rule cannot decide is asked to the owner's private Telegram chat. All decisions are here: it settles only when exactly one open manual payable of that supplier
-- has that value (overdue, or due within 10 days of the Pix); anything unsure waits for a signed-in person.
-- It starts in rehearsal (says what it would do, moves no money). On its own it never creates, changes the value of,
-- cancels or deletes an entry; an entry is created only from the owner's answer. CPF, Pix key, agency and account of the
-- receiver are never stored.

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
  -- Day the questions on Telegram were turned on (null: off). Older Pix are never asked about.
  ask_from date,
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
  -- Empty only for a Pix the owner said is personal: nothing about it is kept.
  payee_name text check (length(payee_name) between 2 and 120),
  payee_key text check (length(payee_key) >= 2),
  cnpj text check (cnpj is null or cnpj ~ '^[0-9]{14}$'),
  amount numeric(15,2) check (amount > 0),
  paid_on date not null,
  received_at timestamptz not null,
  status text not null check (status in ('settled', 'doubt', 'no_entry', 'approved', 'dismissed', 'returned', 'asking', 'personal', 'rehearsed')),
  reason text check (reason is null or reason ~ '^[a-z_]{3,40}$'),
  entry_id uuid,
  created_at timestamptz not null default now(),
  resolved_by uuid,
  resolved_at timestamptz,
  -- The question waiting on Telegram: what is being asked, the choices offered (ids), the message that carries it.
  ask_step text check (ask_step in ('company', 'dup', 'bill', 'account', 'text')),
  options uuid[],
  ask_message_id bigint,
  asked_at timestamptz,
  check (case when status = 'personal' then payee_name is null and payee_key is null and cnpj is null and amount is null
              else payee_name is not null and payee_key is not null and amount is not null end),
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
  -- Back to rehearsal: what came in for real and still waits is left for the screen. Answered in rehearsal it would
  -- leave "A conferir" with nothing done.
  update public.fin_payment_proofs p
  set status = case when p.status <> 'asking' then p.status when p.reason = 'no_entry' then 'no_entry' else 'doubt' end,
      ask_step = null, ask_message_id = null, options = null
  where p.organization_id = p_org and p.ask_step is not null and v_mode = 'rehearsal'
    and exists (select 1 from public.fin_proof_settings s where s.organization_id = p_org and s.mode = 'live');
  -- Another chat: what is still waiting is asked again there.
  update public.fin_payment_proofs p set ask_message_id = null, asked_at = null
  where p.organization_id = p_org and p.ask_step is not null
    and exists (select 1 from public.fin_proof_settings s where s.organization_id = p_org and s.telegram_chat_id is distinct from v_chat);
  insert into public.fin_proof_settings as s (organization_id, mode, bank_account_id, start_on, telegram_chat_id, updated_by)
  values (p_org, v_mode, p_bank_account, case when v_mode = 'live' then v_today end, v_chat, auth.uid())
  on conflict (organization_id) do update
  set mode = excluded.mode, bank_account_id = excluded.bank_account_id,
      start_on = case when excluded.mode = 'live' then coalesce(s.start_on, excluded.start_on) end,
      telegram_chat_id = excluded.telegram_chat_id, notice_failed_at = null, updated_by = excluded.updated_by, updated_at = now(),
      -- Only a private chat (a positive number) can answer: a group turns the questions off.
      ask_from = case when excluded.telegram_chat_id ~ '^[0-9]+$' then s.ask_from end;
end
$$;

create or replace function public.fin_set_proof_asking(p_org uuid, p_on boolean)
returns void
language plpgsql
security definer
set search_path to ''
as $$
declare s public.fin_proof_settings%rowtype;
begin
  if auth.uid() is null or private.caller_role_in(p_org) is distinct from 'admin' or not public.has_permission(p_org, 'financeiro.edit') then
    raise exception 'not_authorized';
  end if;
  select * into s from public.fin_proof_settings where organization_id = p_org for update;
  if s.organization_id is null then raise exception 'fin_proof_settings_invalid'; end if;
  if p_on and coalesce(s.telegram_chat_id, '') !~ '^[0-9]{5,20}$' then raise exception 'fin_proof_private_chat_required'; end if;
  update public.fin_proof_settings
  set ask_from = case when p_on then coalesce(ask_from, (now() at time zone 'America/Sao_Paulo')::date) end,
      updated_by = auth.uid(), updated_at = now()
  where organization_id = p_org;
end
$$;

revoke all on function public.fin_set_proof_asking(uuid, boolean) from public, anon;
grant execute on function public.fin_set_proof_asking(uuid, boolean) to authenticated;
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

-- Settles the bill of a stored receipt on the Pix date, without a signed-in person (the history says so). Value never changes.
create or replace function private.fin_settle_by_proof(p_entry uuid, p_bank uuid, p_proof uuid, p_via text default null)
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
    'paid', e.amount, 'interest', 0, 'discount', 0, 'auto', true, 'proof', f.id, 'payee', f.payee_name, 'email_at', f.received_at)
    || case when p_via is null then '{}'::jsonb else jsonb_build_object('via', p_via) end, null);
end
$$;

-- Helpers of the questions ---------------------------------------------------------------------------------------------

create or replace function private.fin_proof_known(p_org uuid, p_payee_key text, p_cnpj text)
returns boolean language sql stable security definer set search_path to '' as $$
  select exists (select 1 from public.fin_payee_links l where l.organization_id = p_org and l.is_active
                 and (l.cnpj = p_cnpj or (l.payee_key = p_payee_key and (l.cnpj is null or p_cnpj is null))))
$$;

-- Open bills of exactly that value: of the registered supplier, or of anyone when the receiver is not known yet.
create or replace function private.fin_proof_bills(p_proof uuid)
returns uuid[] language sql stable security definer set search_path to '' as $$
  select coalesce(array_agg(x.id order by x.due_on, x.id), '{}') from (
    select e.id, e.due_on from public.fin_payment_proofs f
    join public.fin_entries e on e.organization_id = f.organization_id and e.amount = f.amount
    join public.fin_chart_accounts a on a.organization_id = e.organization_id and a.id = e.account_id
    where f.id = p_proof and e.direction = 'out' and e.source = 'manual' and e.status = 'open' and a.system_key is distinct from 'payout'
      and (not private.fin_proof_known(f.organization_id, f.payee_key, f.cnpj)
           or exists (select 1 from public.fin_payee_links l where l.organization_id = f.organization_id and l.is_active
                      and (l.cnpj = f.cnpj or (l.payee_key = f.payee_key and (l.cnpj is null or f.cnpj is null)))
                      and l.counterpart_key = private.fin_norm_name(e.counterpart)))
    order by e.due_on, e.id limit 6
  ) x
$$;

create or replace function private.fin_proof_bill_list(p_ids uuid[])
returns jsonb language sql stable security definer set search_path to '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('description', e.description, 'amount', e.amount::text, 'due_on', e.due_on) order by o.ord), '[]'::jsonb)
  from unnest(p_ids) with ordinality o(id, ord) join public.fin_entries e on e.id = o.id
$$;

-- The four expense accounts this company uses the most.
create or replace function private.fin_proof_accounts(p_org uuid)
returns uuid[] language sql stable security definer set search_path to '' as $$
  select coalesce(array_agg(x.id order by x.used desc, x.code), '{}') from (
    select a.id, a.code, (select count(*) from public.fin_entries e where e.organization_id = p_org and e.account_id = a.id
                          and e.direction = 'out' and e.source = 'manual' and e.created_at > now() - interval '365 days') as used
    from public.fin_chart_accounts a
    where a.organization_id = p_org and a.is_active and not a.is_group and a.system_key is distinct from 'payout'
      and a.kind in ('expense', 'cost', 'financial_expense')
    order by used desc, a.code limit 4
  ) x
$$;

-- Remembers who this receiver is, from the owner's answer.
create or replace function private.fin_proof_register(p_proof uuid, p_counterpart text)
returns void language plpgsql security definer set search_path to '' as $$
declare f public.fin_payment_proofs%rowtype; v_supplier text;
begin
  select * into f from public.fin_payment_proofs where id = p_proof;
  v_supplier := private.fin_clean_name(p_counterpart);
  if length(private.fin_norm_name(v_supplier)) < 2 or length(v_supplier) > 120 then v_supplier := f.payee_name; end if;
  insert into public.fin_payee_links (organization_id, payee_name, payee_key, cnpj, counterpart, counterpart_key)
  values (f.organization_id, f.payee_name, f.payee_key, f.cnpj, v_supplier, private.fin_norm_name(v_supplier))
  on conflict (organization_id, payee_key, (coalesce(cnpj, '')), counterpart_key) do update set is_active = true, updated_at = now();
end
$$;

revoke all on function private.fin_proof_known(uuid, text, text) from public;
revoke all on function private.fin_proof_bills(uuid) from public;
revoke all on function private.fin_proof_bill_list(uuid[]) from public;
revoke all on function private.fin_proof_accounts(uuid) from public;
revoke all on function private.fin_proof_register(uuid, text) from public;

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
    'ask_from', (select s.ask_from from public.fin_proof_settings s where s.organization_id = v_org),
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
  v_today date := (now() at time zone 'America/Sao_Paulo')::date;
  v_askable boolean;
  v_ask jsonb := '[]'::jsonb;
  v_bills uuid[];
  v_questions jsonb := '[]'::jsonb;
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
      -- Questions are only about Pix sent from the day they were turned on.
      v_askable := s.ask_from is not null and v_item->>'kind' = 'sent'
        and (v_item->>'paid_on')::date between s.ask_from and v_today
        and (s.mode <> 'live' or (v_item->>'paid_on')::date >= s.start_on);
      if d.outcome = 'ignored' then
        if v_askable and not private.fin_proof_known(v_org, v_item->>'payee_key', v_item->>'cnpj') then
          v_status[i] := 'received';
          v_ask := v_ask || (v_item || jsonb_build_object('reason', 'unknown_payee'));
        else
          v_status[i] := 'ignored';
        end if;
        continue;
      end if;
      v_status[i] := 'received';
      if v_askable and (d.outcome = 'no_entry' or d.reason = 'amount_mismatch') then
        v_ask := v_ask || (v_item || jsonb_build_object('reason', coalesce(d.reason, 'no_entry')));
        continue;
      end if;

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
              resolved_by = null, resolved_at = null, ask_step = null
          where p.organization_id = v_org and p.kind = 'sent' and p.amount = (v_item->>'amount')::numeric
            and p.paid_on between (v_item->>'paid_on')::date - 7 and (v_item->>'paid_on')::date
            and (p.payee_key = v_item->>'payee_key' or p.cnpj = v_item->>'cnpj')
            and p.status in ('settled', 'approved', 'doubt', 'no_entry', 'asking')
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
      -- Which bill: asked with buttons instead of announced (only where the receipt is kept).
      if v_askable and s.mode = 'live' and v_outcome = 'doubt' and v_reason in ('multiple', 'due_later') then
        update public.fin_payment_proofs set ask_step = 'bill' where id = v_proof;
        continue;
      end if;
      if s.mode = 'live' or not (v_item->>'seen')::boolean then
        v_notice := v_notice || jsonb_build_object('outcome', v_outcome, 'reason', v_reason, 'payee', v_item->>'payee_name',
                                                   'amount', v_item->>'amount', 'paid_on', v_item->>'paid_on');
      end if;
    end loop;
    if s.mode = 'rehearsal' then raise exception using errcode = 'RH001'; end if;
  exception when sqlstate 'RH001' then null;  -- the variables keep the answer; the writes are undone
  end;

  -- What is asked stays recorded even in rehearsal: the answer needs it. It moves no money.
  insert into public.fin_payment_proofs (organization_id, api_key_id, message_id, kind, payee_name, payee_key, cnpj, amount,
                                         paid_on, received_at, status, reason, ask_step)
  select v_org, v_key_id, a->>'message_id', 'sent', a->>'payee_name', a->>'payee_key', a->>'cnpj', (a->>'amount')::numeric,
         (a->>'paid_on')::date, (a->>'received_at')::timestamptz, 'asking', a->>'reason', 'company'
  from jsonb_array_elements(v_ask) a
  on conflict (organization_id, message_id) do nothing;

  -- Every question not delivered yet, from its beginning (a follow-up that did not arrive starts over).
  if s.ask_from is not null then
    for f in
      select p.id, p.status, p.payee_name, p.amount, p.paid_on from public.fin_payment_proofs p
      where p.organization_id = v_org and p.ask_step is not null and p.ask_message_id is null
        and (p.asked_at is null or p.asked_at < now() - interval '2 minutes')
      order by p.paid_on, p.received_at limit 20
    loop
      v_bills := case when f.status = 'doubt' then private.fin_proof_bills(f.id) end;
      update public.fin_payment_proofs
      set ask_step = case when f.status = 'doubt' then 'bill' else 'company' end, options = v_bills
      where id = f.id;
      v_questions := v_questions || jsonb_build_object('proof_id', f.id, 'step', case when f.status = 'doubt' then 'bill' else 'company' end,
        'payee', f.payee_name, 'amount', f.amount::text, 'paid_on', f.paid_on,
        'bills', case when v_bills is not null then private.fin_proof_bill_list(v_bills) end);
    end loop;
  end if;

  return jsonb_build_object(
    'mode', s.mode,
    'results', (select jsonb_agg(jsonb_build_object('message_id', x.item->>'message_id', 'status', v_status[x.ord]) order by x.ord)
                from unnest(v_items) with ordinality x(item, ord)),
    'notice', jsonb_build_object('chat_id', s.telegram_chat_id, 'items', v_notice),
    'questions', v_questions);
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
revoke all on function private.fin_settle_by_proof(uuid, uuid, uuid, text) from public;
revoke all on function private.fin_proof_key(text, text) from public;
revoke all on function public.api_payee_fingerprints(text) from public, anon, authenticated;
grant execute on function public.api_payee_fingerprints(text) to service_role;
revoke all on function public.api_ingest_payment_proofs(text, jsonb) from public, anon, authenticated;
grant execute on function public.api_ingest_payment_proofs(text, jsonb) to service_role;

-- Answers from Telegram (server only) ----------------------------------------------------------------------------------

create or replace function public.api_note_proof_question(p_chat text, p_proof uuid, p_message_id bigint)
returns void language sql security definer set search_path to '' as $$
  update public.fin_payment_proofs f set ask_message_id = p_message_id
  from public.fin_proof_settings s
  where f.id = p_proof and s.organization_id = f.organization_id and s.telegram_chat_id = p_chat and f.ask_step is not null
$$;

-- One tap or one line of text. The server has already checked that it came from Telegram and from the person of that
-- private chat; here the chat must be the company's. p_proof is null for typed words (found by the message replied to,
-- or the last one waiting). Anything that does not fit answers 'gone', without saying why.
create or replace function public.api_answer_proof(p_chat text, p_proof uuid, p_action text, p_index integer, p_text text, p_reply_to bigint)
returns jsonb
language plpgsql
security definer
set search_path to ''
set "TimeZone" to 'America/Sao_Paulo'
as $$
declare
  f public.fin_payment_proofs%rowtype;
  s public.fin_proof_settings%rowtype;
  e public.fin_entries%rowtype;
  v_id uuid := p_proof;
  v_org uuid;
  v_known boolean;
  v_live boolean;
  v_before boolean;
  v_next text;
  v_ids uuid[];
  v_account uuid;
  v_account_name text;
  v_words text;
  v_description text;
  v_supplier text;
  v_entry uuid;
  v_registered text;
begin
  if coalesce(p_chat, '') !~ '^[0-9]{5,20}$' then return jsonb_build_object('result', 'gone'); end if;
  if v_id is null and p_action = 'text' then
    -- One chat may serve more than one company: words that reply to nothing are not guessed into one of them.
    if p_reply_to is null and (select count(distinct p.organization_id) from public.fin_payment_proofs p
        join public.fin_proof_settings c on c.organization_id = p.organization_id
        where c.telegram_chat_id = p_chat and c.ask_from is not null and p.ask_step = 'text') > 1 then
      return jsonb_build_object('result', 'which');
    end if;
    select p.id into v_id from public.fin_payment_proofs p
    join public.fin_proof_settings c on c.organization_id = p.organization_id
    where c.telegram_chat_id = p_chat and c.ask_from is not null and p.ask_step = 'text'
      and (p_reply_to is null or p.ask_message_id = p_reply_to)
    order by p.asked_at desc limit 1;
  end if;
  select p.organization_id into v_org from public.fin_payment_proofs p where p.id = v_id;
  if v_org is null then return jsonb_build_object('result', 'gone'); end if;
  -- The same lock as the receipts: one change at a time per company.
  perform pg_advisory_xact_lock(hashtextextended('fin_proofs:' || v_org::text, 0));
  select * into f from public.fin_payment_proofs where id = v_id for update;
  select * into s from public.fin_proof_settings where organization_id = v_org;
  if f.ask_step is null or s.ask_from is null or s.telegram_chat_id is distinct from p_chat
     or exists (select 1 from public.api_keys k where k.id = f.api_key_id and k.revoked_at is not null)
     or not coalesce(case f.ask_step
          when 'company' then p_action in ('company', 'personal')
          when 'dup' then p_action in ('dup_same', 'dup_other', 'personal')
          when 'bill' then p_action in ('bill', 'none')
          when 'account' then p_action in ('account', 'other')
          when 'text' then p_action in ('text', 'account', 'other')
        end, false) then
    return jsonb_build_object('result', 'gone');
  end if;
  -- A list button means a position in the list of one message (p_reply_to is the message tapped): an older one is not obeyed.
  if p_action in ('bill', 'account') and f.ask_step <> 'text' and p_reply_to <> f.ask_message_id then
    return jsonb_build_object('result', 'stale');
  end if;
  if not exists (select 1 from public.organization_modules m where m.organization_id = v_org and m.module_key = 'financeiro' and m.enabled)
     or not exists (select 1 from public.organizations o where o.id = v_org and coalesce(o.is_active, true))
     or coalesce((private.billing_summary(v_org) ->> 'blocked')::boolean, false) then
    return jsonb_build_object('result', 'blocked');
  end if;
  v_known := private.fin_proof_known(v_org, f.payee_key, f.cnpj);
  -- A question asked before going live may be answered after it: older Pix are still not recorded.
  v_live := s.mode = 'live' and f.paid_on >= s.start_on;
  v_before := s.mode = 'live' and f.paid_on < s.start_on;

  if p_action = 'personal' then
    if f.status <> 'asking' then return jsonb_build_object('result', 'gone'); end if;
    update public.fin_payment_proofs
    set status = 'personal', payee_name = null, payee_key = null, cnpj = null, amount = null, options = null,
        ask_step = null, ask_message_id = null, resolved_at = now()
    where id = f.id;
    return jsonb_build_object('result', 'personal');
  elsif p_action = 'company' then
    -- The same value already recorded as paid around that day: shown before anything new is recorded.
    select * into e from public.fin_entries x
    where x.organization_id = v_org and x.direction = 'out' and x.source = 'manual' and x.status = 'settled'
      and x.amount + x.interest - x.discount = f.amount and x.settled_on between f.paid_on - 3 and f.paid_on + 3
      -- Left out when another receipt explains it, unless that receipt looks like this very Pix (two e-mails of one).
      and not exists (select 1 from public.fin_payment_proofs p where p.organization_id = v_org and p.entry_id = x.id
                      and (p.payee_key, p.amount, p.paid_on) is distinct from (f.payee_key, f.amount, f.paid_on))
    order by abs(x.settled_on - f.paid_on), x.id limit 1;
    if e.id is not null then
      update public.fin_payment_proofs set ask_step = 'dup', options = array[e.id], ask_message_id = null, asked_at = now() where id = f.id;
      return jsonb_build_object('result', 'dup', 'proof_id', f.id,
        'entry', jsonb_build_object('description', e.description, 'amount', f.amount::text, 'on', e.settled_on));
    end if;
    v_next := 'bill';
  elsif p_action = 'dup_other' then
    v_next := 'bill';
  elsif p_action = 'dup_same' then
    select * into e from public.fin_entries x where x.id = f.options[1] and x.organization_id = v_org;
    if e.id is not null and not v_known then perform private.fin_proof_register(f.id, e.counterpart); end if;
    update public.fin_payment_proofs set status = 'dismissed', options = null, ask_step = null, resolved_at = now() where id = f.id;
    return jsonb_build_object('result', 'kept');
  elsif p_action = 'none' then
    if f.status = 'doubt' then
      update public.fin_payment_proofs set ask_step = null, options = null where id = f.id;
      return jsonb_build_object('result', 'kept');
    end if;
    v_next := 'account';
  elsif p_action = 'other' then
    update public.fin_payment_proofs set ask_step = 'text', ask_message_id = null, asked_at = now() where id = f.id;
    return jsonb_build_object('result', 'text', 'proof_id', f.id);
  elsif p_action = 'bill' then
    v_entry := f.options[p_index + 1];
    if v_entry is null then return jsonb_build_object('result', 'gone'); end if;
    if not (v_entry = any (private.fin_proof_bills(f.id))) then
      v_next := 'bill';  -- settled or changed meanwhile: offer what is open now
    else
      select * into e from public.fin_entries x where x.id = v_entry and x.organization_id = v_org for update;
      if v_live then
        begin
          perform private.fin_settle_by_proof(e.id, s.bank_account_id, f.id, 'telegram');
        exception when others then return jsonb_build_object('result', 'failed');
        end;
      end if;
      if not v_known then
        perform private.fin_proof_register(f.id, e.counterpart);
        v_registered := f.payee_name;
      end if;
      update public.fin_payment_proofs
      set status = case when v_live then 'approved' else 'rehearsed' end, entry_id = case when v_live then e.id end,
          options = null, ask_step = null, resolved_at = now()
      where id = f.id;
      return jsonb_build_object('result', 'settled', 'rehearsal', not v_live, 'before_start', v_before, 'description', e.description,
        'amount', f.amount::text, 'on', f.paid_on, 'registered', v_registered);
    end if;
  elsif p_action = 'account' then
    -- The list kept is the list shown, also while waiting for the words.
    v_account := f.options[p_index + 1];
    if v_account is null then return jsonb_build_object('result', 'gone'); end if;
  elsif p_action = 'text' then
    v_words := private.fin_clean_name(p_text);
    select a.id into v_account from public.fin_chart_accounts a
    where a.organization_id = v_org and a.is_active and not a.is_group and a.system_key is distinct from 'payout'
      and a.kind in ('expense', 'cost', 'financial_expense') and private.fin_norm_name(a.name) = private.fin_norm_name(v_words)
    order by a.code limit 1;
    if v_account is not null then
      v_words := null;  -- the words were the name of an account
    else
      select a.id into v_account from public.fin_chart_accounts a
      where a.organization_id = v_org and a.is_active and not a.is_group and a.system_key is distinct from 'payout'
        and a.kind = 'expense' and private.fin_norm_name(a.name) like 'OUTR%'
      order by (private.fin_norm_name(a.name) = 'OUTRAS DESPESAS') desc, a.code limit 1;
      if v_account is null or length(v_words) not between 3 and 120 then
        update public.fin_payment_proofs set ask_message_id = null, asked_at = now() where id = f.id;
        return jsonb_build_object('result', 'text_invalid', 'proof_id', f.id);
      end if;
    end if;
  end if;

  if v_next = 'bill' then
    v_ids := private.fin_proof_bills(f.id);
    if cardinality(v_ids) > 0 then
      update public.fin_payment_proofs set ask_step = 'bill', options = v_ids, ask_message_id = null, asked_at = now() where id = f.id;
      return jsonb_build_object('result', 'bill', 'proof_id', f.id, 'bills', private.fin_proof_bill_list(v_ids));
    end if;
    if f.status = 'doubt' then
      update public.fin_payment_proofs set ask_step = null, options = null where id = f.id;
      return jsonb_build_object('result', 'kept');
    end if;
    v_next := 'account';
  end if;
  if v_next = 'account' then
    v_ids := private.fin_proof_accounts(v_org);
    update public.fin_payment_proofs set ask_step = 'account', options = v_ids, ask_message_id = null, asked_at = now() where id = f.id;
    return jsonb_build_object('result', 'account', 'proof_id', f.id,
      'accounts', (select coalesce(jsonb_agg(a.name order by o.ord), '[]'::jsonb)
                   from unnest(v_ids) with ordinality o(id, ord) join public.fin_chart_accounts a on a.id = o.id),
      -- A registered supplier with an open bill of another value: that one is resolved on the screen.
      'other_open', v_known and exists (
        select 1 from public.fin_entries x
        join public.fin_payee_links l on l.organization_id = x.organization_id and l.is_active and l.counterpart_key = private.fin_norm_name(x.counterpart)
        where x.organization_id = v_org and x.direction = 'out' and x.source = 'manual' and x.status = 'open'
          and (l.cnpj = f.cnpj or (l.payee_key = f.payee_key and (l.cnpj is null or f.cnpj is null)))));
  end if;

  -- Only a chosen account or typed words reach here: record the payment as already made, on the Pix date.
  if v_account is null or f.paid_on > current_date then return jsonb_build_object('result', 'gone'); end if;
  select a.name into v_account_name from public.fin_chart_accounts a where a.id = v_account and a.organization_id = v_org;
  select l.counterpart into v_supplier from public.fin_payee_links l
  where l.organization_id = v_org and l.is_active and (l.cnpj = f.cnpj or (l.payee_key = f.payee_key and (l.cnpj is null or f.cnpj is null)))
  order by l.created_at, l.id limit 1;
  v_description := coalesce(v_words, left('Pix para ' || f.payee_name, 200));
  v_entry := null;
  if v_live then
    begin
      perform private.fin_check_refs(v_org, v_account, null, s.bank_account_id);
      insert into public.fin_entries (organization_id, direction, status, description, account_id, counterpart, amount, due_on, competence_on,
                                      settled_on, bank_account_id, source)
      values (v_org, 'out', 'settled', v_description, v_account, coalesce(v_supplier, f.payee_name), f.amount, f.paid_on, f.paid_on,
              f.paid_on, s.bank_account_id, 'manual')
      returning id into v_entry;
    exception when others then return jsonb_build_object('result', 'failed');
    end;
    perform private.fin_event(v_org, v_entry, 'created', jsonb_build_object('amount', f.amount, 'via', 'telegram', 'proof', f.id), null);
    perform private.fin_event(v_org, v_entry, 'settled', jsonb_build_object('on', f.paid_on, 'bank', s.bank_account_id, 'paid', f.amount,
      'auto', true, 'via', 'telegram', 'proof', f.id, 'payee', f.payee_name, 'email_at', f.received_at), null);
  end if;
  if not v_known then
    perform private.fin_proof_register(f.id, f.payee_name);
    v_registered := f.payee_name;
  end if;
  update public.fin_payment_proofs
  set status = case when v_live then 'approved' else 'rehearsed' end, entry_id = v_entry, options = null, ask_step = null, resolved_at = now()
  where id = f.id;
  return jsonb_build_object('result', 'created', 'rehearsal', not v_live, 'before_start', v_before, 'account', v_account_name, 'description', v_description,
    'amount', f.amount::text, 'on', f.paid_on, 'registered', v_registered);
end
$$;

revoke all on function public.api_note_proof_question(text, uuid, bigint) from public, anon, authenticated;
grant execute on function public.api_note_proof_question(text, uuid, bigint) to service_role;
revoke all on function public.api_answer_proof(text, uuid, text, integer, text, bigint) from public, anon, authenticated;
grant execute on function public.api_answer_proof(text, uuid, text, integer, text, bigint) to service_role;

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
  if f.kind <> 'sent' or f.status not in ('doubt', 'no_entry', 'asking') or coalesce(f.reason, '') in ('returned', 'returned_after_settle') then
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
  update public.fin_payment_proofs set status = 'approved', entry_id = p_entry, ask_step = null, resolved_by = auth.uid(), resolved_at = now() where id = f.id;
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
  if f.status not in ('doubt', 'no_entry', 'asking') then raise exception 'fin_proof_not_pending'; end if;
  update public.fin_payment_proofs set status = 'dismissed', ask_step = null, resolved_by = auth.uid(), resolved_at = now() where id = f.id;
end
$$;

revoke all on function public.fin_approve_proof(uuid, uuid) from public, anon;
grant execute on function public.fin_approve_proof(uuid, uuid) to authenticated;
revoke all on function public.fin_dismiss_proof(uuid) from public, anon;
grant execute on function public.fin_dismiss_proof(uuid) to authenticated;

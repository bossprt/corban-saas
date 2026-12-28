-- Public API v1, read only: POST /api/v1/contracts/lookup (first user: Mel, the WhatsApp attendant of the messaging
-- platform). For one CPF it answers which PROSESP contracts of the company of the key are still being discounted, so a
-- new loan can be simulated (ADR-0079; format in docs/integracoes/mel-contratos-prosesp.md).
--
-- Corban does not record payoff, closing, installments paid or arrears. "Active" is the date rule the owner confirmed
-- (12/12/2026): paid, and still inside the term counted from the payment. Whatever cannot be decided answers
-- {"revisar": "<code>"} and a person looks. It writes nothing but the request log and the consultation log.

-- 1. A scope that does only this -----------------------------------------------------------------------------------

alter table public.api_keys drop constraint if exists api_keys_scopes_check;
alter table public.api_keys add constraint api_keys_scopes_check
  check (array_length(scopes, 1) >= 1 and scopes <@ array['leads.write', 'contracts.write', 'proofs.write', 'contracts.read']
         and (not ('proofs.write' = any (scopes) or 'contracts.read' = any (scopes)) or array_length(scopes, 1) = 1));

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
  if p_scopes is null or array_length(p_scopes, 1) is null or not p_scopes <@ array['leads.write', 'contracts.write', 'proofs.write', 'contracts.read']
     or (('proofs.write' = any (p_scopes) or 'contracts.read' = any (p_scopes)) and array_length(p_scopes, 1) > 1) then raise exception 'invalid_api_key_scopes'; end if;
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

-- 2. Consultation log: the sensitive access log also records a lookup by key (who, which client and CPF, what for) ---

alter table public.sensitive_access_log drop constraint sensitive_access_log_subject_kind_check;
alter table public.sensitive_access_log add constraint sensitive_access_log_subject_kind_check
  check (subject_kind in ('registration_password', 'api_contract_lookup'));
alter table public.sensitive_access_log
  add column subject_cpf text check (subject_cpf ~ '^[0-9]{11}$'),
  add column purpose text check (length(purpose) between 2 and 160);
alter table public.sensitive_access_log add constraint sensitive_access_log_lookup_shape
  check (subject_kind <> 'api_contract_lookup' or (subject_cpf is not null and purpose is not null));
comment on column public.sensitive_access_log.subject_id is
  'registration_password: the registration. api_contract_lookup: the API key that asked (actor = who created it).';

-- 3. The rule ------------------------------------------------------------------------------------------------------

create or replace function private.mel_is_prosesp(p text)
returns boolean language sql immutable set search_path to '' as $$
  select private.api_text_key(p) like '%prosesp%'
$$;

-- Month of the last discount. The first one is the month after the payment (the same month when paid on day 1 or 2).
-- The two functions below only do calendar arithmetic on the dates they receive; the fixed time zone is the repository
-- rule for functions that truncate dates (sao-paulo-today-contract.sql) and does not change the Acre day used here.
create or replace function private.mel_prosesp_last_discount(p_paid_on date, p_term integer)
returns date language sql immutable set search_path to '' set timezone to 'America/Sao_Paulo' as $$
  select (date_trunc('month', p_paid_on::timestamp)
          + make_interval(months => (case when extract(day from p_paid_on) <= 2 then 0 else 1 end) + p_term - 1))::date
$$;

-- What the company knows about one CPF. p_today is the calendar day in Acre (a parameter so the dates can be tested).
create or replace function private.mel_prosesp_contracts(p_org uuid, p_cpf text, p_today date)
returns jsonb
language plpgsql
stable
set search_path to ''
set timezone to 'America/Sao_Paulo'
as $$
declare
  v_month date := date_trunc('month', p_today::timestamp)::date;
  v_previous date := (date_trunc('month', p_today::timestamp) - interval '1 month')::date;
  v_clients uuid[];
  v_review text;
  v_contracts jsonb;
begin
  -- A company without the bank can never answer "no contracts".
  if not exists (select 1 from public.organization_banks b where b.organization_id = p_org and private.mel_is_prosesp(b.name)) then
    return jsonb_build_object('revisar', 'banco_nao_configurado');
  end if;

  -- Deleted client records too: their contracts are still being discounted.
  select array_agg(c.id) into v_clients from public.clients c
  where c.organization_id = p_org
    and c.cpf in (p_cpf, substr(p_cpf, 1, 3) || '.' || substr(p_cpf, 4, 3) || '.' || substr(p_cpf, 7, 3) || '-' || substr(p_cpf, 10, 2));

  with own as (
    select p.id, p.status, p.term, p.paid_to_client_on as paid_on,
           -- The value of a contract, for the limit and the monthly fee: the gross one (owner, 12/12/2026). Only here.
           -- The net value is never used in its place (it would understate what the client owes).
           p.requested_amount as amount,
           private.mel_prosesp_last_discount(p.paid_to_client_on, p.term) as last_discount,
           b.id is null as unknown_bank
    from public.proposals_v2 p
    left join public.product_table_versions v on v.id = p.product_table_version_id and v.organization_id = p.organization_id
    left join public.product_tables t on t.id = v.product_table_id and t.organization_id = p.organization_id
    left join public.organization_product_routes r on r.id = t.route_id and r.organization_id = p.organization_id
    left join public.organization_banks b on b.id = r.org_bank_id and b.organization_id = p.organization_id
    where p.organization_id = p_org and p.customer_id = any (v_clients) and p.status not in ('rejected', 'cancelled')
      -- A contract whose bank cannot be identified might be PROSESP.
      and (b.id is null or private.mel_is_prosesp(b.name) or private.mel_is_prosesp(t.name))
  ),
  judged as (
    select o.*, case
        when o.status <> 'paid' then 'proposta_em_andamento'
        when o.last_discount is null or o.paid_on > p_today or o.term <= 0 then 'dados_incompletos'
        when o.last_discount < v_previous then 'finished'
        when exists (select 1 from public.commission_receipts c
                     where c.organization_id = p_org and c.proposal_id = o.id and c.entry_kind = 'chargeback') then 'estorno'
        when o.unknown_bank or coalesce(o.amount, 0) <= 0 then 'dados_incompletos'
        when o.last_discount <= v_month then 'fim_incerto'
        else 'active'
      end as verdict
    from own o
  ),
  -- Old-system contracts are consultation only and never computed into the list: any that may still be running asks for
  -- a person. Without a bank name it may be PROSESP.
  legacy as (
    select 'contrato_legado'::text as verdict
    from public.legacy_contracts x
    where x.organization_id = p_org and x.client_id = any (v_clients)
      and (btrim(coalesce(x.bank_name, '')) = '' or private.mel_is_prosesp(x.bank_name))
      and not coalesce(private.mel_prosesp_last_discount(x.paid_on, x.term) < v_previous, false)
  )
  select
    (select q.verdict from (select j.verdict from judged j union all select l.verdict from legacy l) q
     where q.verdict not in ('active', 'finished')
     order by array_position(array['proposta_em_andamento', 'estorno', 'dados_incompletos', 'fim_incerto', 'contrato_legado'], q.verdict)
     limit 1),
    (select coalesce(jsonb_agg(jsonb_build_object('consignataria', 'PROSESP', 'valorLiberado', j.amount, 'mensalidade', null,
                                                  'prazo', j.term, 'dataContrato', j.paid_on) order by j.paid_on, j.id), '[]'::jsonb)
     from judged j where j.verdict = 'active')
  into v_review, v_contracts;

  if v_review is not null then return jsonb_build_object('revisar', v_review); end if;
  return jsonb_build_object('achou', jsonb_array_length(v_contracts) > 0, 'contratos', v_contracts);
end
$$;

revoke all on function private.mel_is_prosesp(text) from public;
revoke all on function private.mel_prosesp_last_discount(date, integer) from public;
revoke all on function private.mel_prosesp_contracts(uuid, text, date) from public;

-- 4. Entry point (server only) ---------------------------------------------------------------------------------------

-- Same key rules as the other entrances of the public API: hash, revocation, rate limit, scope, modules, and the key
-- only works while whoever created it is an active administrator of the company.
create or replace function public.api_lookup_contracts(p_key text, p_cpf text)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $$
declare
  k public.api_keys%rowtype;
  v_error text;
  v_result jsonb;
  v_client uuid;
begin
  select * into k from public.api_keys where key_hash = encode(extensions.digest(coalesce(p_key, ''), 'sha256'), 'hex');
  if not found or k.revoked_at is not null then return jsonb_build_object('error', 'invalid_api_key'); end if;

  if (select count(*) from public.api_request_log l where l.api_key_id = k.id and l.occurred_at > now() - interval '1 minute') >= k.rate_limit_per_minute then
    v_error := 'rate_limited';
  elsif not ('contracts.read' = any (k.scopes)) then
    v_error := 'insufficient_scope';
  elsif (select count(*) from public.organization_modules m where m.organization_id = k.organization_id and m.enabled and m.module_key in ('api', 'propostas')) < 2
     or not exists (select 1 from public.organizations o where o.id = k.organization_id and coalesce(o.is_active, true)) then
    v_error := 'module_disabled';
  elsif not exists (select 1 from public.organization_memberships m
                    where m.organization_id = k.organization_id and m.user_id = k.created_by and m.role = 'admin' and m.status = 'active') then
    v_error := 'api_key_owner_inactive';
  elsif coalesce(p_cpf, '') !~ '^[0-9]{11}$' then
    v_error := 'invalid_cpf';
  end if;
  insert into public.api_request_log (api_key_id, organization_id, endpoint, outcome)
  values (k.id, k.organization_id, 'contracts.lookup', case v_error when 'insufficient_scope' then 'forbidden' else coalesce(v_error, 'processed') end);
  if v_error is distinct from 'rate_limited' then update public.api_keys set last_used_at = now() where id = k.id; end if;
  if v_error is not null then return jsonb_build_object('error', v_error); end if;

  v_result := private.mel_prosesp_contracts(k.organization_id, p_cpf, (now() at time zone 'America/Rio_Branco')::date);

  select c.id into v_client from public.clients c
  where c.organization_id = k.organization_id
    and c.cpf in (p_cpf, substr(p_cpf, 1, 3) || '.' || substr(p_cpf, 4, 3) || '.' || substr(p_cpf, 7, 3) || '-' || substr(p_cpf, 10, 2))
  order by (c.deleted_at is not null), c.created_at limit 1;
  perform set_config('corban.client_rpc', 'on', true);
  insert into public.sensitive_access_log (organization_id, actor_user_id, customer_id, subject_kind, subject_id, subject_cpf, purpose)
  values (k.organization_id, k.created_by, v_client, 'api_contract_lookup', k.id, p_cpf,
          'Consulta de contratos PROSESP pela API, para simular um empréstimo (atendimento Mel)');
  perform set_config('corban.client_rpc', 'off', true);
  return v_result;
end
$$;

revoke all on function public.api_lookup_contracts(text, text) from public, anon, authenticated;
grant execute on function public.api_lookup_contracts(text, text) to service_role;

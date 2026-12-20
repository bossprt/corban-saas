-- Reuse a settled entry only. No financial writes in the recognition path.
-- Both API functions retain their existing grants, authentication and per-organization lock.
create function private.fin_existing_pix(p_org uuid,p_message text,p_key text,p_doc text,p_amount numeric,p_day date,p_batch jsonb)
returns table(reason text,entry_id uuid)
language plpgsql security definer set search_path='' as $$
declare
  e public.fin_entries%rowtype;
  original record;
  strong boolean := false;
  purpose text;
  n int;
begin
  if p_day > (now() at time zone 'America/Sao_Paulo')::date or not exists (
    select 1 from public.fin_proof_settings c where c.organization_id=p_org and c.bank_account_id is not null
      and (c.mode='rehearsal' or (c.mode='live' and p_day>=c.start_on))) then return; end if;
  -- Without even a matching name or explicit recipient link, amount alone proves nothing.
  select * into original from private.fin_proof_decide(p_org,p_message,p_key,p_doc,p_amount,p_day,p_batch);
  if original.reason in ('duplicate_pix','returned','ambiguous_payee','payout_conflict') then
    return query select original.reason,null::uuid; return;
  end if;
  purpose := private.fin_pix_purpose(p_org,p_message,p_key,p_doc,p_amount,p_day);
  if purpose='pix_review' then return query select purpose,null::uuid; return; end if;
  for e in select t.* from public.fin_entries t
    where t.organization_id=p_org and t.direction='out' and t.status='settled' and t.settled_on=p_day
      and t.amount+coalesce(t.interest,0)-coalesce(t.discount,0)=p_amount
      and ((t.source='payout' and original.reason='paid_payout_candidate') or
        (t.source='manual' and (private.fin_norm_name(t.counterpart)=p_key or exists(
          select 1 from public.fin_payee_links l where l.organization_id=p_org and l.is_active
          and l.counterpart_key=private.fin_norm_name(t.counterpart)
          and (l.cnpj=p_doc or (l.payee_key=p_key and (p_doc is null or l.cnpj is null)))))))
    order by t.id for update
  loop
    select count(*) into n from public.fin_entries t
      where t.organization_id=p_org and t.direction='out'
        and ((t.status='settled' and t.settled_on=p_day) or t.status='open')
        and (t.amount+coalesce(t.interest,0)-coalesce(t.discount,0)=p_amount or t.amount=p_amount);
    if n<>1 or not exists(select 1 from public.fin_proof_settings c where c.organization_id=p_org and c.bank_account_id=e.bank_account_id)
       or exists(select 1 from public.fin_payment_proofs f where f.organization_id=p_org and f.entry_id=e.id)
       or exists(select 1 from public.fin_payment_proofs f where f.organization_id=p_org and f.message_id<>p_message
          and f.amount=p_amount and ((f.kind='sent' and f.paid_on=p_day) or (f.kind='returned' and f.paid_on between p_day and p_day+7)))
       or exists(select 1 from jsonb_array_elements(p_batch) b where b->>'message_id'<>p_message
          and (b->>'amount')::numeric=p_amount and ((b->>'kind'='sent' and (b->>'paid_on')::date=p_day)
            or (b->>'kind'='returned' and (b->>'paid_on')::date between p_day and p_day+7))) then
      return query select 'payment_conflict'::text,null::uuid; return;
    end if;
    if exists(select 1 from public.fin_chart_accounts c where c.organization_id=p_org and c.id=e.account_id and c.kind='transfer') then
      return query select 'payment_conflict'::text,null::uuid; return;
    end if;
    if p_doc ~ '^[0-9]{14}$' and private.is_valid_cnpj(p_doc) then
      if e.source='payout' then
        strong := not exists(select 1 from public.fin_payee_links l where l.organization_id=p_org and l.is_active and (l.cnpj=p_doc or l.payee_key=p_key))
        and exists(select 1 from public.payouts x
          join public.payout_accounts a on a.organization_id=x.organization_id and a.id=x.account_id
          join public.commercial_sellers s on s.organization_id=a.organization_id and s.id=a.seller_id and s.is_active
          where x.organization_id=p_org and x.id=e.source_ref and x.status='paid' and x.amount=p_amount
            and x.paid_on=p_day and x.cancelled_at is null and x.reversed_at is null
            and (s.tax_id=p_doc or exists(select 1 from public.seller_bank_accounts b
              where b.organization_id=p_org and b.seller_id=s.id and b.removed_at is null
              and (b.holder_document=p_doc or (b.holder_document is null and b.pix_key_type='cpf_cnpj' and b.pix_key=p_doc))))
          for update of x);
      else
        strong := original.reason='already_settled' and exists(
          select 1 from public.fin_payee_links l where l.organization_id=p_org and l.is_active
            and l.cnpj=p_doc and l.counterpart_key=private.fin_norm_name(e.counterpart));
      end if;
    end if;
    if strong then return query select 'existing_payment'::text,e.id;
    else return query select coalesce(purpose,'possible_payment'),null::uuid; end if;
    return;
  end loop;
  if purpose is not null then return query select purpose,null::uuid; return; end if;
  -- A bank/date/amount collision alone must not create or settle another expense.
  if exists(select 1 from public.fin_entries t join public.fin_proof_settings c
      on c.organization_id=t.organization_id and c.bank_account_id=t.bank_account_id
      where t.organization_id=p_org and t.direction='out' and t.status='settled' and t.settled_on=p_day
        and t.amount+coalesce(t.interest,0)-coalesce(t.discount,0)=p_amount) then
    return query select 'payment_conflict'::text,null::uuid; return;
  end if;
  if original.reason in ('already_settled','paid_payout_candidate') then
    return query select 'possible_payment'::text,null::uuid;
  end if;
end
$$;
revoke all on function private.fin_existing_pix(uuid,text,text,text,numeric,date,jsonb) from public,anon,authenticated;

-- Recheck a pending prompt before retrying or acting on a delayed reply.
create function private.fin_refresh_pix(p_org uuid,p_id uuid) returns boolean
language plpgsql security definer set search_path='' as $$
declare f public.fin_payment_proofs%rowtype; hit record;
begin
  select * into f from public.fin_payment_proofs where organization_id=p_org and id=p_id and kind='sent'
    and ask_step is not null and status in ('asking','doubt') for update;
  if not found then return true; end if;
  select * into hit from private.fin_existing_pix(p_org,f.message_id,f.payee_key,f.cnpj,f.amount,f.paid_on,'[]');
  if not found then return false; end if;
  -- Rehearsal never resolves or links the pending record.
  if exists(select 1 from public.fin_proof_settings c where c.organization_id=p_org and c.mode='rehearsal') then
    return true;
  end if;
  update public.fin_payment_proofs set status=case when hit.entry_id is null then 'doubt' else 'settled' end,
    reason=hit.reason,entry_id=hit.entry_id,ask_step=null,options=null,ask_message_id=null,
    resolved_at=case when hit.entry_id is not null then now() end
    where organization_id=p_org and id=p_id;
  return true;
end
$$;
revoke all on function private.fin_refresh_pix(uuid,uuid) from public,anon,authenticated;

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
  hit record;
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
      if v_item->>'kind'='sent' then
        select * into hit from private.fin_existing_pix(v_org,v_item->>'message_id',v_item->>'payee_key',
          v_item->>'cnpj',(v_item->>'amount')::numeric,(v_item->>'paid_on')::date,v_batch);
        if found then
          if hit.entry_id is not null then
            insert into public.fin_payment_proofs(organization_id,api_key_id,message_id,kind,payee_name,payee_key,cnpj,
              amount,paid_on,received_at,status,reason,entry_id,resolved_at)
            values(v_org,v_key_id,v_item->>'message_id','sent',v_item->>'payee_name',v_item->>'payee_key',v_item->>'cnpj',
              (v_item->>'amount')::numeric,(v_item->>'paid_on')::date,(v_item->>'received_at')::timestamptz,
              'settled',hit.reason,hit.entry_id,now());
            v_status[i] := 'received';
            continue;
          end if;
          d.outcome := 'doubt'; d.reason := hit.reason; d.entry_id := null;
        end if;
      end if;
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
      -- Confirmed one-offs and existing outflows stay visible in the ledger review, without another question.
      if v_reason in ('pix_salary_case','pix_bonus_case','pix_benefit_case','pix_salary_paid','pix_benefit_paid','pix_bonus_paid','pix_thirteenth_paid','pix_commission') then
        continue;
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
      order by p.paid_on, p.received_at, p.id
    loop
      exit when jsonb_array_length(v_questions)>=20;
      if private.fin_refresh_pix(v_org,f.id) then continue; end if;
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
revoke all on function public.api_ingest_payment_proofs(text,jsonb) from public,anon,authenticated;
grant execute on function public.api_ingest_payment_proofs(text,jsonb) to service_role;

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
  if private.fin_refresh_pix(v_org,f.id) then
    return jsonb_build_object('result','gone');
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
revoke all on function public.api_answer_proof(text,uuid,text,integer,text,bigint) from public,anon,authenticated;
grant execute on function public.api_answer_proof(text,uuid,text,integer,text,bigint) to service_role;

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
  if left(f.reason,4)='pix_' or f.kind <> 'sent' or f.status not in ('doubt', 'no_entry', 'asking') or coalesce(f.reason, '') in ('returned', 'returned_after_settle','paid_payout_candidate','payout_conflict','possible_payment','payment_conflict','already_settled','duplicate_pix','ambiguous_payee') then
    raise exception 'fin_proof_not_pending';
  end if;
  if exists(select 1 from private.fin_existing_pix(f.organization_id,f.message_id,f.payee_key,f.cnpj,f.amount,f.paid_on,'[]')) then
    raise exception 'fin_proof_not_pending';
  end if;
  if not exists (
    select 1 from public.fin_entries e
    join public.fin_chart_accounts a on a.organization_id = e.organization_id and a.id = e.account_id
    where e.id = p_entry and e.organization_id = f.organization_id and e.direction = 'out' and e.source = 'manual'
      and e.amount = f.amount and a.system_key is distinct from 'payout' and a.kind <> 'transfer'
  ) then
    raise exception 'fin_entry_invalid';
  end if;
  perform public.fin_settle_entry(p_entry, f.paid_on,
    (select s.bank_account_id from public.fin_proof_settings s where s.organization_id = f.organization_id));
  update public.fin_payment_proofs set status = 'approved', entry_id = p_entry, ask_step = null, resolved_by = auth.uid(), resolved_at = now() where id = f.id;
end
$$;
revoke all on function public.fin_approve_proof(uuid,uuid) from public,anon;
grant execute on function public.fin_approve_proof(uuid,uuid) to authenticated;

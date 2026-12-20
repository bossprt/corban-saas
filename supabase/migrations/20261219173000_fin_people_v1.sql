-- Additive registry. Existing sellers, recipients and historical ledger names stay intact.
begin;
create table public.fin_people (
 id uuid primary key default gen_random_uuid(),
 organization_id uuid not null references public.organizations(id),
 name text not null check(length(btrim(name)) between 2 and 120),
 document text,
 roles text[] not null check(cardinality(roles)>0 and array_position(roles,null) is null
   and roles <@ array['supplier','employee','seller','client']),
 seller_id uuid,
 updated_at timestamptz not null default now(),
 updated_by uuid not null references auth.users(id),
 unique(organization_id,id), unique(organization_id,document), unique(organization_id,seller_id),
 foreign key(organization_id,seller_id) references public.commercial_sellers(organization_id,id),
 check((seller_id is not null)=('seller'=any(roles)))
);
create unique index fin_people_same_name on public.fin_people(organization_id,lower(btrim(name))) where document is null;

create table public.fin_person_accounts (
 id uuid primary key default gen_random_uuid(),
 organization_id uuid not null,
 person_id uuid not null,
 purpose text not null check(purpose in ('supplier','employee')),
 pix_key text,
 bank text, agency text, account_no text,
 holder_name text, holder_document text,
 is_primary boolean not null default false,
 active boolean not null default true,
 created_at timestamptz not null default now(),
 updated_by uuid not null references auth.users(id),
 foreign key(organization_id,person_id) references public.fin_people(organization_id,id),
 check((holder_name is null)=(holder_document is null)),
 check(pix_key is not null or (bank is not null and agency is not null and account_no is not null))
);
create unique index fin_person_main on public.fin_person_accounts(organization_id,person_id,purpose) where active and is_primary;
create unique index fin_person_key on public.fin_person_accounts(organization_id,person_id,purpose,lower(pix_key)) where active;
create unique index fin_person_bank on public.fin_person_accounts(organization_id,person_id,purpose,bank,agency,account_no) where active;
alter table public.fin_people enable row level security;
alter table public.fin_person_accounts enable row level security;
revoke all on public.fin_people,public.fin_person_accounts from public,anon,authenticated;
grant select on public.fin_people,public.fin_person_accounts to authenticated;
create policy fin_people_read on public.fin_people for select to authenticated using(public.has_permission(organization_id,'financeiro.view'));
create policy fin_accounts_read on public.fin_person_accounts for select to authenticated using(public.has_permission(organization_id,'financeiro.view'));

create function public.fin_person_save(p_org uuid,p_data jsonb) returns uuid
language plpgsql security definer set search_path='' as $$
declare
  actor uuid:=auth.uid();
  pid uuid:=nullif(p_data->>'person','')::uuid;
  sid uuid:=nullif(p_data->>'seller','')::uuid;
  aid uuid:=nullif(p_data->>'account','')::uuid;
  op text:=p_data->>'operation';
  v_purpose text:=p_data->>'purpose';
  doc text:=nullif(p_data->>'document','');
  nm text:=btrim(p_data->>'name');
  tags text[];
  person public.fin_people%rowtype;
  acc public.fin_person_accounts%rowtype;
  seller_doc text;
  pix text:=nullif(btrim(p_data->>'pix'),'');
  bank text:=nullif(btrim(p_data->>'bank'),'');
  agency text:=nullif(btrim(p_data->>'agency'),'');
  num text:=nullif(btrim(p_data->>'number'),'');
  holder text:=nullif(btrim(p_data->>'holder'),'');
  main boolean;
begin
  if actor is null or public.has_permission(p_org,'financeiro.edit') is not true
    or public.has_permission(p_org,'financeiro.view') is not true then raise exception 'not_authorized'; end if;
  if pid is not null then
    select * into strict person from public.fin_people where organization_id=p_org and id=pid for update;
    if person.updated_at is distinct from (p_data->>'version')::timestamptz then raise exception 'stale_person'; end if;
  end if;
  if doc is not null and not coalesce(case when doc ~ '^[0-9]{11}$' then private.is_valid_cpf(doc)
    when doc ~ '^[0-9]{14}$' then private.is_valid_cnpj(doc) else false end,false) then raise exception 'invalid_document'; end if;
  if op='profile' then
    select array_agg(distinct x) into tags from jsonb_array_elements_text(p_data->'roles') x;
    if sid is not null then
      select tax_id into strict seller_doc from public.commercial_sellers where organization_id=p_org and id=sid and (is_active or person.seller_id=sid);
      if seller_doc is not null and doc is not null and seller_doc<>doc then raise exception 'seller_document'; end if;
      doc:=coalesce(seller_doc,doc);
    end if;
    if length(private.fin_norm_name(nm))<2 then raise exception 'invalid_name'; end if;
    if pid is null then
      insert into public.fin_people(organization_id,name,document,roles,seller_id,updated_by)
        values(p_org,nm,doc,tags,sid,actor) returning id into pid;
    else
      if (person.seller_id is not null and sid is distinct from person.seller_id)
        or (person.document is not null and doc is distinct from person.document)
        or exists(select 1 from public.fin_person_accounts a where a.organization_id=p_org and a.person_id=pid and a.active and not(a.purpose=any(tags)))
        then raise exception 'linked_role'; end if;
      update public.fin_people set name=nm,document=doc,roles=tags,seller_id=sid,updated_at=clock_timestamp(),updated_by=actor
        where organization_id=p_org and id=pid;
    end if;
    return pid;
  end if;
  if pid is null or op is null or op not in ('add','primary','retire') then raise exception 'invalid_operation'; end if;
  if op='add' then
    if v_purpose is null or not(v_purpose=any(person.roles)) or (holder is null)<>(doc is null)
      or (holder is not null and length(holder) not between 2 and 160)
      or num_nonnulls(bank,agency,num) not in (0,3) or length(pix)>150 or length(bank)>80 or length(agency)>20 or length(num)>32
      then raise exception 'invalid_account'; end if;
    if holder is not null and length(private.fin_norm_name(holder))<2 then raise exception 'invalid_account'; end if;
    main:=coalesce(p_data->>'primary'='on',false) or not exists(
      select 1 from public.fin_person_accounts a where a.organization_id=p_org and a.person_id=pid and a.purpose=v_purpose and a.active and a.is_primary);
  else
    select * into strict acc from public.fin_person_accounts a where a.organization_id=p_org and a.person_id=pid and a.id=aid and a.active;
    v_purpose:=acc.purpose;
    if op='retire' and acc.is_primary and exists(select 1 from public.fin_person_accounts a
      where a.organization_id=p_org and a.person_id=pid and a.active and a.purpose=v_purpose and a.id<>aid)
      then raise exception 'choose_primary'; end if;
    main:=op='primary';
  end if;
  if main then
    update public.fin_person_accounts a set is_primary=false,updated_by=actor where a.organization_id=p_org and a.person_id=pid and a.purpose=v_purpose and a.active and a.is_primary;
  end if;
  if op='add' then
    insert into public.fin_person_accounts(organization_id,person_id,purpose,pix_key,bank,agency,account_no,holder_name,holder_document,is_primary,updated_by)
      values(p_org,pid,v_purpose,pix,bank,agency,num,holder,doc,main,actor);
  else
    update public.fin_person_accounts set active=main,is_primary=main,updated_by=actor where organization_id=p_org and person_id=pid and id=aid;
  end if;
  update public.fin_people set updated_at=clock_timestamp(),updated_by=actor where organization_id=p_org and id=pid;
  return pid;
end $$;
revoke all on function public.fin_person_save(uuid,jsonb) from public,anon;
grant execute on function public.fin_person_save(uuid,jsonb) to authenticated;

-- Reuse every active destination. A principal is a payment preference only.
create function private.fin_recipient_matches(p_org uuid,p_key text,p_cnpj text)
returns table(identity_key text, seller uuid, supplier_key text, purpose text)
language sql stable security definer set search_path='' as $$
 with recipients as (
   select coalesce(p.seller_id,p.id) ident,p.seller_id seller,private.fin_norm_name(p.name) supplier_key,
     a.purpose,coalesce(a.holder_name,p.name) recipient,
     coalesce(a.holder_document,case when a.pix_key ~ '^[0-9]{14}$' then a.pix_key end,p.document) doc
   from public.fin_people p join public.fin_person_accounts a on a.organization_id=p.organization_id and a.person_id=p.id
   where p.organization_id=p_org and a.active
   union all
   select s.id,s.id,null,'seller',s.name,s.tax_id
   from public.commercial_sellers s where s.organization_id=p_org and s.is_active
   union all
   select s.id,s.id,null,'seller',coalesce(b.holder_name,s.name),
     coalesce(b.holder_document,case when b.pix_key_type='cpf_cnpj' then regexp_replace(b.pix_key,'[^0-9]','','g') end,s.tax_id)
   from public.commercial_sellers s join public.seller_bank_accounts b on b.organization_id=s.organization_id and b.seller_id=s.id
   where s.organization_id=p_org and s.is_active and b.removed_at is null
 )
 select distinct ident::text,seller,supplier_key,purpose from recipients
 where case when p_cnpj is not null and doc is not null then p_cnpj=doc
            else length(p_key)>=2 and private.fin_norm_name(recipient)=p_key end
$$;
revoke all on function private.fin_recipient_matches(uuid,text,text) from public,anon,authenticated;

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
  v_people int; v_all int; v_paid int; v_seller uuid; v_supplier text; v_other boolean;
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
  select count(distinct identity_key),(array_agg(seller) filter(where seller is not null and purpose='seller'))[1],
         max(supplier_key) filter(where purpose='supplier'),bool_or(purpose<>'supplier')
    into v_people,v_seller,v_supplier,v_other from private.fin_recipient_matches(p_org,p_payee_key,p_cnpj);
  if (v_suppliers is null and v_people=0)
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

  -- Never infer a new expense or mark a payment settled from a name alone.
  if v_people>1 or cardinality(v_suppliers)>1 then
    return query select 'doubt'::text,'ambiguous_payee'::text,null::uuid; return;
  end if;
  if v_seller is not null and exists (
    select 1 from public.payout_accounts a join public.payouts x on x.organization_id=a.organization_id and x.account_id=a.id
    where a.organization_id=p_org and a.seller_id=v_seller and x.paid_on=p_paid_on and x.amount=p_amount
  ) then
    select count(*),count(*) filter(where x.status='paid' and x.cancelled_at is null and x.reversed_at is null
      and e.status='settled' and e.settled_on=p_paid_on and e.amount=p_amount and e.direction='out'
      and e.bank_account_id=cfg.bank_account_id
      and not exists(select 1 from public.fin_payment_proofs f where f.organization_id=p_org and f.entry_id=e.id))
    into v_all,v_paid
    from public.payout_accounts a join public.payouts x on x.organization_id=a.organization_id and x.account_id=a.id
    left join public.fin_entries e on e.organization_id=p_org and e.source='payout' and e.source_ref::text=x.id::text
    left join public.fin_proof_settings cfg on cfg.organization_id=p_org
    where a.organization_id=p_org and a.seller_id=v_seller and x.paid_on=p_paid_on and x.amount=p_amount;
    return query select 'doubt'::text,
      case when v_all=1 and v_paid=1 and not exists(
        select 1 from public.fin_entries e where e.organization_id=p_org and e.direction='out' and e.source='manual'
        and e.amount=p_amount and (e.status='open' or (e.status='settled' and e.settled_on=p_paid_on)))
        then 'paid_payout_candidate' else 'payout_conflict' end,null::uuid; return;
  end if;
  if v_people>0 and (v_suppliers is null or v_other or (v_supplier is not null and v_supplier<>v_suppliers[1])) then
    return query select 'doubt'::text,'registered_recipient'::text,null::uuid; return;
  end if;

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
    and a.system_key is distinct from 'payout' and a.kind <> 'transfer' and private.fin_norm_name(e.counterpart) = v_suppliers[1];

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
  if f.kind <> 'sent' or f.status not in ('doubt', 'no_entry', 'asking') or coalesce(f.reason, '') in ('returned', 'returned_after_settle','paid_payout_candidate','payout_conflict') then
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
-- Pending receipts only. This is a hint, never an authorization to settle.
create function public.fin_person_hints(p_org uuid,p_proofs uuid[])
returns table(proof_id uuid,person_id uuid,display_name text)
language sql stable security definer set search_path='' as $$
 select distinct f.id,p.id,coalesce(p.name,s.name)
 from public.fin_payment_proofs f
 cross join lateral private.fin_recipient_matches(f.organization_id,f.payee_key,f.cnpj) m
 left join public.fin_people p on p.organization_id=f.organization_id and coalesce(p.seller_id,p.id)::text=m.identity_key
 left join public.commercial_sellers s on s.organization_id=f.organization_id and s.id=m.seller
 where auth.uid() is not null and public.has_permission(p_org,'financeiro.view')
   and f.organization_id=p_org and f.id=any(p_proofs) and cardinality(p_proofs)<=100
   and f.status in ('asking','no_entry','doubt') and f.kind='sent'
$$;
revoke all on function public.fin_person_hints(uuid,uuid[]) from public,anon;
grant execute on function public.fin_person_hints(uuid,uuid[]) to authenticated;
commit;

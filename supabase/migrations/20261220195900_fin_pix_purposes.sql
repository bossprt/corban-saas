-- Tenant-specific rules, empty by default. No financial write permissions.
create table private.fin_pix_purpose_rules(
 id uuid primary key default gen_random_uuid(),
 organization_id uuid not null, seller_id uuid not null,
 foreign key(organization_id,seller_id) references public.commercial_sellers(organization_id,id),
 purpose text not null check(purpose in ('salary','benefit','bonus','thirteenth','commission')),
 valid_from date not null, valid_until date not null check(valid_until>=valid_from),
 amount numeric(15,2) check(amount>0), message_id text,
 -- An approved third-party company can identify a seller, never authorize a payment.
 recipient_cnpj text check(recipient_cnpj ~ '^[0-9]{14}$'),
 period_limit int not null default 1 check(period_limit between 1 and 2),
 check((purpose='commission' and amount is null and message_id is null)
    or (purpose<>'commission' and amount is not null and recipient_cnpj is null)),
 check(purpose not in ('bonus','thirteenth') or (message_id is not null and valid_from=valid_until))
);
create index fin_pix_purpose_org on private.fin_pix_purpose_rules(organization_id,valid_until);
alter table private.fin_pix_purpose_rules enable row level security;
revoke all on private.fin_pix_purpose_rules from public,anon,authenticated;

create function private.fin_pix_purpose(o uuid,msg text,k text,doc text,v numeric,day_paid date)
returns text language plpgsql stable security definer set search_path='' as $$
declare
 r private.fin_pix_purpose_rules%rowtype;
 ids uuid[]; sellers uuid[]; n int; paid int; linked int; period_start date;
begin
 if day_paid>(now() at time zone 'America/Sao_Paulo')::date or k is null or v<=0 then return null; end if;
 if not exists(select 1 from private.fin_pix_purpose_rules t where t.organization_id=o and day_paid between t.valid_from and t.valid_until) then return null; end if;
 -- Resolve all roles first, including alternative payees. A shared holder is never unique.
 select array_agg(distinct m.person) into sellers from (
   select identity_key::uuid person from private.fin_recipient_matches(o,k,doc)
   union all
   select t.seller_id from private.fin_pix_purpose_rules t where t.organization_id=o
     and day_paid between t.valid_from and t.valid_until and t.recipient_cnpj=doc and private.is_valid_cnpj(doc)
 ) m;
 if cardinality(sellers) is distinct from 1 then return null; end if;
 select array_agg(t.id order by (t.message_id is not null) desc) into ids
 from private.fin_pix_purpose_rules t join public.commercial_sellers s
 on s.organization_id=t.organization_id and s.id=t.seller_id and s.is_active
 where t.organization_id=o and t.seller_id=sellers[1] and day_paid between t.valid_from and t.valid_until
   and (t.message_id is null or t.message_id=msg) and (t.amount is null or t.amount=v)
   and (t.recipient_cnpj is null or t.recipient_cnpj=doc)
   and (t.purpose='commission' or private.fin_norm_name(s.name)=k or exists(
      select 1 from private.fin_recipient_matches(o,k,doc) m where m.seller=s.id and m.purpose='employee'));
 if ids is null and not exists(select 1 from private.fin_pix_purpose_rules t where t.organization_id=o and t.seller_id=sellers[1] and day_paid between t.valid_from and t.valid_until) then return null; end if;
 if exists(select 1 from public.fin_payment_proofs f where f.organization_id=o and f.message_id<>msg
    and f.amount=v and (f.payee_key=k or f.cnpj=doc) and ((f.kind='sent' and f.paid_on=day_paid)
      or (f.kind='returned' and f.paid_on between day_paid and day_paid+7))) then return 'pix_review'; end if;
 select * into r from private.fin_pix_purpose_rules where id=ids[1];
 if cardinality(ids)>1 and exists(select 1 from private.fin_pix_purpose_rules t where t.id=any(ids)
   and (t.purpose<>r.purpose or (t.id<>r.id and (t.message_id is null)=(r.message_id is null)))) then return 'pix_review'; end if;
 select count(*),count(*) filter(where x.status='paid' and x.cancelled_at is null and x.reversed_at is null
   and e.status='settled' and e.direction='out' and e.amount=v and e.settled_on=day_paid and e.bank_account_id=c.bank_account_id
   and not exists(select 1 from public.fin_payment_proofs other where other.organization_id=o and other.entry_id=e.id and other.message_id<>msg))
 into n,paid from public.payout_accounts a join public.payouts x on x.organization_id=o and x.account_id=a.id
 left join public.fin_entries e on e.organization_id=o and e.source='payout' and e.source_ref=x.id
 left join public.fin_proof_settings c on c.organization_id=o
 where a.organization_id=o and a.seller_id=sellers[1] and x.paid_on=day_paid and x.amount=v;
 select count(*) into linked from public.fin_entries e where e.organization_id=o and e.direction='out'
 and ((e.status='settled' and e.settled_on=day_paid) or e.status='open')
 and (e.amount=v or e.amount+coalesce(e.interest,0)-coalesce(e.discount,0)=v);
 if r.id is null and n=0 then return null; end if;
 if r.purpose='commission' or (n>0 and r.message_id is null and exists(
   select 1 from private.fin_recipient_matches(o,k,doc) m where m.seller=sellers[1] and m.purpose='seller'
 )) then
   if n=1 and paid=1 and linked=1 then return 'pix_commission'; end if;
   return 'pix_review';
 end if;
 if r.id is null or n>0 or linked>1 then return 'pix_review'; end if;
 if linked=1 then
   if exists(select 1 from public.fin_entries e join public.fin_proof_settings c on c.organization_id=e.organization_id
      where e.organization_id=o and e.direction='out' and e.source='manual' and e.status='settled'
      and e.settled_on=day_paid and e.bank_account_id=c.bank_account_id and private.fin_norm_name(e.counterpart)=k
      and e.amount+coalesce(e.interest,0)-coalesce(e.discount,0)=v
      and not exists(select 1 from public.fin_payment_proofs other where other.organization_id=o and other.entry_id=e.id and other.message_id<>msg)
      and private.fin_norm_name(e.description) ~ case r.purpose when 'benefit' then '(^| )(VALE|TRANSPORTE|REFEICAO)( |$)'
        when 'salary' then '(^| )(FOLHA|SALARIO)( |$)' when 'bonus' then '(^| )BONUS( |$)' else '(^| )(13|DECIMO)( |$)' end
      and (r.purpose='thirteenth' or private.fin_norm_name(e.description) !~ '(^| )(13|DECIMO)( |$)'))
     then return 'pix_'||r.purpose||'_paid'; end if;
   return 'pix_review';
 end if;
 if r.message_id is not null then return 'pix_'||r.purpose||'_case'; end if;
 period_start:=date_trunc(case when r.purpose='benefit' then 'week' else 'month' end,day_paid::timestamp)::date;
 if (select count(*) from public.fin_entries e where e.organization_id=o and e.source='manual'
     and e.status='settled' and e.direction='out' and e.settled_on between period_start and day_paid
     and private.fin_norm_name(e.counterpart)=k and e.amount+coalesce(e.interest,0)-coalesce(e.discount,0)=v
     and private.fin_norm_name(e.description) ~ case r.purpose when 'benefit' then '(^| )(VALE|TRANSPORTE|REFEICAO)( |$)'
     else '(^| )(FOLHA|SALARIO)( |$)' end)>=r.period_limit then return 'pix_review'; end if;
 if (select count(*) from public.fin_payment_proofs f where f.organization_id=o and f.message_id<>msg and f.kind='sent'
   and f.paid_on between period_start and day_paid and f.amount=v and (f.payee_key=k or f.cnpj=doc))>=r.period_limit then return 'pix_review'; end if;
 return 'pix_'||r.purpose||'_hint';
end
$$;
revoke all on function private.fin_pix_purpose(uuid,text,text,text,numeric,date) from public,anon,authenticated;

create function public.fin_pix_purposes(p_org uuid,p_proofs uuid[])
returns table(proof_id uuid,purpose text)
language sql stable security definer set search_path='' as $$
 select f.id,private.fin_pix_purpose(p_org,f.message_id,f.payee_key,f.cnpj,f.amount,f.paid_on)
 from public.fin_payment_proofs f where f.organization_id=p_org and f.id=any(p_proofs)
 and cardinality(p_proofs)<=100 and auth.uid() is not null and public.has_permission(p_org,'financeiro.view')
 and f.kind='sent' and f.status in ('asking','doubt','no_entry','rehearsed')
 and coalesce(f.reason,'') not in ('duplicate_pix','returned','returned_after_settle','payout_conflict','ambiguous_payee')
$$;
revoke all on function public.fin_pix_purposes(uuid,uuid[]) from public,anon;
grant execute on function public.fin_pix_purposes(uuid,uuid[]) to authenticated;

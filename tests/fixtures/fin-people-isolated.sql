-- Disposable, empty PostgreSQL only. Synthetic contracts. Run with psql -X -v ON_ERROR_STOP=1 -f tests/fixtures/fin-people-isolated.sql
create schema auth; create schema private;
create role anon; create role authenticated;
create table auth.users(id uuid primary key);
create function auth.uid() returns uuid language sql as $$ select '00000000-0000-4000-8000-000000000001'::uuid $$;
insert into auth.users values(auth.uid());
create function public.has_permission(uuid,text) returns boolean language sql as $$ select $1=auth.uid() $$;
create function private.is_valid_cpf(text) returns boolean language sql as $$ select false $$;
create function private.is_valid_cnpj(text) returns boolean language sql as $$ select $1='11222333000181' $$;
create table public.organizations(id uuid primary key);
insert into public.organizations values(auth.uid()),(gen_random_uuid());
create table public.commercial_sellers(id uuid, organization_id uuid, name text,tax_id text,is_active boolean,unique(organization_id,id));
create table public.seller_bank_accounts(organization_id uuid,seller_id uuid,holder_name text,holder_document text,pix_key text,pix_key_type text,removed_at timestamptz,is_primary boolean);
create table public.fin_payment_proofs(id uuid,organization_id uuid,kind text,status text,reason text,entry_id uuid,amount numeric,paid_on date,payee_key text,cnpj text,message_id text,created_at timestamptz,resolved_at timestamptz);
create table public.fin_proof_settings(organization_id uuid,bank_account_id uuid,mode text,start_on date);
create table public.fin_payee_links(organization_id uuid,is_active boolean,cnpj text,payee_key text,counterpart_key text);
create table public.fin_entries(id uuid,organization_id uuid,account_id uuid,direction text,source text,source_ref uuid,status text,settled_on date,amount numeric,bank_account_id uuid,due_on date,counterpart text,interest numeric,discount numeric);
create table public.fin_chart_accounts(id uuid,organization_id uuid,system_key text,kind text default 'expense');
create table public.fin_entry_events(entry_id uuid,kind text,created_at timestamptz);
create table public.payout_accounts(id uuid,organization_id uuid,seller_id uuid);
create table public.payouts(id uuid,organization_id uuid,account_id uuid,amount numeric,paid_on date,status text,cancelled_at timestamptz,reversed_at timestamptz);
create or replace function private.fin_clean_name(p text)
returns text language sql immutable set search_path to '' as $$
  select btrim(regexp_replace(regexp_replace(coalesce(p, ''),
    '(?<![0-9*])[0-9*]{3}\.?[0-9]{3}\.?[0-9]{3}-?[0-9*]{2}(?![0-9*])', ' ', 'g'), '\s+', ' ', 'g'), ' -')
$$;
create or replace function private.fin_norm_name(p text)
returns text language sql immutable set search_path to '' as $$
  select btrim(regexp_replace(
    upper(regexp_replace(normalize(private.fin_clean_name(p), NFD), '[̀-ͯ]', '', 'g')),
    '[^A-Z0-9]+', ' ', 'g'))
$$;
\ir ../../supabase/migrations/20261219173000_fin_people_v1.sql
\ir ../security/fin-people-contract.sql
do $test$
declare
 o uuid:=auth.uid(); s uuid:=gen_random_uuid(); b uuid:=gen_random_uuid();
 p uuid; v timestamptz; k uuid; reason1 text; r uuid:=gen_random_uuid();
begin
 insert into public.commercial_sellers values(s,o,'Vendedor teste',null,true);
 insert into public.fin_proof_settings values(o,b,'live',current_date-10);
 insert into public.seller_bank_accounts values(o,s,null,null,'main','email',null,true),
 (o,s,'Outra empresa','11222333000181','secondary','email',null,false);
 insert into public.payout_accounts values(s,o,s);
 insert into public.payouts values(r,o,s,50,current_date,'paid',null,null);
 insert into public.fin_entries(id,organization_id,direction,source,source_ref,status,settled_on,amount,bank_account_id)
 values(gen_random_uuid(),o,'out','payout',r,'settled',current_date,50,b);
 select reason into reason1 from private.fin_proof_decide(o,'x','OUTRA EMPRESA','11222333000181',50,current_date,'[]');
 assert reason1='paid_payout_candidate',coalesce(reason1,'no match');
 update public.payouts set reversed_at=now();
 select reason into reason1 from private.fin_proof_decide(o,'x','OUTRA EMPRESA',null,50,current_date,'[]');
 assert reason1='payout_conflict';
 update public.seller_bank_accounts set removed_at=now() where not is_primary;
 assert not exists(select 1 from private.fin_recipient_matches(o,'OUTRA EMPRESA',null));
 p:=public.fin_person_save(o,jsonb_build_object('operation','profile','roles',array['seller','employee','supplier','client'],'name','Teste','seller',s));
 for i in 1..3 loop
  select updated_at into v from public.fin_people where id=p;
  perform public.fin_person_save(o,jsonb_build_object('operation','add','person',p,'version',v,'purpose',case when i<3 then 'supplier' else 'employee' end,'pix','key'||i,'holder','Outro','document','11222333000181'));
 end loop;
 assert (select count(*)=2 from public.fin_person_accounts where is_primary);
 select id into k from public.fin_person_accounts where pix_key='key2';
 select updated_at into v from public.fin_people where id=p;
 perform public.fin_person_save(o,jsonb_build_object('operation','primary','person',p,'version',v,'account',k));
 assert (select is_primary from public.fin_person_accounts where id=k);
 assert (select count(*)=2 from public.fin_person_accounts where is_primary);
 assert not exists(select 1 from private.fin_recipient_matches(gen_random_uuid(),'OUTRO',null));
 assert not exists(select 1 from private.fin_recipient_matches(o,'OUTRO','99888777000100'));
 begin
 perform public.fin_person_save(gen_random_uuid(),'{}');
 raise exception 'cross tenant';
 exception when others then if sqlerrm<>'not_authorized' then raise; end if; end;
 insert into public.fin_payment_proofs(id,organization_id,kind,status,payee_key) values(b,o,'sent','asking','OUTRO');
 assert (select count(*)=1 from public.fin_person_hints(o,array[b]));
 assert not exists(select 1 from public.fin_person_hints(gen_random_uuid(),array[b]));
 select reason into reason1 from private.fin_proof_decide(o,'xx','OUTRO',null,33,current_date,'[]');
 assert reason1='registered_recipient';
 begin
 perform public.fin_person_save(o,jsonb_build_object('operation','retire','person',p,'version',v,'account',k));
 raise exception 'concurrent edit accepted';
 exception when others then if sqlerrm<>'stale_person' then raise; end if; end;
 insert into public.fin_payee_links values(o,true,null,'NORMAL','NORMAL');
 insert into public.fin_chart_accounts values(s,o,null);
 insert into public.fin_entries(id,organization_id,account_id,direction,source,status,due_on,amount,counterpart)
 values(b,o,s,'out','manual','open',current_date,25,'Normal');
 assert (select outcome='settle' from private.fin_proof_decide(o,'xyz','NORMAL',null,25,current_date,'[]'));
 assert (select outcome='ignored' from private.fin_proof_decide(o,'xyz','UNKNOWN',null,25,current_date,'[]'));
 update public.payouts set reversed_at=null;
 select reason into reason1 from private.fin_proof_decide(o,'role','OUTRO',null,50,current_date,'[]');
 assert reason1='registered_recipient','a payroll or supplier account is not a seller account';
 insert into public.commercial_sellers values(gen_random_uuid(),o,'Vendedor teste',null,true);
 select reason into reason1 from private.fin_proof_decide(o,'shared','VENDEDOR TESTE',null,50,current_date,'[]');
 assert reason1='ambiguous_payee';
 insert into public.fin_payment_proofs(organization_id,message_id,kind,amount,paid_on,payee_key) values(o,'dup1','sent',50,current_date,'OUTRO');
 select reason into reason1 from private.fin_proof_decide(o,'dup2','OUTRO',null,50,current_date,'[]');
 assert reason1='duplicate_pix';
 raise notice 'PASS_PEOPLE';
end $test$;
select 'PASS_PEOPLE';
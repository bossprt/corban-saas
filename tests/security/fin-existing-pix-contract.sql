-- Synthetic payout, fixture identity only. No network or provider calls.
do $test$
declare
 o uuid:='00000000-0000-0000-0000-000000000001';
 b uuid:='00000000-0000-0000-0000-000000000004';
 mid uuid; linked uuid; res jsonb; r jsonb;
begin
 if current_setting('test.vigia_fixture',true) is distinct from 'synthetic' then raise exception 'isolated fixture required'; end if;
 select id into strict linked from fin_entries where organization_id=o and source='payout';
 r:=jsonb_build_object('message_id','p1','kind','sent','payee_name','Outra empresa','cnpj','11222333000181',
   'amount','1850.00','paid_on',current_date,'received_at',now());
 assert not exists(select 1 from private.fin_existing_pix(gen_random_uuid(),'x','OUTRA EMPRESA','11222333000181',1850,current_date,'[]'));
 assert (select reason='possible_payment' from private.fin_existing_pix(o,'x','OUTRA EMPRESA',null,1850,current_date,'[]'));
 assert (select reason='payment_conflict' from private.fin_existing_pix(o,'x','OUTRO FAVORECIDO','99888777000100',1850,current_date,'[]'));
 assert (select reason='payment_conflict' from private.fin_existing_pix(o,'x','OUTRA EMPRESA','11222333000181',1850,current_date,jsonb_build_array(r||'{"payee_key":"OUTRO","cnpj":null}')));
 update payouts set reversed_at=now();
 assert (select reason='payout_conflict' from private.fin_existing_pix(o,'x','OUTRA EMPRESA','11222333000181',1850,current_date,'[]'));
 update payouts set reversed_at=null;
 update fin_entries set bank_account_id=null;
 assert (select entry_id is null from private.fin_existing_pix(o,'x','OUTRA EMPRESA','11222333000181',1850,current_date,'[]'));
 update fin_entries set bank_account_id=b;
 assert (select reason='returned' from private.fin_existing_pix(o,'x','OUTRA EMPRESA','11222333000181',1850,current_date,jsonb_build_array(r||'{"kind":"returned","payee_key":"OUTRA EMPRESA"}')));
 update fin_proof_settings set mode='rehearsal',start_on=null;
 res:=public.api_ingest_payment_proofs('test',jsonb_build_object('proofs',jsonb_build_array(r)));
 assert res->'questions'='[]' and res#>'{notice,items}'='[]' and res#>>'{results,0,status}'='received',res::text;
 assert not exists(select from fin_payment_proofs);
 update fin_proof_settings set mode='live',start_on=current_date-1;
 res:=public.api_ingest_payment_proofs('test',jsonb_build_object('proofs',jsonb_build_array(r)));
 assert res->'questions'='[]' and res#>'{notice,items}'='[]',res::text;
 assert (select status='settled' and entry_id=linked and reason='existing_payment' from fin_payment_proofs where message_id='p1');
 res:=public.api_ingest_payment_proofs('test',jsonb_build_object('proofs',jsonb_build_array(r)));
 assert res#>>'{results,0,status}'='duplicate';
 assert (select count(*)=1 from fin_entries);
 insert into fin_payee_links values(o,true,'11222333000181','LOJA','LOJA');
 -- A legacy manual recipient with an independent identity
 update seller_bank_accounts set removed_at=now();
 insert into fin_entries(organization_id,direction,source,status,amount,interest,discount,settled_on,bank_account_id,counterpart)
 values(o,'out','manual','settled',90,15,5,current_date,b,'Loja') returning id into mid;
 r:=r||'{"message_id":"m1","payee_name":"Loja","amount":"100.00"}';
 res:=public.api_ingest_payment_proofs('test',jsonb_build_object('proofs',jsonb_build_array(r)));
 assert (select entry_id=mid and reason='existing_payment' from fin_payment_proofs where message_id='m1'),res::text;
 assert res->'questions'='[]' and res#>'{notice,items}'='[]';
 assert (select count(*)=2 from fin_entries);
 -- A queued question, then the same payment is entered from another screen.
 insert into fin_payment_proofs(organization_id,message_id,kind,status,reason,ask_step,amount,paid_on,payee_name,payee_key,cnpj)
 values(o,'late','sent','asking','no_entry','company',75,current_date,'Loja','LOJA','11222333000181') returning id into mid;
 insert into fin_entries(organization_id,direction,source,status,amount,interest,discount,settled_on,bank_account_id,counterpart)
 values(o,'out','manual','settled',75,0,0,current_date,b,'Loja');
 update fin_proof_settings set mode='rehearsal',start_on=null;
 res:=public.api_ingest_payment_proofs('test',jsonb_build_object('proofs',jsonb_build_array(r)));
 assert res->'questions'='[]',res::text;
 assert (select status='asking' and entry_id is null from fin_payment_proofs where id=mid);
 update fin_proof_settings set mode='live',start_on=current_date-1;
 begin
   perform public.fin_approve_proof(mid,linked);
   raise exception 'unprotected approval';
 exception when others then
   if sqlerrm<>'fin_proof_not_pending' then raise; end if;
 end;
 res:=public.api_answer_proof('12345',mid,'company',null,null,null);
 assert res->>'result'='gone',res::text;
 assert (select status='settled' and ask_step is null and entry_id is not null from fin_payment_proofs where id=mid);
 r:=r||'{"message_id":"m2","amount":"75.00"}';
 res:=public.api_ingest_payment_proofs('test',jsonb_build_object('proofs',jsonb_build_array(r)));
 assert (select status='doubt' and reason='duplicate_pix' and entry_id is null from fin_payment_proofs where message_id='m2'),res::text;
 assert (select count(*)=3 from fin_entries);
 r:=r||'{"message_id":"m3","amount":"32.00","payee_name":"Novo","cnpj":null}';
 res:=public.api_ingest_payment_proofs('test',jsonb_build_object('proofs',jsonb_build_array(r)));
 assert jsonb_array_length(res->'questions')=1,res::text;
 assert (select count(*)=3 from fin_entries);
end $test$;

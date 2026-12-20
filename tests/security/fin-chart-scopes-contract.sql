-- Empty synthetic database only. Transaction always rolled back.
begin;
do $$
declare o uuid:=gen_random_uuid(); other_org uuid:=gen_random_uuid(); bank uuid:=gen_random_uuid(); ac uuid;
begin
 if current_setting('test.vigia_fixture',true) is distinct from 'synthetic' then raise exception 'fixture required'; end if;
 insert into organizations(id) values(o),(other_org);
 insert into fin_bank_accounts(id,organization_id,is_active,opening_on,opening_balance) values(bank,o,true,'2026-01-01',1000);
 perform public.fin_enable_detail(o);
 perform public.fin_enable_detail(o);
 assert (select count(*)=7 from fin_chart_accounts where organization_id=o);
 assert not exists(select 1 from fin_chart_accounts where organization_id=other_org);
 assert not has_function_privilege('anon','public.fin_enable_detail(uuid)','EXECUTE');
 assert not has_table_privilege('authenticated','private.fin_pix_purpose_rules','SELECT');
 insert into fin_chart_accounts(organization_id,code,kind,name) values(other_org,'4.1.3','expense','Custom');
 begin
   perform public.fin_enable_detail(other_org);
   raise exception 'expected collision';
 exception when others then if sqlerrm<>'fin_account_code_exists' then raise; end if; end;
 assert (select count(*)=1 from fin_chart_accounts where organization_id=other_org);
 insert into fin_entries(organization_id,direction,source,account_id,status,amount,interest,discount,settled_on,competence_on,due_on,bank_account_id)
 select o,'out','manual',id,'settled',case system_key when 'owner_personal' then 250 when 'invested_capital' then 100 else 135 end,0,0,
 '2026-12-16','2026-12-16','2026-12-16',bank from fin_chart_accounts
 where organization_id=o and system_key in ('owner_personal','invested_capital','team_benefit');
 assert (select sum(total)=-135 from fin_income_statement(o,'2026-12-01','2026-12-31'));
 assert (select realized_out=485 from fin_cash_flow(o,'2026-12-01','2026-12-31'));
 assert (select opening=515 from fin_cash_flow_opening(o,'2027-01-01'));
 perform set_config('test.actor',gen_random_uuid()::text,true);
 begin
   perform public.fin_enable_detail(o);
   raise exception 'unauthorized access';
 exception when others then if sqlerrm<>'not_authorized' then raise; end if; end;
end $$;
rollback;

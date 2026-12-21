-- Isolated fixtures only. Run with fin-chart-scopes-contract setup.
begin;
do $$
declare o uuid:=gen_random_uuid(); other_org uuid:=gen_random_uuid(); bank uuid:=gen_random_uuid();
begin
 if current_setting('test.vigia_fixture',true) is distinct from 'synthetic' then raise exception 'fixture required'; end if;
 insert into organizations(id) values(o),(other_org);
 insert into fin_bank_accounts(id,organization_id,is_active,opening_on,opening_balance) values(bank,o,true,'2026-01-01',10000);
 insert into fin_chart_accounts(organization_id,code,kind,name,system_key) values
 (o,'7.3','transfer','Settlement','settlement_balance'),(other_org,'7.3','transfer','Unrelated',null),
 (o,'7.4','transfer','Internal',null),(o,'4.9','expense','Other',null);
 insert into fin_entries(organization_id,direction,source,account_id,status,amount,interest,discount,settled_on,competence_on,due_on,bank_account_id)
 select a.organization_id,'out','manual',a.id,t.st,t.v,0,0,case when t.st='settled' then date '2026-12-17' end,'2026-12-17','2026-12-17',
 case when a.organization_id=o and t.st='settled' then bank end
 from fin_chart_accounts a cross join (values ('settled',1836.64),('settled',5819.52),('open',25),('cancelled',50)) t(st,v)
 where a.organization_id in(o,other_org) and a.code='7.3';
 insert into fin_entries(organization_id,direction,source,account_id,status,amount,interest,discount,settled_on,competence_on,due_on)
 select o,'out','manual',id,'settled',100,0,0,'2026-12-17','2026-12-17','2026-12-17' from fin_chart_accounts where organization_id=o and code in ('7.4','4.9');
 assert (select realized_out=7756.16 and forecast_out=25 from fin_cash_flow(o,'2026-12-01','2026-12-31'));
 assert (select realized_out=0 and forecast_out=0 from fin_cash_flow(other_org,'2026-12-01','2026-12-31'));
 assert (select realized_out=0 from fin_cash_flow(o,'2026-12-01','2026-12-31',gen_random_uuid()));
 assert (select sum(total)=-100 from fin_income_statement(o,'2026-12-01','2026-12-31'));
 assert (select overdue_out=25 and opening=2343.84 from fin_cash_flow_opening(o,'2027-01-01'));
 assert (select overdue_out=0 from fin_cash_flow_opening(other_org,'2027-01-01'));
end $$;
rollback;

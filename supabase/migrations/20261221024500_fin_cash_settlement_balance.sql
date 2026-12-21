-- Opt-in per account. A matching chart code alone never changes the report.
-- Settled opening balances already include all bank movements.
CREATE OR REPLACE FUNCTION public.fin_cash_flow_opening(p_org uuid, p_from date, p_branch uuid DEFAULT NULL::uuid)
 RETURNS TABLE(opening numeric, overdue_in numeric, overdue_out numeric)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
 SET "TimeZone" TO 'America/Sao_Paulo'
AS $function$
begin
  if auth.uid() is null or not public.has_permission(p_org, 'financeiro.view') then raise exception 'not_authorized'; end if;
  return query
    select
      case when p_branch is null then
        coalesce((select sum(k.opening_balance) from public.fin_bank_accounts k where k.organization_id = p_org), 0)
        + coalesce((select sum(case when e.direction = 'in' then e.amount + e.interest - e.discount else -(e.amount + e.interest - e.discount) end)
                    from public.fin_entries e join public.fin_bank_accounts k on k.id = e.bank_account_id
                    where e.organization_id = p_org and e.status = 'settled' and e.settled_on >= k.opening_on and e.settled_on < p_from), 0)
      end,
      coalesce(sum(x.amount) filter (where x.direction = 'in'), 0),
      coalesce(sum(x.amount) filter (where x.direction = 'out'), 0)
    from public.fin_entries x join public.fin_chart_accounts a on a.id = x.account_id
    where x.organization_id = p_org and x.status = 'open' and (a.kind <> 'transfer' or a.system_key in ('owner_personal','invested_capital','settlement_balance')) and x.due_on < p_from
      and (p_branch is null or x.branch_id = p_branch);
end
$function$
;

CREATE OR REPLACE FUNCTION public.fin_cash_flow(p_org uuid, p_from date, p_to date, p_branch uuid DEFAULT NULL::uuid)
 RETURNS TABLE(month date, realized_in numeric, realized_out numeric, forecast_in numeric, forecast_out numeric)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
 SET "TimeZone" TO 'America/Sao_Paulo'
AS $function$
begin
  if auth.uid() is null or not public.has_permission(p_org, 'financeiro.view') then raise exception 'not_authorized'; end if;
  return query
    with m as (select generate_series(date_trunc('month', p_from)::date, date_trunc('month', p_to)::date, interval '1 month')::date as month),
    e as (
      select date_trunc('month', coalesce(x.settled_on, x.due_on))::date as month, x.direction, x.status, x.amount + x.interest - x.discount as amount
      from public.fin_entries x join public.fin_chart_accounts a on a.id = x.account_id
      where x.organization_id = p_org and x.status <> 'cancelled' and (a.kind <> 'transfer' or a.system_key in ('owner_personal','invested_capital','settlement_balance'))
        and coalesce(x.settled_on, x.due_on) between p_from and p_to and (p_branch is null or x.branch_id = p_branch)
    )
    select m.month,
           coalesce(sum(e.amount) filter (where e.status = 'settled' and e.direction = 'in'), 0),
           coalesce(sum(e.amount) filter (where e.status = 'settled' and e.direction = 'out'), 0),
           coalesce(sum(e.amount) filter (where e.status = 'open' and e.direction = 'in'), 0),
           coalesce(sum(e.amount) filter (where e.status = 'open' and e.direction = 'out'), 0)
    from m left join e on e.month = m.month
    group by m.month order by m.month;
end
$function$
;

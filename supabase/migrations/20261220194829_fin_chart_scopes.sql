-- Explicit opt-in per organization. Never move an existing posting or reuse a custom code.
create or replace function public.fin_enable_detail(p_org uuid)
returns void language plpgsql security definer set search_path='' as $$
declare r record;
begin
 if auth.uid() is null or not coalesce(public.has_permission(p_org,'financeiro.edit'),false) then raise exception 'not_authorized'; end if;
 perform pg_advisory_xact_lock(hashtextextended('fin_details:'||p_org::text,0));
 perform private.fin_ensure_chart(p_org);
 for r in select * from (values
   ('4.1.1','Salários e adiantamentos','expense','team_salary'),
   ('4.1.2','13º salário','expense','team_thirteenth'),
   ('4.1.3','Vale-transporte e refeição','expense','team_benefit'),
   ('4.1.4','Bônus da equipe','expense','team_bonus'),
   ('4.1.5','Encargos da folha','expense','team_charges'),
   ('7.1','Movimentação pessoal do sócio','transfer','owner_personal'),
   ('7.2','Aplicação e resgate de capital','transfer','invested_capital')
 ) t(code,name,kind,sys) loop
  if exists(select 1 from public.fin_chart_accounts a where a.organization_id=p_org and a.system_key=r.sys) then continue; end if;
  if exists(select 1 from public.fin_chart_accounts a where a.organization_id=p_org and
      (a.code=r.code or lower(btrim(a.name))=lower(r.name))) then raise exception 'fin_account_code_exists'; end if;
  insert into public.fin_chart_accounts(organization_id,code,name,kind,is_group,system_key)
  values(p_org,r.code,r.name,r.kind,false,r.sys);
 end loop;
end
$$;
revoke all on function public.fin_enable_detail(uuid) from public,anon;
grant execute on function public.fin_enable_detail(uuid) to authenticated;

-- These movements affect bank balances, including the annual opening, but never operating income.
create or replace function public.fin_cash_flow(p_org uuid, p_from date, p_to date, p_branch uuid default null)
returns table (month date, realized_in numeric, realized_out numeric, forecast_in numeric, forecast_out numeric)
language plpgsql
stable
security definer
set search_path to ''
set timezone to 'America/Sao_Paulo'
as $$
begin
  if auth.uid() is null or not public.has_permission(p_org, 'financeiro.view') then raise exception 'not_authorized'; end if;
  return query
    with m as (select generate_series(date_trunc('month', p_from)::date, date_trunc('month', p_to)::date, interval '1 month')::date as month),
    e as (
      select date_trunc('month', coalesce(x.settled_on, x.due_on))::date as month, x.direction, x.status, x.amount + x.interest - x.discount as amount
      from public.fin_entries x join public.fin_chart_accounts a on a.id = x.account_id
      where x.organization_id = p_org and x.status <> 'cancelled' and (a.kind <> 'transfer' or a.system_key in ('owner_personal','invested_capital'))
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
$$;
create or replace function public.fin_cash_flow_opening(p_org uuid, p_from date, p_branch uuid default null)
returns table (opening numeric, overdue_in numeric, overdue_out numeric)
language plpgsql
stable
security definer
set search_path to ''
set timezone to 'America/Sao_Paulo'
as $$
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
    where x.organization_id = p_org and x.status = 'open' and (a.kind <> 'transfer' or a.system_key in ('owner_personal','invested_capital')) and x.due_on < p_from
      and (p_branch is null or x.branch_id = p_branch);
end
$$;
create or replace function private.fin_proof_bills(p_proof uuid)
returns uuid[] language sql stable security definer set search_path to '' as $$
  select coalesce(array_agg(x.id order by x.due_on, x.id), '{}') from (
    select e.id, e.due_on from public.fin_payment_proofs f
    join public.fin_entries e on e.organization_id = f.organization_id and e.amount = f.amount
    join public.fin_chart_accounts a on a.organization_id = e.organization_id and a.id = e.account_id
    where f.id = p_proof and e.direction = 'out' and e.source = 'manual' and e.status = 'open' and a.system_key is distinct from 'payout' and a.kind <> 'transfer'
      and (not private.fin_proof_known(f.organization_id, f.payee_key, f.cnpj)
           or exists (select 1 from public.fin_payee_links l where l.organization_id = f.organization_id and l.is_active
                      and (l.cnpj = f.cnpj or (l.payee_key = f.payee_key and (l.cnpj is null or f.cnpj is null)))
                      and l.counterpart_key = private.fin_norm_name(e.counterpart)))
    order by e.due_on, e.id limit 6
  ) x
$$;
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
     or exists(select 1 from public.fin_chart_accounts c where c.organization_id=e.organization_id and c.id=e.account_id and c.kind='transfer') or e.source <> 'manual' or e.amount <> f.amount or f.paid_on > current_date then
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

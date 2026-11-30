-- Bônus baixado antes do À vista cheio (revisão independente do Codex, 29/11/2026; correção aprovada pelo dono).
--
-- Since 13/11/2026 (ADR-0073) the Bônus is received apart, and an à vista line with the full amount (à vista + Bônus,
-- both reports imported together) is still accepted. The order Bônus first, then the full à vista, was not checked:
-- the full à vista matched as 'ok' and the Bônus counted twice (revenue and the seller credit). Now, when the Bônus of
-- the contract is already received (confirmed), an à vista line with the full amount is 'duplicate' and is not posted
-- (a draft holds one report kind, so no earlier line of the same draft can be a Bônus). Confirming re-matches every
-- line first, so a Bônus confirmed after the à vista import still turns the line into 'duplicate'. The plain à vista amount (without the Bônus) is accepted as before.
-- The other order (full à vista first, Bônus after) was already 'duplicate' (contract_bonus_in_upfront).
-- Production had no contract in this situation when this was written (read-only check, 29/11/2026).
-- Chargebacks above what was received stay 'divergent' and confirmable (owner decision, 29/11/2026).
-- Contract: tests/security/bonus-before-full-upfront-contract.sql

create or replace function private.match_receipt_line(p_line_id uuid)
returns void
language plpgsql
security definer
set search_path to ''
as $function$
declare
  l public.receipt_lines%rowtype;
  rep public.receipt_reports%rowtype;
  v_proposal uuid;
  v_count int;
  v_calc public.proposal_commission_calcs%rowtype;
  v_component text;
  v_inst int;
  v_expected numeric;
  v_full numeric;
  v_status text;
begin
  select * into l from public.receipt_lines where id = p_line_id for update;
  select * into rep from public.receipt_reports where id = l.report_id;
  if l.status = 'ignored' then return; end if;

  -- Proposal: kept when linked by hand, else by ADE within the routes of the paying source.
  if l.matched_by = 'manual' and l.proposal_id is not null then
    v_proposal := l.proposal_id; v_count := 1;
  else
    select count(*), min(p.id::text)::uuid into v_count, v_proposal
    from public.proposals_v2 p
    join public.product_table_versions v on v.id = p.product_table_version_id
    join public.product_tables t on t.id = v.product_table_id
    join public.organization_product_routes r on r.id = t.route_id
    where p.organization_id = l.organization_id
      and (case rep.source_kind when 'bank' then r.org_bank_id = rep.source_id else r.org_provider_id = rep.source_id end)
      and (private.norm_ade(p.external_proposal_id) = private.norm_ade(l.ade)
           or exists (select 1 from public.proposal_external_identities e
                      where e.organization_id = p.organization_id and e.proposal_id = p.id and private.norm_ade(e.external_proposal_number) = private.norm_ade(l.ade)));
  end if;

  if v_count = 0 then
    v_status := 'not_found'; v_proposal := null;
  elsif v_count > 1 then
    v_status := 'ambiguous'; v_proposal := null;
  else
    select * into v_calc from public.proposal_commission_calcs c where c.proposal_id = v_proposal and c.status = 'active';
    if rep.report_kind = 'chargeback' then
      v_component := null;
      select coalesce(sum(case when x.entry_kind = 'receipt' then x.amount else -x.amount end), 0) into v_expected
      from public.commission_receipts x where x.proposal_id = v_proposal;
      -- Chargebacks already on earlier lines of this draft also consume what was received.
      v_expected := v_expected - coalesce((select sum(o.amount) from public.receipt_lines o
                                           where o.report_id = l.report_id and o.row_number < l.row_number and o.proposal_id = v_proposal and o.status in ('ok','divergent')), 0);
      v_status := case when l.amount <= v_expected then 'ok' else 'divergent' end;
    elsif v_calc.id is null then
      v_status := 'no_calc';
    elsif rep.report_kind = 'upfront' then
      -- The Gratificação (03/11/2026) and the Bônus (13/11/2026) are paid apart: the à vista receipt expects the other
      -- non-deferred components.
      v_component := 'upfront';
      select sum(x.amount) into v_expected from public.proposal_commission_lines x
      where x.calc_id = v_calc.id and x.part = 'upfront' and x.line_kind = 'received'
        and x.component_key <> 'gratification' and x.component_key not in ('bonus_1', 'bonus_2', 'bonus_3');
      -- Both reports imported together as one à vista (the screen sums the files per contract): the à vista with the
      -- Bônus is also accepted, and then the Bônus counts as received with it.
      select sum(x.amount) into v_full from public.proposal_commission_lines x
      where x.calc_id = v_calc.id and x.part = 'upfront' and x.line_kind = 'received' and x.component_key <> 'gratification';
      if v_expected is null then v_status := 'no_calc'; end if;
    elsif rep.report_kind = 'bonus' then
      v_component := 'bonus';
      select sum(x.amount * x.multiplier) into v_expected from public.proposal_commission_lines x
      where x.calc_id = v_calc.id and x.line_kind = 'received' and x.component_key in ('bonus_1', 'bonus_2', 'bonus_3');
      if coalesce(v_expected, 0) = 0 then v_status := 'no_calc'; end if;
    elsif rep.report_kind = 'gratification' then
      v_component := 'gratification';
      select sum(x.amount * x.multiplier) into v_expected from public.proposal_commission_lines x
      where x.calc_id = v_calc.id and x.line_kind = 'received' and x.component_key = 'gratification';
      if coalesce(v_expected, 0) = 0 then v_status := 'no_calc'; end if;
    else
      v_component := 'deferred';
      if not exists (select 1 from public.proposal_commission_lines x where x.calc_id = v_calc.id and x.part like 'deferred%') or coalesce(v_calc.installments, 0) < 1 then
        v_status := 'no_calc';
      else
        -- Installment given by the report, or the next one not yet received (ledger or earlier lines of this draft).
        v_inst := coalesce(l.installment_number, (
          select min(n) from generate_series(1, v_calc.installments) n
          where not exists (select 1 from public.commission_receipts x where x.proposal_id = v_proposal and x.entry_kind = 'receipt' and x.component_key = 'deferred' and x.installment_number = n)
            and not exists (select 1 from public.receipt_lines o where o.report_id = l.report_id and o.row_number < l.row_number and o.proposal_id = v_proposal
                            and o.component_key = 'deferred' and o.assigned_installment = n and o.status in ('ok','divergent'))));
        if v_inst is null or v_inst < 1 or v_inst > v_calc.installments then
          v_status := 'installment_invalid';
        else
          select x.amount into v_expected from public.proposal_commission_lines x
          where x.calc_id = v_calc.id and x.line_kind = 'received'
            and x.part = case when v_inst = v_calc.installments then 'deferred_last' else 'deferred_standard' end;
        end if;
      end if;
    end if;

    if v_status is null then
      if exists (select 1 from public.commission_receipts x where x.proposal_id = v_proposal and x.entry_kind = 'receipt'
                 and x.component_key = v_component and coalesce(x.installment_number, 0) = coalesce(v_inst, 0))
         or exists (select 1 from public.receipt_lines o where o.report_id = l.report_id and o.row_number < l.row_number and o.proposal_id = v_proposal
                    and o.component_key = v_component and coalesce(o.assigned_installment, 0) = coalesce(v_inst, 0) and o.status in ('ok','divergent')) then
        v_status := 'duplicate';
      else
        if v_component = 'bonus' and private.contract_bonus_in_upfront(v_proposal) then
          v_status := 'duplicate';
        elsif v_component = 'upfront' and l.amount <> v_expected and v_full > v_expected and l.amount = v_full then
          -- The full à vista carries the Bônus: a duplicate when the Bônus of the contract is already received.
          if exists (select 1 from public.commission_receipts x where x.proposal_id = v_proposal and x.entry_kind = 'receipt'
                     and x.component_key = 'bonus') then
            v_status := 'duplicate';
          else
            v_status := 'ok';
          end if;
          v_expected := v_full;
        else
          v_status := case when l.amount = v_expected then 'ok' else 'divergent' end;
        end if;
      end if;
    end if;
  end if;

  update public.receipt_lines
  set proposal_id = v_proposal,
      matched_by = case when v_proposal is null then null when l.matched_by = 'manual' then 'manual' else 'auto' end,
      component_key = v_component, assigned_installment = v_inst, calc_id = v_calc.id,
      expected_amount = v_expected, status = v_status
  where id = l.id;
end
$function$;

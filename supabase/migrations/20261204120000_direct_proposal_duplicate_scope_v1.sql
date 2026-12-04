-- create_direct_proposal: a bank + ADE that already exists is handed back only to a caller who may see that contract.
-- Before, the existing contract's id came back to anyone allowed to create (and the screen opened it), even when it
-- belonged to another seller out of the caller's scope. Now such a caller gets 'proposal_already_exists' (the same
-- refusal as the broker portal), with no id; nothing is created. Saying "it exists" cannot be avoided: the number is
-- unique per bank. Only the duplicate branch changes; the rest of the function is as in 20261001172732.
-- The 10-argument overload only forwards to this one, so it follows.

create or replace function public.create_direct_proposal(p_org uuid, p_customer_id uuid, p_table_version_id uuid, p_seller_id uuid, p_requested_amount numeric, p_released_amount numeric, p_installment_amount numeric, p_term integer, p_ade text, p_stage text, p_contract_type_id uuid, p_details jsonb DEFAULT NULL::jsonb)
 RETURNS TABLE(proposal_id uuid, duplicate boolean)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_client public.clients%rowtype;
  v_bank_key text;
  v_bank_name text;
  v_table_name text;
  v_ade text := nullif(btrim(coalesce(p_ade, '')), '');
  v_existing uuid;
  v_id uuid;
  v_stage uuid;
  v_sla integer;
  d record;
begin
  if auth.uid() is null or not public.is_active_organization_member(p_org) then raise exception 'not_authorized'; end if;
  if not public.has_permission(p_org, 'propostas.create') then raise exception 'not_authorized'; end if;
  if p_stage not in ('digitization_queue','submitted') then raise exception 'invalid_stage'; end if;
  if p_stage = 'submitted' and v_ade is null then raise exception 'ade_required'; end if;
  if v_ade is not null and (length(v_ade) > 60 or v_ade !~ '^[A-Za-z0-9./-]+$') then raise exception 'invalid_ade'; end if;
  if coalesce(p_requested_amount, 0) < 0 or coalesce(p_released_amount, 0) < 0 or coalesce(p_installment_amount, 0) < 0 then raise exception 'invalid_amount'; end if;
  if p_released_amount is null and p_requested_amount is null then raise exception 'amount_required'; end if;
  if p_term is not null and (p_term < 1 or p_term > 420) then raise exception 'invalid_term'; end if;

  select * into v_client from public.clients c where c.organization_id = p_org and c.id = p_customer_id and c.deleted_at is null;
  if not found or not private.can_see_client_row(p_org, v_client.id, v_client.owner_user_id) then raise exception 'client_not_found'; end if;
  if p_seller_id is not null and not exists (select 1 from public.commercial_sellers s where s.organization_id = p_org and s.id = p_seller_id and s.is_active) then
    raise exception 'seller_not_found';
  end if;

  select coalesce(ob.tech_key, ob.name), ob.name, t.name into v_bank_key, v_bank_name, v_table_name
  from public.product_table_versions v
  join public.product_tables t on t.id = v.product_table_id and t.organization_id = v.organization_id
  join public.organization_product_routes r on r.id = t.route_id and r.organization_id = t.organization_id
  left join public.organization_banks ob on ob.id = r.org_bank_id and ob.organization_id = r.organization_id
  where v.organization_id = p_org and v.id = p_table_version_id and v.status = 'published';
  if v_bank_key is null then raise exception 'table_not_found'; end if;
  perform private.check_contract_type_in_version(p_org, p_table_version_id, p_contract_type_id);
  select * into d from private.contract_origin_details(p_details);

  -- Same bank + ADE: the proposal already exists.
  if v_ade is not null then
    perform pg_advisory_xact_lock(hashtext(p_org::text || ':' || lower(v_bank_key) || ':' || v_ade));
    select e.proposal_id into v_existing from public.proposal_external_identities e
    where e.organization_id = p_org and lower(e.institution_key) = lower(v_bank_key) and e.external_proposal_number = v_ade;
    if v_existing is not null then
      -- Handed back only to whoever may see it; anyone else learns nothing more than "it exists".
      if exists (select 1 from public.proposals_v2 x where x.id = v_existing and x.organization_id = p_org
                 and private.can_see_proposal_row(x.organization_id, x.seller_id, x.created_by)) then
        return query select v_existing, true; return;
      end if;
      raise exception 'proposal_already_exists';
    end if;
  end if;

  perform set_config('corban.proposal_rpc', 'on', true);
  insert into public.proposals_v2 (organization_id, customer_id, simulation_id, product_table_version_id, status, external_proposal_id,
                                   requested_amount, released_amount, installment_amount, term, customer_snapshot, commercial_snapshot, seller_id, created_by, contract_type_id,
                                   outstanding_balance, origin_bank_name, origin_contract_number)
  values (p_org, p_customer_id, null, p_table_version_id, case when p_stage = 'submitted' then 'submitted' else 'digitization' end, v_ade,
          p_requested_amount, p_released_amount, p_installment_amount, p_term,
          jsonb_build_object('full_name', v_client.full_name, 'cpf', v_client.cpf),
          jsonb_build_object('origin', 'direct', 'bank', v_bank_name, 'table', v_table_name, 'table_version_id', p_table_version_id),
          p_seller_id, auth.uid(), p_contract_type_id, d.outstanding_balance, d.origin_bank_name, d.origin_contract_number)
  returning id into v_id;

  if v_ade is not null then
    insert into public.proposal_external_identities (organization_id, proposal_id, institution_key, external_proposal_number, source)
    values (p_org, v_id, v_bank_key, v_ade, 'manual');
  end if;

  select s.id, s.sla_minutes into v_stage, v_sla from public.operational_stages s
  where s.organization_id = p_org and s.canonical_state = p_stage and s.is_active order by s.sort_order limit 1;
  if v_stage is null then raise exception 'target_operational_stage_not_configured'; end if;

  perform set_config('corban.operational_rpc', 'on', true);
  insert into public.operational_cases (organization_id, proposal_id, current_stage_id, canonical_state, owner_user_id, entered_stage_at, due_at)
  values (p_org, v_id, v_stage, p_stage, auth.uid(), now(), case when v_sla is null then null else now() + make_interval(mins => v_sla) end);
  perform set_config('corban.operational_rpc', 'off', true);
  perform set_config('corban.proposal_rpc', 'off', true);
  return query select v_id, false;
end
$function$;

revoke all on function public.create_direct_proposal(uuid, uuid, uuid, uuid, numeric, numeric, numeric, integer, text, text, uuid, jsonb) from public, anon;
grant execute on function public.create_direct_proposal(uuid, uuid, uuid, uuid, numeric, numeric, numeric, integer, text, text, uuid, jsonb) to authenticated;

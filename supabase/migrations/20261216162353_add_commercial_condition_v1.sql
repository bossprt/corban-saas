-- Incluir linha (dono, 16/12/2026: "Já era p ser assim"): a table made on the Nova tabela screen starts empty, and the
-- table page only edited lines that came from a spreadsheet, so a manual table could never be published. This adds one
-- commission line to a DRAFT version: contract type, term range, optional amount range, the company's components
-- (received value and base) and the tax. Same rules as the import: admin or manager, draft only, the guard triggers
-- (governed RPC, contract type of the company and enabled), no overlapping term/amount range for the same type.
-- Bonus, deferred and group values stay on the line's "Alterar comissão" (save_condition_values).

create or replace function public.add_commercial_condition(
  p_version uuid, p_contract_type uuid, p_term_min integer, p_term_max integer,
  p_amount_min numeric, p_amount_max numeric, p_components jsonb, p_tax_pct text)
returns uuid language plpgsql set search_path to '' as $$
declare v public.product_table_versions%rowtype; v_id uuid;
begin
  if auth.uid() is null then raise exception 'not_authorized'; end if;
  select * into v from public.product_table_versions x where x.id = p_version;
  if not found then raise exception 'version_not_found'; end if;
  if not public.has_active_organization_role(v.organization_id, array['admin', 'manager']) then raise exception 'not_authorized'; end if;
  if v.status <> 'draft' then raise exception 'version_not_draft'; end if;
  if p_term_min is null or p_term_max is null or p_term_min < 1 or p_term_max > 600 or p_term_min > p_term_max then
    raise exception 'invalid_term_range';
  end if;
  if (p_amount_min is null) <> (p_amount_max is null) or p_amount_min < 0 or p_amount_max < p_amount_min then
    raise exception 'invalid_amount_range';
  end if;

  perform set_config('corban.condition_rpc', 'on', true);
  insert into public.commercial_conditions(organization_id, product_table_version_id, contract_type_id, term, term_min, term_max,
    amount_min, amount_max, tax_pct, created_by)
  values (v.organization_id, v.id, p_contract_type, p_term_min, p_term_min, p_term_max, p_amount_min, p_amount_max, 0, auth.uid())
  returning id into v_id;
  perform set_config('corban.condition_rpc', 'off', true);

  perform public.replace_commercial_condition_components(v_id, coalesce(p_components, '[]'::jsonb));
  perform public.set_condition_tax(v_id, p_tax_pct);
  return v_id;
end
$$;

revoke all on function public.add_commercial_condition(uuid, uuid, integer, integer, numeric, numeric, jsonb, text) from public, anon;
grant execute on function public.add_commercial_condition(uuid, uuid, integer, integer, numeric, numeric, jsonb, text) to authenticated;

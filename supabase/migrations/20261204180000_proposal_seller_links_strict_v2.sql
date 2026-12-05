-- "Associar proposta", stricter matching (owner, 04/12/2026): "o corretor seria pelo numero da proposta, tbm pq ele é
-- unico, CPF pode haver varios proposta" and "e mesmo cpf pode haver varios vendedores".
--   * By CPF only when the client has exactly one waiting association in that bank. With two or more, the system does
--     not guess: the contract comes without the associated seller and the team picks it.
--   * The number typed in the association may be the bank's ADE or another number of the same operation (the Banco
--     Valor portal shows an internal "código da operação" next to the bank's number). The import calls
--     apply_proposal_seller_link_by_code with that other number right after creating the contract; a waiting
--     association of the same bank with that number gives its seller through the same path as editing the contract.
-- Contract: tests/security/proposal-seller-links-contract.sql

create or replace function private.apply_seller_link_on_insert()
returns trigger language plpgsql security definer set search_path to '' as $$
declare v_bank uuid; v_cpf text; l public.proposal_seller_links%rowtype; v_by text;
begin
  v_bank := private.bank_of_version(new.product_table_version_id);
  if v_bank is null then return null; end if;
  if new.external_proposal_id is not null then
    select * into l from public.proposal_seller_links x where x.organization_id = new.organization_id and x.org_bank_id = v_bank
      and x.status = 'waiting' and x.ade is not null and private.norm_ade(x.ade) = private.norm_ade(new.external_proposal_id)
    order by x.created_at desc limit 1 for update;
    if l.id is not null then v_by := 'ade'; end if;
  end if;
  if l.id is null then
    select c.cpf into v_cpf from public.clients c where c.id = new.customer_id;
    -- Only when this client has a single waiting association in this bank.
    if v_cpf is not null and (select count(*) from public.proposal_seller_links x where x.organization_id = new.organization_id
         and x.org_bank_id = v_bank and x.status = 'waiting' and x.cpf = v_cpf) = 1 then
      select * into l from public.proposal_seller_links x where x.organization_id = new.organization_id and x.org_bank_id = v_bank
        and x.status = 'waiting' and x.cpf = v_cpf and x.created_at <= new.created_at
      limit 1 for update;
      if l.id is not null then v_by := 'cpf'; end if;
    end if;
  end if;
  if l.id is null then return null; end if;

  if new.seller_id is distinct from l.seller_id then
    perform set_config('corban.contract_edit_rpc', 'on', true);
    update public.proposals_v2 set seller_id = l.seller_id, updated_at = now() where id = new.id;
    perform set_config('corban.contract_edit_rpc', 'off', true);
    perform set_config('corban.contract_rpc', 'on', true);
    insert into public.contract_events (organization_id, proposal_id, kind, detail, reason, actor_user_id)
    values (new.organization_id, new.id, 'edit', jsonb_build_object('seller_id', jsonb_build_object('from', new.seller_id, 'to', l.seller_id,
              'from_label', (select name from public.commercial_sellers where id = new.seller_id), 'to_label', (select name from public.commercial_sellers where id = l.seller_id))),
            'Vendedor da proposta associada (' || case when v_by = 'ade' then 'nº ' || l.ade else 'CPF' end || ')', auth.uid());
    perform set_config('corban.contract_rpc', 'off', true);
  end if;
  update public.proposal_seller_links set status = 'used', proposal_id = new.id, matched_by = v_by, used_at = now() where id = l.id;
  return null;
end
$$;
revoke all on function private.apply_seller_link_on_insert() from public, anon, authenticated;

-- A contract just created by the import, that no association reached, matched by another number of the same operation.
-- Returns whether the seller was applied (false when there is no such association, or it cannot be applied).
create or replace function public.apply_proposal_seller_link_by_code(p_proposal uuid, p_code text)
returns boolean language plpgsql security definer set search_path to '' as $$
declare p public.proposals_v2%rowtype; v_code text := nullif(btrim(coalesce(p_code, '')), ''); v_bank uuid; l public.proposal_seller_links%rowtype;
begin
  select * into p from public.proposals_v2 where id = p_proposal;
  if p.id is null or auth.uid() is null or not (public.has_permission(p.organization_id, 'propostas.edit') or public.has_permission(p.organization_id, 'financeiro.edit')) then raise exception 'not_authorized'; end if;
  if v_code is null or v_code !~ '^[0-9A-Za-z./-]{1,40}$' then return false; end if;
  if exists (select 1 from public.proposal_seller_links where proposal_id = p.id) then return false; end if;
  v_bank := private.bank_of_version(p.product_table_version_id);
  if v_bank is null then return false; end if;
  select * into l from public.proposal_seller_links x where x.organization_id = p.organization_id and x.org_bank_id = v_bank
    and x.status = 'waiting' and x.ade is not null and private.norm_ade(x.ade) = private.norm_ade(v_code)
  order by x.created_at desc limit 1 for update;
  if l.id is null then return false; end if;
  begin
    if p.seller_id is distinct from l.seller_id then
      perform public.update_contract(p.id, jsonb_build_object('seller_id', l.seller_id), 'Vendedor da proposta associada (nº ' || l.ade || ')');
    end if;
    update public.proposal_seller_links set status = 'used', proposal_id = p.id, matched_by = 'ade', used_at = now() where id = l.id;
    return true;
  exception when others then
    return false;
  end;
end
$$;
revoke all on function public.apply_proposal_seller_link_by_code(uuid, text) from public, anon;
grant execute on function public.apply_proposal_seller_link_by_code(uuid, text) to authenticated;

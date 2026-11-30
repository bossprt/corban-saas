-- Contract test for 20261130045837_bonus_before_full_upfront_v1: when the Bônus of a contract is already received, an
-- à vista receipt with the full amount (à vista + Bônus) is a duplicate, so the Bônus is never counted twice; the plain
-- à vista (without the Bônus) is still accepted. Found by an independent read-only review (Codex, 29/11/2026).
-- One transaction, rolled back.
--   psql -v ON_ERROR_STOP=1 -f tests/security/bonus-before-full-upfront-contract.sql

begin;

create temp table ids as
select '00000000-0000-4000-8000-00000000c0b1'::uuid as org,
       '00000000-0000-4000-8000-0000000c0302'::uuid as tv,
       '00000000-0000-4000-8000-0000000c0801'::uuid as seller,
       (select id from auth.users where email = 'admin@corban-teste.local') as admin_user;
grant select on ids to authenticated;
create temp table results (check_name text, ok boolean);
grant insert, select on results to authenticated;
create temp table made (label text, id uuid);
grant insert, select on made to authenticated;
create function pg_temp.act_as(p_user uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', 'authenticated')::text, true);
$$;
create function pg_temp.err(p_sql text) returns text language plpgsql as $$
begin execute p_sql; return 'ok'; exception when others then return sqlerrm; end $$;
grant execute on function pg_temp.err(text) to authenticated;
create function pg_temp.pid(p_label text) returns uuid language sql as $$ select id from made where label = p_label $$;
grant execute on function pg_temp.pid(text) to authenticated;
create function pg_temp.expected(p_label text, p_bonus boolean) returns numeric language sql security definer as $$
  select coalesce(sum(l.amount * l.multiplier), 0)::numeric(15,2) from public.proposal_commission_lines l join public.proposal_commission_calcs c on c.id = l.calc_id
  where c.proposal_id = pg_temp.pid(p_label) and c.status = 'active' and l.line_kind = 'received'
    and case when p_bonus then l.component_key in ('bonus_1', 'bonus_2', 'bonus_3')
             else l.part = 'upfront' and l.component_key not in ('gratification', 'bonus_1', 'bonus_2', 'bonus_3') end
$$;
grant execute on function pg_temp.expected(text, boolean) to authenticated;
create function pg_temp.receive(p_label text, p_kind text, p_amount numeric) returns text language sql as $$
  select pg_temp.err(format('select public.register_manual_receipt(%L::uuid, %L, %L, current_date, null, %L)', pg_temp.pid(p_label), p_kind, p_amount::text, 'teste'))
$$;
grant execute on function pg_temp.receive(text, text, numeric) to authenticated;
create function pg_temp.received(p_label text) returns numeric language sql security definer as $$
  select coalesce(sum(case when x.entry_kind = 'receipt' then x.amount else -x.amount end), 0) from public.commission_receipts x where x.proposal_id = pg_temp.pid(p_label)
$$;

-- Two contracts with a Bônus of R$ 120,00.
select pg_temp.act_as((select admin_user from ids));
set local role authenticated;
insert into made select 'client', u.client_id from public.upsert_client((select org from ids), '52998224725', 'Cliente Bônus Antes', '68999770009', null, 'manual') u;
insert into made select 'a', d.proposal_id from public.create_direct_proposal((select org from ids), pg_temp.pid('client'),
  (select tv from ids), (select seller from ids), 10000, 9500, 250, 120, 'ADE-BONUS-F1', 'submitted',
  (select ct.id from public.contract_types ct join public.commercial_conditions cc on cc.contract_type_id = ct.id where cc.product_table_version_id = (select tv from ids) limit 1)) d;
insert into made select 'b', d.proposal_id from public.create_direct_proposal((select org from ids), pg_temp.pid('client'),
  (select tv from ids), (select seller from ids), 10000, 9500, 250, 120, 'ADE-BONUS-F2', 'submitted',
  (select ct.id from public.contract_types ct join public.commercial_conditions cc on cc.contract_type_id = ct.id where cc.product_table_version_id = (select tv from ids) limit 1)) d;
set constraints all immediate;
select public.set_contract_manual_commission(pg_temp.pid('a'), 'bonus_1', 'brl', '120.00', 'Bônus da Valor');
select public.set_contract_manual_commission(pg_temp.pid('b'), 'bonus_1', 'brl', '120.00', 'Bônus da Valor');

-- "a": the Bônus first, then an à vista with the full amount -> duplicate.
insert into results select 'the Bônus is received first', pg_temp.receive('a', 'bonus', 120.00) = 'ok';
insert into results select 'then the full à vista (with the Bônus) is a duplicate',
  pg_temp.receive('a', 'upfront', pg_temp.expected('a', false) + pg_temp.expected('a', true)) like '%manual_receipt_duplicate%';
insert into results select 'the plain à vista (without the Bônus) is still accepted', pg_temp.receive('a', 'upfront', pg_temp.expected('a', false)) = 'ok';
reset role;
insert into results select 'the Bônus is counted once', pg_temp.received('a') = pg_temp.expected('a', false) + 120.00;
insert into results select 'the à vista receipt matches without the Bônus',
  exists (select 1 from public.commission_receipts x where x.proposal_id = pg_temp.pid('a') and x.component_key = 'upfront' and x.reconciliation = 'matched'
          and x.expected_amount = pg_temp.expected('a', false));

-- "b": the other order still works as before: full à vista first, a later Bônus is a duplicate.
select pg_temp.act_as((select admin_user from ids));
set local role authenticated;
insert into results select 'full à vista first is accepted', pg_temp.receive('b', 'upfront', pg_temp.expected('b', false) + pg_temp.expected('b', true)) = 'ok';
insert into results select 'a later Bônus is a duplicate', pg_temp.receive('b', 'bonus', 120.00) like '%manual_receipt_duplicate%';
reset role;
insert into results select 'the other order also counts the Bônus once', pg_temp.received('b') = pg_temp.expected('b', false) + 120.00;

select check_name, ok from results order by ok, check_name;
do $$ begin
  if exists (select 1 from results where not ok or ok is null) then raise exception 'bonus before full upfront contract failed'; end if;
end $$;
rollback;

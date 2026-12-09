-- "É pessoal" tapped by mistake on Telegram (asked by the owner, 08/12/2026). A receipt set aside as personal keeps no
-- name, value or document, so undoing removes that mark: the program reads the same e-mail again on its next run and
-- it is decided again (asked, unless that receiver became known meanwhile). Only a receipt marked personal can be removed
-- this way (it moved no money and has no entry),
-- from the company's own private chat, and while the program still reads that e-mail (it looks 14 days back).
create or replace function public.api_undo_personal(p_chat text, p_proof uuid)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $$
declare
  f public.fin_payment_proofs%rowtype;
  s public.fin_proof_settings%rowtype;
  v_org uuid;
begin
  select p.organization_id into v_org from public.fin_payment_proofs p where p.id = p_proof;
  if v_org is null then return jsonb_build_object('result', 'gone'); end if;
  -- The same lock as the receipts and the answers: one change at a time per company.
  perform pg_advisory_xact_lock(hashtextextended('fin_proofs:' || v_org::text, 0));
  select * into f from public.fin_payment_proofs where id = p_proof for update;
  select * into s from public.fin_proof_settings where organization_id = v_org;
  if f.status is distinct from 'personal' or f.entry_id is not null or s.ask_from is null
     or s.telegram_chat_id is distinct from p_chat
     or exists (select 1 from public.api_keys k where k.id = f.api_key_id and k.revoked_at is not null) then
    return jsonb_build_object('result', 'gone');
  end if;
  -- Blocked, the same e-mail would be refused: the mark stays, to be undone later.
  if not exists (select 1 from public.organization_modules m where m.organization_id = v_org and m.module_key = 'financeiro' and m.enabled)
     or not exists (select 1 from public.organizations o where o.id = v_org and coalesce(o.is_active, true))
     or coalesce((private.billing_summary(v_org) ->> 'blocked')::boolean, false) then
    return jsonb_build_object('result', 'blocked');
  end if;
  -- Removing the mark is only worth it if the same e-mail will be asked about again: still read by the program, and not
  -- from before the questions (or "Valendo") started.
  if f.paid_on < (now() at time zone 'America/Sao_Paulo')::date - 12 or f.paid_on < s.ask_from
     or (s.mode = 'live' and f.paid_on < s.start_on) then
    return jsonb_build_object('result', 'undo_old');
  end if;
  delete from public.fin_payment_proofs where id = f.id;
  return jsonb_build_object('result', 'undone');
end
$$;

revoke all on function public.api_undo_personal(text, uuid) from public, anon, authenticated;
grant execute on function public.api_undo_personal(text, uuid) to service_role;

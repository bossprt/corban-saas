-- Usuários nos bancos (dono, 15/12/2026): each seller's login at a bank (login or CPF), with the certificate number and
-- its validity, and a note. Cadastros › Usuários nos bancos lists, searches and exports them; the contract import uses
-- the login of the report ("Digitador" in WorkBank/PROSESP) to set the contract's seller.
-- Supervisor and up read and write; a seller never reads other sellers' logins. Nothing is deleted: a login is
-- deactivated (is_active), so the history stays. One active login per bank in a company.
-- Contract: tests/security/seller-bank-logins-contract.sql

create table public.seller_bank_logins (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete restrict,
  seller_id uuid not null,
  bank_id uuid not null,
  login text not null check (length(btrim(login)) between 1 and 80),
  login_normalized text generated always as (lower(regexp_replace(btrim(login), '\s+', ' ', 'g'))) stored,
  certificate_number text check (certificate_number is null or length(certificate_number) <= 60),
  certificate_valid_until date,
  note text check (note is null or length(note) <= 300),
  is_active boolean not null default true,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_by uuid references auth.users(id) on delete set null,
  updated_at timestamptz not null default now(),
  foreign key (organization_id, seller_id) references public.commercial_sellers(organization_id, id) on delete restrict,
  foreign key (organization_id, bank_id) references public.organization_banks(organization_id, id) on delete restrict
);

create unique index seller_bank_logins_active_key on public.seller_bank_logins (organization_id, bank_id, login_normalized) where is_active;
create index seller_bank_logins_seller_idx on public.seller_bank_logins (organization_id, seller_id);

alter table public.seller_bank_logins enable row level security;
revoke all on public.seller_bank_logins from anon, authenticated;
grant select, insert, update on public.seller_bank_logins to authenticated;

create policy seller_bank_logins_select on public.seller_bank_logins for select to authenticated
  using (public.has_active_organization_role(organization_id, array['admin', 'manager', 'supervisor']));
create policy seller_bank_logins_insert on public.seller_bank_logins for insert to authenticated
  with check (public.has_active_organization_role(organization_id, array['admin', 'manager', 'supervisor']));
create policy seller_bank_logins_update on public.seller_bank_logins for update to authenticated
  using (public.has_active_organization_role(organization_id, array['admin', 'manager', 'supervisor']))
  with check (public.has_active_organization_role(organization_id, array['admin', 'manager', 'supervisor']));

-- Who and when; the company and the id never change.
create or replace function private.guard_seller_bank_login()
returns trigger language plpgsql set search_path to '' as $$
begin
  new.login := btrim(new.login);
  new.certificate_number := nullif(btrim(coalesce(new.certificate_number, '')), '');
  new.note := nullif(btrim(coalesce(new.note, '')), '');
  if tg_op = 'UPDATE' then
    if new.id is distinct from old.id or new.organization_id is distinct from old.organization_id
       or new.created_at is distinct from old.created_at or new.created_by is distinct from old.created_by then
      raise exception 'seller_bank_login_identity_immutable';
    end if;
    new.updated_at := now();
    new.updated_by := coalesce(auth.uid(), new.updated_by);
  else
    new.created_by := coalesce(auth.uid(), new.created_by);
    new.updated_by := new.created_by;
  end if;
  return new;
end
$$;
revoke all on function private.guard_seller_bank_login() from public, anon, authenticated;
create trigger seller_bank_logins_guard before insert or update on public.seller_bank_logins
  for each row execute function private.guard_seller_bank_login();

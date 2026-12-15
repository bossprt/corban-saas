-- Creating any access (team member or seller portal) fails since 06/12/2026 (owner, 15/12/2026: "sempre dá erro").
-- 20261206013457_valor_auto_search_v1 added system-account checks to the membership guard trigger
-- (public.guard_membership_write), which runs as the caller. accept_organization_invitations is called by the server
-- with the service role, which had no USAGE on schema private nor EXECUTE on these checks: "permission denied for
-- schema private", the login was created but never joined the company. Last invitation accepted: 17/11/2026.
-- The service role already bypasses RLS and owns every write; this only lets it run the two read-only checks.
grant usage on schema private to service_role;
grant execute on function private.is_system_account(uuid), private.is_system_role(uuid) to service_role;

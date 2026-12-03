#!/usr/bin/env bash
# Concurrency check for the AI assistant metering (ADR-0074), LOCAL database only.
#   DB_CONTAINER=supabase_db_corban-f0-local bash tests/security/ai-assistant-concurrency.sh
# Creates committed fixtures (company C, two users), fires parallel calls and checks exactly one wins, then removes the
# fixtures (local only: the append-only triggers are switched off just for the cleanup).
set -euo pipefail
C="${DB_CONTAINER:-supabase_db_corban-f0-local}"
psqlc() { docker exec -i "$C" psql -U postgres -v ON_ERROR_STOP=1 -At -q "$@"; }
ORG=00000000-0000-4000-8000-0000000ac0c1
U1=00000000-0000-4000-8000-0000000ac0e1
U2=00000000-0000-4000-8000-0000000ac0e2

cleanup() {
  # session_replication_role=replica skips the append-only triggers and FK checks for this local cleanup only.
  psqlc <<SQL >/dev/null
begin;
set local session_replication_role = replica;
delete from public.ai_usage_events where operation_id in (select id from public.ai_usage_operations where organization_id = '$ORG');
delete from public.ai_usage_operations where organization_id = '$ORG';
delete from public.ai_questions where organization_id = '$ORG';
delete from public.ai_assistant_members where organization_id = '$ORG';
delete from public.ai_assistant_settings where organization_id = '$ORG';
delete from public.organization_memberships where organization_id = '$ORG';
delete from public.operational_stages where organization_id = '$ORG';
delete from public.organization_branches where organization_id = '$ORG';
delete from public.organization_roles where organization_id = '$ORG';
delete from public.organization_modules where organization_id = '$ORG';
delete from public.organizations where id = '$ORG';
delete from auth.users where id in ('$U1', '$U2');
commit;
SQL
}
trap cleanup EXIT
cleanup

psqlc <<SQL >/dev/null
insert into auth.users (id, instance_id, aud, role, email, encrypted_password, email_confirmed_at, created_at, updated_at, raw_app_meta_data, raw_user_meta_data)
values ('$U1', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'ai-conc-1@corban-teste.local', '', now(), now(), now(), '{}', '{}'),
       ('$U2', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'ai-conc-2@corban-teste.local', '', now(), now(), now(), '{}', '{}');
insert into public.organizations (id, name, document) values ('$ORG', 'Concorrencia IA', '11444777000161');
insert into public.organization_memberships (organization_id, user_id, role, status) values ('$ORG', '$U1', 'supervisor', 'active'), ('$ORG', '$U2', 'supervisor', 'active');
insert into public.ai_assistant_settings (organization_id, enabled, monthly_cap_credits) values ('$ORG', true, 10);
insert into public.ai_assistant_members (organization_id, user_id, enabled, monthly_limit_credits) values ('$ORG', '$U1', true, 10), ('$ORG', '$U2', true, 10);
SQL

reserve() { # user question attempt credits
  docker exec -i "$C" psql -U postgres -At -q -c "set role service_role; select public.ai_assistant_reserve('$ORG', '$1', '$2', $3, 'claude-haiku-5-5', 'v1', $4);" >/dev/null 2>&1 && echo ok || echo no
}
begin_q() { docker exec -i "$C" psql -U postgres -At -q -c "set role service_role; select (public.ai_assistant_begin('$ORG', '$1', '$2'))->>'created';" 2>/dev/null || echo err; }

fail=0
# 1) one user, 5 parallel reservations on 5 questions: the in-flight rule lets exactly one through
qs=(); for i in 1 2 3 4 5; do q=$(cat /proc/sys/kernel/random/uuid 2>/dev/null || python -c 'import uuid;print(uuid.uuid4())'); qs+=("$q"); begin_q "$U1" "$q" >/dev/null; done
out=$( for q in "${qs[@]}"; do reserve "$U1" "$q" 1 2 & done; wait )
n=$(grep -c ok <<<"$out" || true); echo "1) one user, 5 parallel reserves -> $n accepted (expected 1)"; [ "$n" = 1 ] || fail=1

# 2) two users competing for the last company credits: cap 10, U1 holds 2 open -> 8 left; both ask 8
q2=$(python -c 'import uuid;print(uuid.uuid4())'); begin_q "$U2" "$q2" >/dev/null
q3=$(python -c 'import uuid;print(uuid.uuid4())')
psqlc -c "set role service_role; select public.ai_assistant_settle(id, 'settled', 1, 0, 0, 1, 24, 2) from public.ai_usage_operations where organization_id = '$ORG';" >/dev/null
begin_q "$U1" "$q3" >/dev/null
out=$( reserve "$U1" "$q3" 1 8 & reserve "$U2" "$q2" 1 8 & wait )
n=$(grep -c ok <<<"$out" || true); echo "2) two users for the last 8 credits -> $n accepted (expected 1)"; [ "$n" = 1 ] || fail=1

# 3) two parallel begins with the same question id: exactly one created=true
q4=$(python -c 'import uuid;print(uuid.uuid4())')
out=$( begin_q "$U2" "$q4" & begin_q "$U2" "$q4" & wait )
n=$(grep -c '^true$' <<<"$out" || true); echo "3) same question twice in parallel -> $n created (expected 1)"; [ "$n" = 1 ] || fail=1

[ "$fail" = 0 ] && echo "concurrency: OK" || { echo "concurrency: FAILED"; exit 1; }

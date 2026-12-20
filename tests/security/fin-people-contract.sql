-- Run after the migration. No production rows needed.
begin;
do $$
declare t text;
begin
 foreach t in array array['fin_people','fin_person_accounts'] loop
   if not (select relrowsecurity from pg_class where oid=('public.'||t)::regclass)
     or has_table_privilege('authenticated','public.'||t,'INSERT,UPDATE,DELETE')
     or has_table_privilege('anon','public.'||t,'SELECT')
     or not exists(select 1 from pg_policies where schemaname='public' and tablename=t and cmd='SELECT' and qual like '%financeiro.view%')
     then raise exception 'unsafe table %',t; end if;
 end loop;
 if has_function_privilege('anon','public.fin_person_save(uuid,jsonb)','EXECUTE')
   or has_function_privilege('authenticated','private.fin_recipient_matches(uuid,text,text)','EXECUTE')
   or has_function_privilege('anon','public.fin_person_hints(uuid,uuid[])','EXECUTE')
   then raise exception 'unsafe recipient functions'; end if;
end $$;
rollback;

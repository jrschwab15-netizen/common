begin;
do $$ declare t text; begin foreach t in array string_to_array('civic_addresses civic_polls civic_poll_responses',' ') loop
 if not (select relrowsecurity from pg_class where oid=('public.'||t)::regclass) or has_table_privilege('anon',t,'insert,update,delete') or has_table_privilege('authenticated',t,'insert,update,delete') then raise exception 'Unsafe RLS %',t; end if;
end loop; end $$;
do $$ begin
 if has_table_privilege('anon','public.civic_poll_responses','select') or has_table_privilege('authenticated','public.civic_addresses','select')
 or has_function_privilege('authenticated','public.civic_vote(uuid,jsonb)','execute') then raise exception 'Poll privacy breach';end if;
end $$;
rollback;

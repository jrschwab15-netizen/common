begin;
do $$ declare t text; begin foreach t in array string_to_array('civic_drafts civic_publications',' ') loop
 if not (select relrowsecurity from pg_class where oid=('public.'||t)::regclass) or has_table_privilege('anon',t,'insert,update,delete') or has_table_privilege('authenticated',t,'insert,update,delete') then raise exception 'Unsafe RLS %',t; end if;
end loop; end $$;
rollback;

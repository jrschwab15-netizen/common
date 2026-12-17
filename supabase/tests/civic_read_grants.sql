begin;
do $$ declare v text; r text;
begin
 foreach v in array array['vote_night','civic_year','stalled_candidates','civic_effective_flags','civic_public_meetings','civic_source_links','civic_coverage','pulse_results'] loop
  foreach r in array array['anon','authenticated'] loop
   if not has_table_privilege(r,'public.'||v,'select') or has_table_privilege(r,'public.'||v,'insert,update,delete,truncate,trigger,references') then
    raise exception 'Unexpected public grants on % for %',v,r;
   end if;
  end loop;
 end loop;
end $$;
rollback;

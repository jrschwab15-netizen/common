begin;
do $$ declare n text;begin
 foreach n in array array['civic_live','civic_activity','civic_dispatch'] loop
 if not (select relrowsecurity from pg_class where oid=('public.'||n)::regclass)
 or has_table_privilege('anon',n,'select,insert,update,delete')
 or has_table_privilege('authenticated',n,'select,insert,update,delete') then raise exception 'private relation %',n;end if;
 end loop;
 if has_table_privilege('authenticated','civic_metrics','select')
 or has_function_privilege('authenticated','public.update_vote_night(uuid,uuid,boolean,jsonb)','execute')
 or has_function_privilege('anon','public.civic_touch(uuid,text,text)','execute') then raise exception 'unsafe privileges';end if;
end $$;
insert into auth.users(id) values ('fc000000-0000-4000-8000-000000000001');
select set_config('request.jwt.claim.sub','fc000000-0000-4000-8000-000000000001',true);
select set_config('test.town',(select id::text from public.municipalities limit 1),true);
set local role authenticated;
select public.set_digest('sunday');
select public.civic_touch(current_setting('test.town')::uuid,'visit');
select public.civic_touch(current_setting('test.town')::uuid,'visit');
reset role;
do $$begin
 if (select count(*) from public.civic_activity where member_id=auth.uid())<>1 then raise exception 'visit not deduplicated';end if;
end $$;
rollback;

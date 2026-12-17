begin;
set local role authenticated;
do $$ begin
  perform 1 from public.civic_flags;
  begin
    insert into public.civic_flags(flag,enabled) values('pro_enabled',true);
    raise exception 'Member could change global flags';
  exception when insufficient_privilege then null; end;
  if has_function_privilege('anon','public.change_civic_flag(uuid,uuid,text,boolean)','execute')
    or has_function_privilege('authenticated','public.change_civic_flag(uuid,uuid,text,boolean)','execute')
    then raise exception 'Public admin RPC'; end if;
end $$;
rollback;

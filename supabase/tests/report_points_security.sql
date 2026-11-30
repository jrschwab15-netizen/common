begin;

do $$
begin
  if has_table_privilege('anon', 'public.report_points_ledger', 'select')
    or has_table_privilege('authenticated', 'public.report_points_ledger', 'insert')
    or has_table_privilege('authenticated', 'public.report_reward_reviews', 'select')
    or has_function_privilege('anon', 'public.my_report_points()', 'execute')
    or has_function_privilege('authenticated', 'public.approve_report_reward(uuid,uuid,text)', 'execute')
    or has_function_privilege('authenticated', 'public.reverse_report_reward(uuid,uuid,text)', 'execute')
  then
    raise exception 'Report points permissions exceed their expected scope';
  end if;
end;
$$;

rollback;

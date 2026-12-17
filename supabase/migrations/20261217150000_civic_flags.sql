create table public.civic_flags (
  id uuid primary key default gen_random_uuid(),
  municipality_id uuid references public.municipalities,
  flag text not null check (flag in ('civic_enabled','recaps_enabled','polls_enabled','plus_enabled','pro_enabled')),
  enabled boolean not null,
  unique nulls not distinct (municipality_id,flag)
);
alter table public.civic_flags enable row level security;
revoke all on public.civic_flags from public,anon,authenticated;
grant select on public.civic_flags to anon,authenticated;
create policy published_settings on public.civic_flags for select to anon,authenticated using (true);
grant all on public.civic_flags to service_role;

alter table public.member_community_preferences add column civic_alerts boolean not null default false;

create function public.change_civic_flag(p_actor uuid,p_town uuid,p_flag text,p_value boolean)
returns void language plpgsql set search_path='' as $$
begin
  if p_value is null then
    delete from public.civic_flags where municipality_id is not distinct from p_town and flag=p_flag;
  else
    insert into public.civic_flags(municipality_id,flag,enabled) values(p_town,p_flag,p_value)
    on conflict (municipality_id,flag) do update set enabled=excluded.enabled;
  end if;
  insert into public.admin_audit_log(actor,action,object_id,reason,detail)
    values(p_actor,'civic_flag',p_town,'Updated civic setting',jsonb_build_object('flag',p_flag,'value',p_value));
end $$;
revoke all on function public.change_civic_flag(uuid,uuid,text,boolean) from public,anon,authenticated;
grant execute on function public.change_civic_flag(uuid,uuid,text,boolean) to service_role;

create function public.set_civic_alerts(opt_in boolean) returns void language sql security definer set search_path='' as $$
  insert into public.member_community_preferences(user_id,civic_alerts) values(auth.uid(),opt_in)
  on conflict(user_id) do update set civic_alerts=excluded.civic_alerts;
$$;
revoke all on function public.set_civic_alerts(boolean) from public,anon;
grant execute on function public.set_civic_alerts(boolean) to authenticated;

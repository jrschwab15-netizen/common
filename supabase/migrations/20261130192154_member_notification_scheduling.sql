alter table public.member_community_preferences
  add column quiet_from time,
  add column quiet_until time,
  add column daily_digest boolean not null default false,
  add constraint notification_quiet_window check (
    (quiet_from is null and quiet_until is null) or
    (quiet_from is not null and quiet_until is not null and quiet_from<>quiet_until)
  );
alter table public.member_notifications add column deliver_after timestamptz not null default now();
create index member_notifications_available on public.member_notifications(user_id,deliver_after);
drop policy own_notifications on public.member_notifications;
create policy own_available_notifications on public.member_notifications for all to authenticated
using (user_id=(select auth.uid()) and deliver_after<=now())
with check (user_id=(select auth.uid()) and deliver_after<=now());

grant insert (quiet_from,quiet_until,daily_digest),update (quiet_from,quiet_until,daily_digest)
on public.member_community_preferences to authenticated;

create function public.save_member_community_settings(
  p_leaderboard boolean,p_in_app boolean,p_quiet_from time,p_quiet_until time,p_digest boolean
) returns void language sql security invoker set search_path = '' as $$
  insert into public.member_community_preferences(user_id,leaderboard_opt_in,in_app_notifications,quiet_from,quiet_until,daily_digest)
  values((select auth.uid()),p_leaderboard,p_in_app,p_quiet_from,p_quiet_until,p_digest)
  on conflict(user_id) do update set leaderboard_opt_in=excluded.leaderboard_opt_in,
    in_app_notifications=excluded.in_app_notifications,quiet_from=excluded.quiet_from,
    quiet_until=excluded.quiet_until,daily_digest=excluded.daily_digest;
$$;
revoke all on function public.save_member_community_settings(boolean,boolean,time,time,boolean) from public,anon;
grant execute on function public.save_member_community_settings(boolean,boolean,time,time,boolean) to authenticated;

create function public.schedule_member_notification()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  preference public.member_community_preferences;
  target timestamp;
  target_date date;
  target_time time;
begin
  select * into preference from public.member_community_preferences where user_id=new.user_id;
  if not found then return new; end if;
  target:=new.created_at at time zone 'America/New_York';
  if preference.daily_digest then target:=(target::date+1)+time '08:00'; end if;
  if preference.quiet_from is not null then
    target_date:=target::date;
    target_time:=target::time;
    if preference.quiet_from<preference.quiet_until
      and target_time>=preference.quiet_from and target_time<preference.quiet_until
    then target:=target_date+preference.quiet_until;
    elsif preference.quiet_from>preference.quiet_until then
      if target_time>=preference.quiet_from then
        target:=(target_date+1)+preference.quiet_until;
      elsif target_time<preference.quiet_until then
        target:=target_date+preference.quiet_until;
      end if;
    end if;
  end if;
  new.deliver_after:=greatest(new.created_at,target at time zone 'America/New_York');
  return new;
end;
$$;
revoke all on function public.schedule_member_notification() from public,anon,authenticated;
create trigger schedule_member_notification before insert on public.member_notifications
for each row execute function public.schedule_member_notification();

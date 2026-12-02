alter table public.member_issue_follows add column follow_up_opt_in boolean not null default false,
  add column last_reminded_at timestamptz;

alter table public.member_notifications drop constraint member_notifications_event_type_check,
  add constraint member_notifications_event_type_check check(event_type in (
    'report_accepted','points_awarded','points_reversed','challenge_completed','challenge_points_reversed',
    'referral_awarded','referral_points_reversed','achievement_earned','verified_authority_delivery',
    'verified_authority_acknowledgment','authority_reported_completion','independent_fix_verified',
    'independent_reopen_verified','followed_place_updated','issue_follow_up_reminder'));

create function public.my_issue_follow_details()
returns table(public_id uuid,title text,maintenance_status text,last_activity timestamptz,reminders boolean)
language sql stable security definer set search_path='' as $$
  select i.public_id,i.title,i.maintenance_status,activity.last_activity,f.follow_up_opt_in
  from public.member_issue_follows f join public.issues i on i.id=f.issue_id
  cross join lateral (
    select greatest(i.first_reported_at,(select max(e.created_at) from public.issue_events e
      where e.issue_id=i.id and e.public_visible)) as last_activity
  ) activity where f.member_id=(select auth.uid()) and i.publication_status='published'
  order by activity.last_activity desc,i.id limit 100;
$$;

create function public.set_issue_follow_reminders(p_public_id uuid,p_enabled boolean)
returns boolean language plpgsql security definer set search_path='' as $$
begin
  if auth.uid() is null or p_enabled is null then raise insufficient_privilege; end if;
  update public.member_issue_follows f set follow_up_opt_in=p_enabled
  from public.issues i where f.issue_id=i.id and i.public_id=p_public_id
    and i.publication_status='published' and f.member_id=(select auth.uid());
  if not found then raise exception 'Follow the report first'; end if;
  return p_enabled;
end;
$$;

create function public.enqueue_issue_follow_up_reminders()
returns void language plpgsql security definer set search_path='' as $$
begin
  with due as (
    select f.member_id,f.issue_id,i.public_id from public.member_issue_follows f
    join public.issues i on i.id=f.issue_id
    where f.follow_up_opt_in and i.publication_status='published' and i.maintenance_status in ('open','reopened')
      and greatest(i.first_reported_at,i.reopened_at) < now()-interval '7 days'
      and (f.last_reminded_at is null or f.last_reminded_at <= now()-interval '7 days')
      and not exists(select from public.community_checks c where c.issue_id=i.id
        and c.review_status='accepted' and c.created_at>=now()-interval '7 days')
      and not exists(select from public.index_issue_events e where e.issue_id=i.id and e.invalidated_at is null
        and e.occurred_at>=now()-interval '7 days' and e.kind in ('verified_open','verified_reopened','independent_followup'))
      and not exists(select from public.member_community_preferences p where p.user_id=f.member_id and not p.in_app_notifications)
    order by f.member_id,f.issue_id limit 10000 for update of f skip locked
  ), marked as (
    update public.member_issue_follows f set last_reminded_at=now()
    from due d where f.issue_id=d.issue_id and f.member_id=d.member_id
    returning f.member_id,d.public_id
  )
  insert into public.member_notifications(user_id,event_type,source_id)
  select member_id,'issue_follow_up_reminder',public_id::text||':'||extract(epoch from now())::text from marked
  on conflict(user_id,event_type,source_id) do nothing;
end;
$$;

revoke all on function public.my_issue_follow_details(),public.set_issue_follow_reminders(uuid,boolean),
  public.enqueue_issue_follow_up_reminders() from public,anon,authenticated;
grant execute on function public.my_issue_follow_details(),public.set_issue_follow_reminders(uuid,boolean) to authenticated;

do $schedule$
begin
  if exists(select from pg_extension where extname='pg_cron') then
    execute 'select cron.schedule($1,$2,$3)'
      using 'common-issue-reminders','25 14 * * *','select public.enqueue_issue_follow_up_reminders()';
  end if;
end
$schedule$;

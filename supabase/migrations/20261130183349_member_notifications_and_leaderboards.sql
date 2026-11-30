create table public.member_community_preferences (
  user_id uuid primary key references auth.users on delete cascade,
  leaderboard_opt_in boolean not null default false,
  pseudonym text not null default ('Neighbor-' || substr(gen_random_uuid()::text, 1, 8)),
  in_app_notifications boolean not null default true
);
alter table public.member_community_preferences enable row level security;
revoke all on public.member_community_preferences from public, anon, authenticated;
grant select on public.member_community_preferences to authenticated;
grant insert (user_id, leaderboard_opt_in, in_app_notifications),
  update (leaderboard_opt_in, in_app_notifications) on public.member_community_preferences to authenticated;

create policy own_community_preferences on public.member_community_preferences
  for all to authenticated using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

create table public.member_notifications (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users on delete cascade,
  event_type text not null check (event_type in ('report_accepted', 'points_awarded', 'points_reversed', 'challenge_completed', 'challenge_points_reversed', 'referral_awarded', 'referral_points_reversed', 'achievement_earned', 'verified_authority_delivery', 'verified_authority_acknowledgment', 'authority_reported_completion', 'independent_fix_verified', 'independent_reopen_verified')),
  source_id text not null,
  point_change smallint,
  created_at timestamptz not null default now(),
  read_at timestamptz,
  unique (user_id, event_type, source_id),
  check ((event_type in ('points_awarded','points_reversed','challenge_completed','challenge_points_reversed','referral_awarded','referral_points_reversed')) = (point_change is not null))
);
create index member_notifications_by_recipient on public.member_notifications (user_id, created_at desc, id desc);
alter table public.member_notifications enable row level security;
revoke all on public.member_notifications from public, anon, authenticated;
grant select, delete on public.member_notifications to authenticated;
grant update (read_at) on public.member_notifications to authenticated;
create policy own_notifications on public.member_notifications
  for all to authenticated using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

create function public.notify_reviewed_report_points()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.beneficiary is null or exists (
    select 1 from public.member_community_preferences
    where user_id = new.beneficiary and not in_app_notifications
  ) then return new; end if;

  if new.reverses_id is null then
    insert into public.member_notifications (user_id, event_type, source_id)
    values (new.beneficiary, 'report_accepted', new.submission_id::text)
    on conflict (user_id, event_type, source_id) do nothing;
  end if;
  if new.amount <> 0 then
    insert into public.member_notifications (user_id, event_type, source_id, point_change)
    values (new.beneficiary, case when new.amount > 0 then 'points_awarded' else 'points_reversed' end,
      new.id::text, new.amount)
    on conflict (user_id, event_type, source_id) do nothing;
  end if;
  return new;
end;
$$;
revoke all on function public.notify_reviewed_report_points() from public, anon, authenticated;
create trigger notify_reviewed_report_points
after insert on public.report_points_ledger
for each row execute function public.notify_reviewed_report_points();

create function public.individual_report_leaderboard(p_period text, p_town_slug text default null)
returns table (pseudonym text, points bigint, rank bigint, cohort_size bigint)
language sql stable security definer set search_path = '' as $$
  with scores as (
    select p.user_id, p.pseudonym, sum(l.amount) as points
    from public.member_community_preferences p
    join public.report_points_ledger l on l.beneficiary = p.user_id
    join public.submissions s on s.id = l.submission_id
    left join public.municipalities m on m.id = s.municipality_id
    where p.leaderboard_opt_in
      and p_period in ('month', 'lifetime')
      and (p_town_slug is null or m.slug = p_town_slug)
      and (p_period = 'lifetime' or
        date_trunc('month', l.occurred_at at time zone 'America/New_York') =
        date_trunc('month', now() at time zone 'America/New_York'))
    group by p.user_id, p.pseudonym
    having sum(l.amount) > 0
  ), ranked as (
    select scores.*, rank() over (order by scores.points desc) as rank,
      count(*) over () as cohort_size
    from scores
  )
  select ranked.pseudonym, ranked.points, ranked.rank, ranked.cohort_size
  from ranked
  where ranked.cohort_size >= 10
  order by ranked.rank, ranked.pseudonym, ranked.user_id
  limit 100;
$$;
revoke all on function public.individual_report_leaderboard(text, text) from public;
grant execute on function public.individual_report_leaderboard(text, text) to anon, authenticated;

create function public.set_member_community_preferences(p_leaderboard boolean, p_notifications boolean)
returns void language sql security invoker set search_path = '' as $$
  insert into public.member_community_preferences (user_id, leaderboard_opt_in, in_app_notifications)
  values ((select auth.uid()), p_leaderboard, p_notifications)
  on conflict (user_id) do update set
    leaderboard_opt_in = excluded.leaderboard_opt_in,
    in_app_notifications = excluded.in_app_notifications;
$$;
revoke all on function public.set_member_community_preferences(boolean, boolean) from public, anon;
grant execute on function public.set_member_community_preferences(boolean, boolean) to authenticated;

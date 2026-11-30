create table public.member_referral_codes (
  code uuid primary key default gen_random_uuid(),
  inviter uuid not null references auth.users on delete cascade,
  issued_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '30 days'
);
create index member_referral_codes_inviter on public.member_referral_codes (inviter,expires_at desc);
create table public.member_referrals (
  referee uuid primary key references auth.users on delete cascade,
  code uuid not null references public.member_referral_codes on delete cascade,
  inviter uuid not null references auth.users on delete cascade,
  created_at timestamptz not null default now(),
  check (referee <> inviter)
);
create table public.member_referral_points (
  id bigint generated always as identity primary key,
  referee uuid not null references public.member_referrals on delete cascade,
  inviter uuid not null references auth.users on delete cascade,
  contribution_kind text not null,
  contribution_id uuid not null,
  occurred_at timestamptz not null,
  created_at timestamptz not null default now(),
  amount smallint not null check (amount in (-25,0,25)),
  reverses_id bigint unique references public.member_referral_points,
  check ((amount < 0) = (reverses_id is not null))
);
create unique index member_referral_first_decision on public.member_referral_points (referee) where reverses_id is null;
create index member_referral_points_inviter_time on public.member_referral_points (inviter,occurred_at);
alter table public.member_referral_codes enable row level security;
alter table public.member_referrals enable row level security;
alter table public.member_referral_points enable row level security;
revoke all on public.member_referral_codes,public.member_referrals,public.member_referral_points from public,anon,authenticated;
grant select on public.member_referral_points to authenticated;
create policy own_referral_points on public.member_referral_points for select to authenticated
using (inviter = (select auth.uid()));

create function public.my_referral_code()
returns table (code uuid, expires_at timestamptz)
language plpgsql security definer set search_path = '' as $$
declare
  member uuid := (select auth.uid());
begin
  if member is null then raise insufficient_privilege using message = 'Sign in to share a referral'; end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(member::text,512));
  return query select c.code,c.expires_at from public.member_referral_codes c
    where c.inviter=member and c.expires_at>now() order by c.expires_at desc limit 1;
  if found then return; end if;
  return query insert into public.member_referral_codes as c(inviter) values (member)
    returning c.code,c.expires_at;
end;
$$;

-- Attribute only on account creation. Later changes to editable user metadata cannot establish a referral.
create function public.capture_new_member_referral()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  referral text := new.raw_user_meta_data ->> 'common_referral';
begin
  if referral is null or referral !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
  then return new; end if;
  insert into public.member_referrals (referee,code,inviter)
  select new.id,c.code,c.inviter from public.member_referral_codes c
  where c.code=referral::uuid and c.expires_at>now() and c.inviter<>new.id
  on conflict (referee) do nothing;
  return new;
end;
$$;
create trigger capture_new_member_referral
after insert on auth.users
for each row execute function public.capture_new_member_referral();

revoke all on function public.my_referral_code(),public.capture_new_member_referral()
  from public,anon,authenticated;
grant execute on function public.my_referral_code() to authenticated;

create function public.notify_member_referral_points()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.amount=0 or exists (select 1 from public.member_community_preferences where user_id=new.inviter and not in_app_notifications) then
    return new;
  end if;
  insert into public.member_notifications (user_id,event_type,source_id,point_change)
  values (new.inviter,case when new.amount>0 then 'referral_awarded' else 'referral_points_reversed' end,
    'referral:'||new.id::text,new.amount)
  on conflict (user_id,event_type,source_id) do nothing;
  return new;
end;
$$;
revoke all on function public.notify_member_referral_points() from public,anon,authenticated;
create trigger notify_member_referral_points after insert on public.member_referral_points
for each row execute function public.notify_member_referral_points();

create or replace function public.my_report_points()
returns table (lifetime bigint, monthly bigint)
language sql stable security invoker set search_path = '' as $$
  with own_points as (
    select amount,occurred_at from public.report_points_ledger where beneficiary=(select auth.uid())
    union all
    select amount,occurred_at from public.community_challenge_points where user_id=(select auth.uid())
    union all
    select amount,occurred_at from public.member_referral_points where inviter=(select auth.uid())
  )
  select coalesce(sum(amount),0), coalesce(sum(amount) filter (
    where date_trunc('month',occurred_at at time zone 'America/New_York') =
          date_trunc('month',now() at time zone 'America/New_York')),0)
  from own_points;
$$;

create or replace function public.individual_report_leaderboard(p_period text, p_town_slug text default null)
returns table (pseudonym text, points bigint, rank bigint, cohort_size bigint)
language sql stable security definer set search_path = '' as $$
  with eligible_points as (
    select l.beneficiary as user_id,l.amount,l.occurred_at
    from public.report_points_ledger l
    join public.submissions s on s.id=l.submission_id
    left join public.municipalities m on m.id=s.municipality_id
    where p_town_slug is null or m.slug=p_town_slug
    union all
    select p.user_id,p.amount,p.occurred_at
    from public.community_challenge_points p where p_town_slug is null
    union all
    select p.inviter,p.amount,p.occurred_at from public.member_referral_points p where p_town_slug is null
  ), scores as (
    select p.user_id,p.pseudonym,sum(l.amount) as points
    from public.member_community_preferences p
    join eligible_points l on l.user_id=p.user_id
    where p.leaderboard_opt_in and p_period in ('month','lifetime')
      and (p_period='lifetime' or date_trunc('month', l.occurred_at at time zone 'America/New_York') =
        date_trunc('month', now() at time zone 'America/New_York'))
    group by p.user_id,p.pseudonym
    having sum(l.amount)>0
  ), ranked as (
    select scores.*,rank() over (order by scores.points desc) as rank,count(*) over () as cohort_size
    from scores
  )
  select ranked.pseudonym,ranked.points,ranked.rank,ranked.cohort_size
  from ranked where ranked.cohort_size>=10
  order by ranked.rank,ranked.pseudonym,ranked.user_id limit 100;
$$;

create table public.report_moderator_access (
  email text primary key check (email = lower(email)),
  created_at timestamptz not null default now()
);
alter table public.report_moderator_access enable row level security;
revoke all on public.report_moderator_access from public, anon, authenticated;

create function public.has_report_moderator_access()
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1
    from auth.users u
    where u.id = (select auth.uid())
      and u.email_confirmed_at is not null
      and (
        u.raw_app_meta_data ->> 'report_reward_moderator' = 'true'
        or exists (
          select 1 from public.report_moderator_access access
          where access.email = lower(u.email)
        )
      )
  );
$$;
revoke all on function public.has_report_moderator_access() from public, anon;
grant execute on function public.has_report_moderator_access() to authenticated;

create or replace function public.can_review_report_rewards()
returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce((select auth.jwt()) ->> 'aal' = 'aal2', false)
    and public.has_report_moderator_access();
$$;

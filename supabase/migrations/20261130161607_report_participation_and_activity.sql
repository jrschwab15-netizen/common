-- Only explicitly reviewed and independently attributed reports count.
-- Published reports awaiting reward review are excluded.
create function public.reviewed_report_participation()
returns table (slug text, town text, contributions bigint, contributors bigint, rank bigint)
language sql stable security definer set search_path = '' as $$
  with eligible as (
    select s.municipality_id, l.beneficiary
    from public.report_points_ledger l
    join public.submissions s on s.id = l.submission_id
    join public.report_reward_reviews review on review.submission_id = s.id and review.issue_id = s.issue_id
    join public.issues i on i.id = s.issue_id and i.municipality_id = s.municipality_id
    where l.reverses_id is null and l.beneficiary is not null
      and s.user_id = l.beneficiary and s.status = 'accepted'
      and i.publication_status = 'published' and i.geo_status = 'eligible_verified'
      and l.occurred_at >= ((now() at time zone 'America/New_York')::date - 89)::timestamp at time zone 'America/New_York'
      and l.occurred_at < ((now() at time zone 'America/New_York')::date + 1)::timestamp at time zone 'America/New_York'
      and not exists (select 1 from public.report_points_ledger reversal where reversal.reverses_id = l.id)
      and not exists (select 1 from public.report_reward_invalidations invalidation where invalidation.submission_id = s.id)
  ), counted as (
    select municipality_id, count(*) as contributions, count(distinct beneficiary) as contributors
    from eligible
    group by municipality_id
    having count(distinct beneficiary) >= 10
  )
  select m.slug, m.name, c.contributions, c.contributors,
         rank() over (order by c.contributions desc)
  from counted c join public.municipalities m on m.id = c.municipality_id
  order by c.contributions desc, m.name, m.id;
$$;
revoke all on function public.reviewed_report_participation() from public;
grant execute on function public.reviewed_report_participation() to anon, authenticated;

-- Both projections use the member's existing RLS-protected ledger.
create function public.my_reviewed_report_achievements()
returns table (achievement text)
language sql stable security invoker set search_path = '' as $$
  with own_awards as (
    select a.occurred_at
    from public.report_points_ledger a
    where a.beneficiary = (select auth.uid()) and a.amount > 0
      and not exists (
        select 1 from public.report_points_ledger reversal
        where reversal.reverses_id = a.id and reversal.beneficiary = a.beneficiary
      )
  )
  select 'First Report'::text where exists (select 1 from own_awards)
  union all
  select 'Community Regular' where (
    select count(distinct date_trunc('week', occurred_at at time zone 'America/New_York')) from own_awards
  ) >= 4
  union all
  select 'Community Champion' where (select lifetime from public.my_report_points()) >= 1000;
$$;
revoke all on function public.my_reviewed_report_achievements() from public, anon;
grant execute on function public.my_reviewed_report_achievements() to authenticated;

create function public.my_report_points_activity()
returns table (event_id bigint, amount smallint, created_at timestamptz)
language sql stable security invoker set search_path = '' as $$
  select l.id, l.amount, l.created_at
  from public.report_points_ledger l
  where l.beneficiary = (select auth.uid()) and l.amount <> 0
  order by l.created_at desc, l.id desc
  limit 25;
$$;
revoke all on function public.my_report_points_activity() from public, anon;
grant execute on function public.my_report_points_activity() to authenticated;

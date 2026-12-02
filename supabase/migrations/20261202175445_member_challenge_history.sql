create function public.my_challenge_history()
returns table(week_start date,title text,goal smallint,approved bigint,pending bigint,points bigint,ends_at timestamptz)
language sql stable security definer set search_path='' as $$
  select w.week_start,concat_ws(' · ',w.title,t.name),w.goal,
    (select count(*) from public.community_challenge_report_actions(m.user_id,w.week_start,m.joined_at)),
    (select count(*) from (
      select s.created_at,s.municipality_id from public.submissions s where s.user_id=m.user_id and s.status='under_review'
      union all
      select a.created_at,a.municipality_id from public.public_space_assessments a where a.user_id=m.user_id and a.review_state='pending_review'
      union all
      select c.created_at,i.municipality_id from public.community_checks c join public.issues i on i.id=c.issue_id
      where c.user_id=m.user_id and not c.answer and c.review_status='pending'
    ) review where review.created_at>=m.joined_at and review.created_at<period.ends_at
      and (w.municipality_id is null or w.municipality_id=review.municipality_id)),
    coalesce((select sum(p.amount) from public.community_challenge_points p where p.user_id=m.user_id and p.week_start=w.week_start),0),
    period.ends_at
  from public.community_challenge_memberships m join public.community_challenge_weeks w using(week_start)
  left join public.municipalities t on t.id=w.municipality_id
  cross join lateral (select (w.week_start+7)::timestamp at time zone 'America/New_York' as ends_at) period
  where m.user_id=(select auth.uid()) order by w.week_start desc limit 12;
$$;
revoke all on function public.my_challenge_history() from public,anon;
grant execute on function public.my_challenge_history() to authenticated;

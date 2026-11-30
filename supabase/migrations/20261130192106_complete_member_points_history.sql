create function public.my_pending_points_estimate()
returns table(contributions bigint,maximum_points bigint)
language sql stable security definer set search_path = '' as $$
  with member as (select auth.uid() as id), reports as (
    select count(*) as n from public.submissions s cross join member m
    where s.user_id=m.id and s.status in ('under_review','accepted')
      and not exists(select 1 from public.report_reward_reviews r where r.submission_id=s.id)
      and not exists(select 1 from public.report_reward_denials d where d.submission_id=s.id)
  ), assessments as (
    select count(*) as n,coalesce(sum(case when a.assessment_mode='positive' then 5 else 20 end),0) as points
    from public.public_space_assessments a cross join member m
    where a.user_id=m.id and a.review_state='pending_review' and a.sampling_unit_id is not null
  ), checks as (
    select count(*) as n,coalesce(sum(case when c.answer then 15 else 5 end),0) as points
    from public.community_checks c cross join member m where c.user_id=m.id and c.review_status='pending'
  ), cleanups as (
    select count(*) as n from public.cleanup_submissions c cross join member m
    where c.member_id=m.id and c.state='pending'
  )
  select r.n+a.n+c.n+u.n,
    r.n*10+a.points+c.points+u.n*25+case when r.n>0 and not exists(
      select 1 from public.report_points_ledger where beneficiary=m.id and amount=25) then 15 else 0 end
  from reports r cross join assessments a cross join checks c cross join cleanups u cross join member m
  where m.id is not null;
$$;

create function public.my_community_points_activity()
returns table(event_id text,category text,amount smallint,created_at timestamptz)
language sql stable security invoker set search_path = '' as $$
  with events as (
    select 'report:'||l.id::text as event_id,'Reviewed report'::text as category,l.amount,l.created_at
    from public.report_points_ledger l where l.beneficiary=(select auth.uid())
    union all select 'assessment:'||l.id::text,'Public-space assessment',l.amount,l.created_at
    from public.assessment_points_ledger l where l.beneficiary=(select auth.uid())
    union all select 'verification:'||l.id::text,'Independent verification',l.amount,l.created_at
    from public.verification_points_ledger l where l.beneficiary=(select auth.uid())
    union all select 'cleanup:'||l.id::text,'Reviewed cleanup',l.amount,l.created_at
    from public.cleanup_points_ledger l where l.member_id=(select auth.uid())
    union all select 'challenge:'||l.id::text,'Weekly challenge',l.amount,l.created_at
    from public.community_challenge_points l where l.user_id=(select auth.uid())
    union all select 'referral:'||l.id::text,'Contributor referral',l.amount,l.created_at
    from public.member_referral_points l where l.inviter=(select auth.uid())
  )
  select e.event_id,e.category,e.amount,e.created_at from events e
  where e.amount<>0 order by e.created_at desc,e.event_id limit 50;
$$;
revoke all on function public.my_pending_points_estimate(),public.my_community_points_activity() from public,anon;
grant execute on function public.my_pending_points_estimate(),public.my_community_points_activity() to authenticated;

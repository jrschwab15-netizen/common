create function public.municipal_verified_outcomes(p_town text)
returns table(window_start date,window_end date,accepted_reports bigint,verified_open bigint,
  verified_fixes bigint,ack_count bigint,median_ack_hours numeric,fix_count bigint,
  median_fix_hours numeric,p90_fix_hours numeric,backlog_count bigint,median_backlog_age_hours numeric,
  contributor_count bigint,contributors_suppressed boolean)
language sql stable security definer set search_path = '' as $$
  with selected as (
    select m.id,((now() at time zone 'America/New_York')::date-89) as starts_on,
      ((now() at time zone 'America/New_York')::date+1) as ends_on
    from public.municipalities m where m.slug=p_town
  ), local_bounds as (
    select s.*,(s.starts_on::timestamp at time zone 'America/New_York') as starts_at,
      (s.ends_on::timestamp at time zone 'America/New_York') as ends_at
    from selected s
  ), receipts as (
    select distinct on(i.id) i.id,i.maintenance_status,r.destination,r.attempted_at as receipt
    from local_bounds b join public.issues i on i.municipality_id=b.id
    join public.routing_attempts r on r.issue_id=i.id and r.status='delivered' and r.attempted_at is not null
    where i.publication_status='published' and i.geo_status='eligible_verified'
    order by i.id,r.attempted_at,r.id
  ), outcomes as (
    select r.id,r.maintenance_status,r.receipt,
      (select min((e.private_detail->>'occurred_at')::timestamptz)
        from public.issue_events e
        where e.issue_id=r.id and e.event_type='verified_authority_acknowledgment'
          and e.private_detail->>'authority'=r.destination
          and (e.private_detail->>'occurred_at')::timestamptz>=r.receipt
      ) as acknowledged_at,
      (select min(e.occurred_at) from public.index_issue_events e
        where e.issue_id=r.id and e.kind='verified_fixed' and e.invalidated_at is null
          and e.occurred_at>=r.receipt
      ) as fixed_at
    from receipts r cross join local_bounds b
    where r.receipt>=b.starts_at and r.receipt<b.ends_at
  ), time_metrics as (
    select count(acknowledged_at) as ack_n,
      percentile_cont(.5) within group(order by extract(epoch from (acknowledged_at-receipt))/3600)
        filter(where acknowledged_at is not null) as ack_median,
      count(fixed_at) filter(where maintenance_status='verified_fixed') as fix_n,
      percentile_cont(.5) within group(order by extract(epoch from (fixed_at-receipt))/3600)
        filter(where fixed_at is not null and maintenance_status='verified_fixed') as fix_median,
      percentile_cont(.9) within group(order by extract(epoch from (fixed_at-receipt))/3600)
        filter(where fixed_at is not null and maintenance_status='verified_fixed') as fix_p90,
      count(*) filter(where maintenance_status in ('open','reopened')) as backlog_n,
      percentile_cont(.5) within group(order by extract(epoch from (now()-receipt))/3600)
        filter(where maintenance_status in ('open','reopened')) as backlog_median
    from outcomes
  ), identity_counts as (
    select count(distinct e.member_id) as contributor_n,
      count(*) filter(where e.kind='report') as report_n
    from public.community_contribution_events e cross join local_bounds b
    where e.municipality_id=b.id and e.active and e.occurred_at>=b.starts_at and e.occurred_at<b.ends_at
  ), case_counts as (
    select count(*) filter(where i.maintenance_status in ('open','reopened')) as open_n,
      count(*) filter(where i.maintenance_status='verified_fixed' and i.verified_fixed_at>=b.starts_at
        and i.verified_fixed_at<b.ends_at) as fix_n
    from public.issues i cross join local_bounds b
    where i.municipality_id=b.id and i.publication_status='published' and i.geo_status='eligible_verified'
  )
  select b.starts_on,b.ends_on,n.report_n,c.open_n,c.fix_n,
    case when t.ack_n not between 1 and 4 then t.ack_n end,
    case when t.ack_n>=5 then round(t.ack_median::numeric,1) end,
    case when t.fix_n not between 1 and 4 then t.fix_n end,
    case when t.fix_n>=5 then round(t.fix_median::numeric,1) end,
    case when t.fix_n>=5 then round(t.fix_p90::numeric,1) end,
    case when t.backlog_n not between 1 and 4 then t.backlog_n end,
    case when t.backlog_n>=5 then round(t.backlog_median::numeric,1) end,
    case when n.contributor_n not between 1 and 4 then n.contributor_n end,
    n.contributor_n between 1 and 4
  from local_bounds b cross join time_metrics t cross join identity_counts n cross join case_counts c;
$$;
revoke all on function public.municipal_verified_outcomes(text) from public;
grant execute on function public.municipal_verified_outcomes(text) to anon,authenticated;

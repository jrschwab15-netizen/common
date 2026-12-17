-- Public updates always derive their town and provenance from an approved meeting.
alter table public.civic_flags drop constraint civic_flags_flag_check;
alter table public.civic_flags add constraint civic_flags_flag_check check
 (flag in ('civic_enabled','recaps_enabled','polls_enabled','plus_enabled','pro_enabled','year_enabled'));
alter table public.member_community_preferences add column civic_frequency text not null default 'daily'
 check(civic_frequency in ('daily','sunday'));
create table public.civic_live (
 meeting_id uuid primary key references public.civic_meetings, active boolean not null,
 articles jsonb not null check(jsonb_typeof(articles)='array'),updated_at timestamptz not null default now());
create table public.civic_activity (
 member_id uuid not null references auth.users on delete cascade,municipality_id uuid not null references public.municipalities,
 action text not null check(action in ('visit','share','recap','email_open','email_click','unsubscribe')),
 topic text not null default '',day date not null default current_date,seen_at timestamptz not null default now(),
 primary key(member_id,municipality_id,action,day,topic));
create table public.civic_dispatch (
 member_id uuid not null references auth.users on delete cascade,day date not null, job_ids uuid[] not null,
 variant int not null check(variant in (0,1)), sent_at timestamptz,primary key(member_id,day));
alter table public.civic_live enable row level security;
alter table public.civic_activity enable row level security;
alter table public.civic_dispatch enable row level security;
revoke all on public.civic_live,public.civic_activity,public.civic_dispatch from public,anon,authenticated;
grant all on public.civic_live,public.civic_activity,public.civic_dispatch to service_role;

create view public.vote_night with(security_barrier=true) as
 select b.municipality_id,b.name,m.id,m.scheduled_at,m.minutes_approved_at,l.updated_at,l.articles,s.url
 from public.civic_live l join public.civic_meetings m on m.id=l.meeting_id
 join public.civic_bodies b on b.id=m.body_id join public.municipal_sources s on s.id=m.source_id
 where s.review_status='approved' and s.municipality_id=b.municipality_id and l.active
 and m.status<>'cancelled' and l.updated_at>now()-interval '18 hours'
 and public.civic_enabled_for(b.municipality_id,'civic_enabled');
grant select on public.vote_night to anon,authenticated,service_role;

create function public.update_vote_night(actor_id uuid,meeting uuid,is_live boolean,entries jsonb)
returns void language plpgsql set search_path='' as $$
begin
 if jsonb_array_length(entries)>150 or exists(
 select from jsonb_array_elements(entries) e where coalesce(e->>'state','') not in ('next','now','passed','failed','deferred')
 or jsonb_typeof(e->'title') is distinct from 'string' or length(trim(e->>'title')) not between 1 and 200)
 or not exists(select from public.civic_meetings m join public.municipal_sources s on s.id=m.source_id
 where m.id=meeting and s.review_status='approved') then raise exception 'Invalid meeting update'; end if;
 insert into public.civic_live values(meeting,is_live,entries,now()) on conflict(meeting_id)
 do update set active=excluded.active,articles=excluded.articles,updated_at=now();
 insert into public.admin_audit_log(actor,action,object_id,reason,detail)
 values(actor_id,'vote_night',meeting,'Updated meeting coverage',jsonb_build_object('active',is_live,'articles',entries));
end $$;

-- Visits are scoped to signed-in members. Do not expose individual activity.
create function public.civic_touch(town uuid,kind text,topic_name text default '')
returns int language plpgsql security definer set search_path='' as $$
declare previous timestamptz; result int:=0;
begin
 if auth.uid() is null or kind not in ('visit','share','recap') or length(topic_name)>60 then raise exception 'Invalid event'; end if;
 select max(seen_at) into previous from public.civic_activity where member_id=auth.uid() and municipality_id=town and action='visit';
 if kind='visit' and previous is not null and public.civic_enabled_for(town,'civic_enabled') then
 select count(*) into result from (
 select p.id from public.civic_publications p where p.municipality_id=town and p.published_at>previous
 and (p.kind='explainer' or public.civic_enabled_for(town,'recaps_enabled'))
 union all select l.id from public.vote_night l where l.municipality_id=town and l.updated_at>previous
 union all select e.id from public.civic_events e join public.civic_items i on i.id=e.item_id
 join public.civic_threads t on t.id=i.thread_id where i.municipality_id=town and e.published and i.published
 and i.merged_into is null and t.published and e.recorded_at>previous) a;
 end if;
 insert into public.civic_activity(member_id,municipality_id,action,topic) values(auth.uid(),town,kind,topic_name)
 on conflict(member_id,municipality_id,action,day,topic) do update set seen_at=now();
 return result;
end $$;
alter table public.civic_events add column recorded_at timestamptz not null default now();
create function public.set_digest(frequency text) returns void language sql security definer set search_path='' as $$
 insert into public.member_community_preferences(user_id,civic_frequency) values(auth.uid(),frequency)
 on conflict(user_id) do update set civic_frequency=excluded.civic_frequency
$$;
revoke all on function public.civic_touch(uuid,text,text),public.set_digest(text),public.update_vote_night(uuid,uuid,boolean,jsonb) from public,anon,authenticated;
grant execute on function public.civic_touch(uuid,text,text),public.set_digest(text) to authenticated;
grant execute on function public.update_vote_night(uuid,uuid,boolean,jsonb) to service_role;

create view public.civic_year with(security_barrier=true) as
 select b.municipality_id,extract(year from m.scheduled_at at time zone 'America/New_York')::int as year,
 count(distinct m.id) as meetings,count(distinct m.id) filter(where m.minutes_posted_at is not null) as minutes,
 count(distinct b.id) as boards
 from public.civic_meetings m join public.civic_bodies b on b.id=m.body_id
 join public.municipal_sources s on s.id=m.source_id and s.municipality_id=b.municipality_id
 where m.status='held' and s.review_status='approved' and public.civic_enabled_for(b.municipality_id,'year_enabled')
 and public.civic_enabled_for(b.municipality_id,'civic_enabled') group by 1,2;
grant select on public.civic_year to anon,authenticated;
create view public.civic_base_metrics as
 with visits as (select *,min(day) over(partition by member_id,municipality_id) first_day
 from public.civic_activity where action='visit')
 select m.id municipality_id,
 (select count(distinct v.member_id) from visits v join public.civic_follows f using(member_id,municipality_id)
 where v.municipality_id=m.id and v.day>current_date-7) weekly_active_followers,
 (select round(count(*)::numeric/nullif(count(distinct member_id),0),2) from public.civic_follows where municipality_id=m.id) follows_per_member,
 (select count(*) from visits where municipality_id=m.id and day=first_day+7) day_7_returns,
 (select count(*) from visits where municipality_id=m.id and day=first_day+30) day_30_returns,
 (select count(*) from public.civic_activity where municipality_id=m.id and action='share') share_days,
 (select count(distinct r.referee) from public.member_referrals r join public.civic_follows f on r.referee=f.member_id where f.municipality_id=m.id) referred_followers,
 (select count(*)*10.0 from public.civic_corrections where published and municipality_id=m.id)/
 nullif((select count(*) from public.civic_publications where municipality_id=m.id and kind='recap'),0) corrections_per_ten_recaps
 from public.municipalities m;
revoke all on public.civic_base_metrics from public,anon,authenticated;
grant select on public.civic_base_metrics to service_role;

create view public.stalled_candidates with(security_barrier=true) as
 select i.id,i.title,i.municipality_id,i.body_id,b.name board_name,i.proposed_on,i.external_hold,i.due_on,
 coalesce((select jsonb_agg(jsonb_build_object('occurred_on',e.occurred_on,'kind',e.kind))
 from public.civic_events e where e.published and e.item_id=i.id),'[]'::jsonb) civic_events
 from public.civic_items i join public.civic_threads t on t.id=i.thread_id and t.municipality_id=i.municipality_id
 left join public.civic_bodies b on b.id=i.body_id and b.municipality_id=i.municipality_id
 where i.published and t.published and i.merged_into is null and public.civic_enabled_for(i.municipality_id,'civic_enabled');
grant select on public.stalled_candidates to anon,authenticated;

alter table public.civic_outbox add column provider_id text,add column opened_at timestamptz,add column clicked_at timestamptz,add column cancelled_at timestamptz;
create index civic_pending on public.civic_outbox(member_id,created_at) where sent_at is null and cancelled_at is null;
create index civic_mail_id on public.civic_outbox(provider_id) where provider_id is not null;
create function public.stop_civic_mail() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if old.civic_alerts and not new.civic_alerts then
 insert into public.civic_activity(member_id,municipality_id,action,topic)
 select distinct member_id,municipality_id,'unsubscribe',topic from public.civic_outbox
 where member_id=new.user_id and sent_at>now()-interval '30 days' on conflict do nothing;
 update public.civic_outbox set cancelled_at=now() where member_id=new.user_id and sent_at is null;
 end if;return new;
end $$;
revoke all on function public.stop_civic_mail() from public,anon,authenticated;
create trigger stop_civic_mail after update of civic_alerts on public.member_community_preferences
 for each row execute function public.stop_civic_mail();

-- Keep Sunday jobs out of the daily queue. Exclude rows whose evidence or follow was withdrawn.
create view public.civic_due as
 select o.id,o.member_id,o.topic,o.path,o.created_at,o.municipality_id,m.name,p.civic_frequency,
 coalesce(e.summary,i.title,mt.name) as change,pub.sentences,pub.body_name,pub.minutes_approved_at
 from public.civic_outbox o join public.municipalities m on m.id=o.municipality_id
 join public.member_community_preferences p on p.user_id=o.member_id and p.civic_alerts
 left join public.civic_publications pub on o.path='/civic/recap/'||pub.id and pub.municipality_id=m.id
 left join public.civic_items i on o.path='/civic/items/'||i.id and i.municipality_id=m.id and i.published and i.merged_into is null
 left join public.civic_events e on o.event_key=o.topic||':'||e.id and e.item_id=i.id and e.published
 left join public.civic_meetings meeting on o.event_key='meeting:'||meeting.id and meeting.status='scheduled'
 left join public.civic_bodies mt on mt.id=meeting.body_id and mt.municipality_id=m.id
 where o.sent_at is null and o.cancelled_at is null
 and (p.civic_frequency='daily' or extract(isodow from now() at time zone 'America/New_York')=7)
 and (o.topic='street' or public.civic_enabled_for(m.id,'civic_enabled'))
 and (o.topic<>'recap' or (pub.id is not null and public.civic_enabled_for(m.id,'recaps_enabled')))
 and (o.path not like '/civic/items/%' or exists(select from public.civic_threads t where t.id=i.thread_id and t.published))
 and (o.topic not in ('vote','status') or e.id is not null)
 and (o.topic<>'meeting' or e.id is not null or mt.id is not null)
 and exists(select from public.civic_subscriptions s where s.member_id=o.member_id and s.active
 and (s.tier='pro' or o.topic not in ('agenda','permit','zoning')) and public.civic_enabled_for(m.id,s.tier||'_enabled'))
 and (case when o.topic='street' then exists(select from public.member_issue_follows f join public.issues j on j.id=f.issue_id
 where f.member_id=o.member_id and o.path='/issues/'||j.public_id and j.maintenance_status='verified_fixed')
 else exists(select from public.civic_follows f where f.member_id=o.member_id and f.municipality_id=m.id
 and (f.kind='town' or f.target in (i.id,i.thread_id,i.body_id,mt.id,(select body_id from public.civic_meetings where id=pub.meeting_id)))) end)
 and not exists(select from public.civic_dispatch d where d.member_id=o.member_id and d.day=(now() at time zone 'America/New_York')::date and d.sent_at is not null);
revoke all on public.civic_due from public,anon,authenticated;
grant select on public.civic_due to service_role;

create function public.claim_digest(member uuid,jobs uuid[]) returns jsonb language plpgsql set search_path='' as $$
declare today date:=(now() at time zone 'America/New_York')::date; slot public.civic_dispatch; invite uuid; joined int;
begin
 perform pg_advisory_xact_lock(hashtextextended(member::text,0));
 if cardinality(jobs)<1 or exists(select from unnest(jobs) j where not exists(select from public.civic_due where id=j and member_id=member)) then return null;end if;
 insert into public.civic_dispatch(member_id,day,job_ids,variant)
 values(member,today,jobs,coalesce((select 1-variant from public.civic_dispatch where member_id=member and sent_at is not null order by day desc limit 1),0))
 on conflict do nothing;
 select * into slot from public.civic_dispatch where member_id=member and day=today;
 if slot.sent_at is not null or slot.job_ids<>jobs then return null;end if;
 select code into invite from public.member_referral_codes where inviter=member and expires_at>now()+interval '7 days' order by issued_at desc limit 1;
 if invite is null then insert into public.member_referral_codes(inviter) values(member) returning code into invite; end if;
 select count(*) into joined from public.member_referrals where inviter=member;
 return jsonb_build_object('day',today,'variant',slot.variant,'invite',invite,'joined',joined);
end $$;
create function public.finish_digest(member uuid,delivery_day date,provider text) returns void language plpgsql set search_path='' as $$
declare jobs uuid[];
begin
 update public.civic_dispatch set sent_at=now() where member_id=member and day=delivery_day and sent_at is null returning job_ids into jobs;
 update public.civic_outbox set sent_at=now(),provider_id=provider where member_id=member and id=any(jobs);
end $$;
revoke all on function public.claim_digest(uuid,uuid[]),public.finish_digest(uuid,date,text) from public,anon,authenticated;
grant execute on function public.claim_digest(uuid,uuid[]),public.finish_digest(uuid,date,text) to service_role;

create view public.civic_metrics as select m.*,
 (select round(100.0*count(distinct provider_id) filter(where opened_at is not null)/nullif(count(distinct provider_id),0),1)
 from public.civic_outbox where municipality_id=m.municipality_id and topic='recap') recap_open_pct,
 (select round(100.0*count(distinct provider_id) filter(where clicked_at is not null and opened_at is not null)/nullif(count(distinct provider_id) filter(where opened_at is not null),0),1)
 from public.civic_outbox where municipality_id=m.municipality_id and topic='recap') recap_click_to_open_pct,
 (select jsonb_object_agg(topic,n) from (select topic,count(*) n from public.civic_activity where action='unsubscribe' and municipality_id=m.municipality_id group by topic) u) unsubscribes_by_recent_topic
 from public.civic_base_metrics m;
revoke all on public.civic_metrics from public,anon,authenticated;
grant select on public.civic_metrics to service_role;

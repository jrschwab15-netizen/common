create table public.community_challenge_templates(title text primary key);
alter table public.community_challenge_templates enable row level security;
revoke all on public.community_challenge_templates from public,anon,authenticated;
grant select on public.community_challenge_templates to authenticated;
create policy challenge_template_admin on public.community_challenge_templates for select to authenticated
using ((select public.can_review_report_rewards()));
insert into public.community_challenge_templates values
('Community Scout'),('Winter Ready'),('Accessible Streets'),('Winter Walkability'),
('Spring Recovery'),('Earth Day Community Cup'),('Playground and Parks Month');
alter table public.community_challenge_weeks add column municipality_id uuid references public.municipalities;

create function public.schedule_challenge_template(p_week date,p_title text,p_town uuid)
returns void language plpgsql security definer set search_path='' as $$
declare local_week date:=date_trunc('week',now() at time zone 'America/New_York')::date;
begin
  if not public.can_review_report_rewards() then raise insufficient_privilege; end if;
  if p_week is null or p_week<local_week or extract(isodow from p_week)<>1
    or not exists(select from public.community_challenge_templates where title=p_title)
  then raise exception 'Choose a template and a current or future Monday'; end if;
  insert into public.community_challenge_weeks(week_start,title,municipality_id) values(p_week,p_title,p_town)
    on conflict(week_start) do nothing;
  if found then
    insert into public.admin_audit_log(actor,action,reason,detail)
    values(auth.uid(),'publish_community_challenge','Scheduled weekly challenge',
      jsonb_build_object('week_start',p_week,'title',p_title,'municipality_id',p_town));
  elsif not exists(select from public.community_challenge_weeks where week_start=p_week and title=p_title
    and municipality_id is not distinct from p_town)
  then raise exception 'A different challenge is already scheduled that week'; end if;
end;
$$;
revoke all on function public.schedule_challenge_template(date,text,uuid) from public,anon;
grant execute on function public.schedule_challenge_template(date,text,uuid) to authenticated;

create or replace function public.community_challenge_report_actions(p_member uuid,p_week date,p_joined_at timestamptz)
returns table(occurred_at timestamptz,submission_id uuid)
language sql stable security invoker set search_path='' as $$
  select e.occurred_at,e.source_id from public.community_contribution_events e
  join public.community_challenge_weeks w on w.week_start=p_week
    and (w.municipality_id is null or w.municipality_id=e.municipality_id)
  where e.member_id=p_member and e.active and e.kind in ('report','assessment','positive','confirmation')
    and e.occurred_at>=p_joined_at and e.occurred_at >= (p_week::timestamp at time zone 'America/New_York')
    and e.occurred_at < ((p_week+7)::timestamp at time zone 'America/New_York');
$$;

create or replace function public.current_community_challenge()
returns table (week_start date,title text,goal smallint,reward smallint,joined boolean,progress bigint,completed boolean)
language sql stable security definer set search_path='' as $$
  select w.week_start,concat_ws(' · ',w.title,t.name),w.goal,w.reward,m.joined_at is not null,
    (select count(*) from public.community_challenge_report_actions(m.user_id,w.week_start,m.joined_at)),
    exists(select from public.community_challenge_points p where p.user_id=m.user_id and p.week_start=w.week_start
      group by p.user_id,p.week_start having sum(p.amount)=50)
  from public.community_challenge_weeks w left join public.municipalities t on t.id=w.municipality_id
  left join public.community_challenge_memberships m on m.week_start=w.week_start and m.user_id=auth.uid()
  where w.week_start=date_trunc('week',now() at time zone 'America/New_York')::date;
$$;

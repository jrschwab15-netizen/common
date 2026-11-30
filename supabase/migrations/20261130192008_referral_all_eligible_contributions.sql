create function public.reconcile_referral_contribution(p_kind text,p_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  contribution record;
  referral public.member_referrals;
  original public.member_referral_points;
  week_at timestamp;
  reward smallint :=25;
begin
  select * into contribution from public.community_contribution_events e
    where e.kind=p_kind and e.source_id=p_id;
  if not found or contribution.member_id is null then return; end if;
  select * into referral from public.member_referrals where referee=contribution.member_id;
  if not found then return; end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(contribution.member_id::text,711));
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(referral.inviter::text,513));

  select * into original from public.member_referral_points where referee=referral.referee and reverses_id is null;
  if found then
    if original.contribution_kind=p_kind and original.contribution_id=p_id and not contribution.active and original.amount>0 then
      insert into public.member_referral_points(referee,inviter,contribution_kind,contribution_id,occurred_at,amount,reverses_id)
      values(original.referee,original.inviter,original.contribution_kind,original.contribution_id,
        original.occurred_at,-original.amount,original.id)
      on conflict(reverses_id) do nothing;
    end if;
    return;
  end if;
  if not contribution.active then return; end if;

  week_at:=date_trunc('week',contribution.occurred_at at time zone 'America/New_York');
  if (select count(*) from public.member_referral_points where inviter=referral.inviter and amount>0
    and occurred_at >= (week_at at time zone 'America/New_York')
    and occurred_at < ((week_at+interval '7 days') at time zone 'America/New_York'))>=3 then reward:=0; end if;
  insert into public.member_referral_points(referee,inviter,contribution_kind,contribution_id,occurred_at,amount)
  values(referral.referee,referral.inviter,p_kind,p_id,contribution.occurred_at,reward);
end;
$$;

create function public.update_referral_from_contribution()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  kind text;
  identifier uuid;
begin
  case tg_table_name
    when 'report_points_ledger','report_reward_invalidations' then
      kind:='report'; identifier:=new.submission_id;
    when 'assessment_points_ledger','public_space_assessments' then
      if tg_table_name='assessment_points_ledger' then identifier:=new.assessment_id; else identifier:=new.id; end if;
      select case when a.assessment_mode='positive' then 'positive' else 'assessment' end into kind
      from public.public_space_assessments a where a.id=identifier;
    when 'verification_points_ledger','community_checks' then
      if tg_table_name='verification_points_ledger' then identifier:=new.check_id; else identifier:=new.id; end if;
      select case when c.answer then 'verified_fix' else 'confirmation' end into kind
      from public.community_checks c where c.id=identifier;
    when 'cleanup_points_ledger','cleanup_submissions' then
      kind:='cleanup';
      if tg_table_name='cleanup_points_ledger' then identifier:=new.cleanup_id; else identifier:=new.id; end if;
  end case;
  perform public.reconcile_referral_contribution(kind,identifier);
  return new;
end;
$$;

revoke all on function public.reconcile_referral_contribution(text,uuid),public.update_referral_from_contribution()
from public,anon,authenticated;

create trigger update_referral_from_report after insert on public.report_points_ledger
for each row execute function public.update_referral_from_contribution();
create trigger update_referral_from_invalid_report after insert on public.report_reward_invalidations
for each row execute function public.update_referral_from_contribution();
create trigger update_referral_from_assessment after insert on public.assessment_points_ledger
for each row execute function public.update_referral_from_contribution();
create trigger update_referral_from_verification after insert on public.verification_points_ledger
for each row execute function public.update_referral_from_contribution();
create trigger update_referral_from_cleanup after insert on public.cleanup_points_ledger
for each row execute function public.update_referral_from_contribution();
create trigger update_referral_from_invalid_assessment after update of review_state on public.public_space_assessments
for each row when(old.review_state='accepted' and new.review_state='rejected')
execute function public.update_referral_from_contribution();
create trigger update_referral_from_invalid_verification after update of review_status on public.community_checks
for each row when(old.review_status='accepted' and new.review_status='rejected')
execute function public.update_referral_from_contribution();
create trigger update_referral_from_invalid_cleanup after update of state on public.cleanup_submissions
for each row when(old.state='accepted' and new.state='declined')
execute function public.update_referral_from_contribution();

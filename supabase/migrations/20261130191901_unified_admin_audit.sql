create function public.admin_review_audit()
returns table(id uuid,action text,reason text,created_at timestamptz,actor uuid,object_id uuid)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.can_review_report_rewards() then raise insufficient_privilege; end if;
  return query select a.id,a.action,a.reason,a.created_at,a.actor,a.object_id
  from public.admin_audit_log a
  where a.action in (
    'approve_report_reward','deny_report_reward','reverse_report_reward','review_report_media',
    'review_space_assessment','review_independent_check','review_cleanup_submission','publish_community_challenge',
    'approve_founding_contributor_window','approve_index_sampling_frame','approve_index_method',
    'record_index_issue_evidence','publish_index_condition_snapshot','approve_verified_place',
    'record_verified_authority_update','merge_duplicate_issue','decide_report_correction'
  )
  order by a.created_at desc,a.id desc limit 100;
end;
$$;
revoke all on function public.admin_review_audit() from public,anon;
grant execute on function public.admin_review_audit() to authenticated;

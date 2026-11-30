create or replace function public.can_review_report_rewards()
returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce(claims ->> 'aal' = 'aal2', false)
    and public.has_report_moderator_access()
    and jsonb_path_exists(claims, '$.amr[*] ? (@.method == "otp" || @.method == "magiclink")')
    and jsonb_path_exists(claims, '$.amr[*] ? (@.method == "totp")')
    and exists (
      select 1 from auth.sessions session
      where session.id::text = claims ->> 'session_id'
        and session.user_id = (select auth.uid())
    )
  from (select auth.jwt() as claims) token;
$$;

create function public.report_reward_audit()
returns table (id uuid, action text, reason text, created_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.can_review_report_rewards() then
    raise insufficient_privilege using message = 'Moderator access with authenticator verification is required';
  end if;

  return query
    select entry.id, entry.action, entry.reason, entry.created_at
    from public.admin_audit_log entry
    where entry.action in ('approve_report_reward', 'deny_report_reward', 'reverse_report_reward')
    order by entry.created_at desc, entry.id desc
    limit 100;
end;
$$;
revoke all on function public.report_reward_audit() from public, anon;
grant execute on function public.report_reward_audit() to authenticated;

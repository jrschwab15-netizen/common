alter table public.community_checks add column private_photo_id uuid unique;

create function public.submit_independent_check_with_photo(p_public_id uuid,p_user uuid,p_answer boolean,p_note text,p_photo_id uuid)
returns uuid language plpgsql security invoker set search_path='' as $$
declare check_id uuid;
begin
  check_id:=public.submit_independent_check_with_note(p_public_id,p_user,p_answer,p_note);
  update public.community_checks set private_photo_id=p_photo_id where id=check_id;
  return check_id;
end;
$$;
revoke all on function public.submit_independent_check_with_photo(uuid,uuid,boolean,text,uuid) from public,anon,authenticated;
grant execute on function public.submit_independent_check_with_photo(uuid,uuid,boolean,text,uuid) to service_role;

create function public.can_review_verification_photo(p_id uuid)
returns boolean language sql stable security definer set search_path='' as $$
  select public.can_review_report_rewards() and exists (
    select from public.community_checks c where c.id=p_id and c.private_photo_id is not null
      and c.review_status in ('pending','accepted') and c.user_id<>(select auth.uid())
  );
$$;
revoke all on function public.can_review_verification_photo(uuid) from public,anon;
grant execute on function public.can_review_verification_photo(uuid) to authenticated;

create function public.verification_review_queue_with_evidence()
returns table(id uuid,public_id uuid,title text,answer boolean,state text,created_at timestamptz,note text,reopening boolean,has_photo boolean)
language sql stable security definer set search_path='' as $$
  select q.*,c.private_photo_id is not null
  from public.verification_review_queue_with_notes() q
  join public.community_checks c on c.id=q.id
  order by (q.state='pending') desc,q.created_at desc,q.id;
$$;
revoke all on function public.verification_review_queue_with_evidence() from public,anon;
grant execute on function public.verification_review_queue_with_evidence() to authenticated;

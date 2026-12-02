create function public.submit_independent_check_with_note(p_public_id uuid,p_user uuid,p_answer boolean,p_note text)
returns uuid language plpgsql security invoker set search_path='' as $$
declare check_id uuid;
begin
  if coalesce(length(p_note),0)>500 then raise exception 'Observation note exceeds 500 characters'; end if;
  check_id:=public.submit_independent_check(p_public_id,p_user,p_answer);
  if nullif(trim(p_note),'') is not null then
    update public.community_checks set note=trim(p_note) where id=check_id;
  end if;
  return check_id;
end;
$$;

revoke all on function public.submit_independent_check_with_note(uuid,uuid,boolean,text) from public,anon,authenticated;
grant execute on function public.submit_independent_check_with_note(uuid,uuid,boolean,text) to service_role;

create function public.verification_review_queue_with_notes()
returns table(id uuid,public_id uuid,title text,answer boolean,state text,created_at timestamptz,note text,reopening boolean)
language sql stable security definer set search_path='' as $$
  select q.id,q.public_id,q.title,q.answer,q.state,q.created_at,c.note,
    c.verification_phase like 'recurrence:%'
  from public.verification_review_queue() q
  join public.community_checks c on c.id=q.id
  order by (q.state='pending') desc,q.created_at desc,q.id;
$$;

revoke all on function public.verification_review_queue_with_notes() from public,anon;
grant execute on function public.verification_review_queue_with_notes() to authenticated;

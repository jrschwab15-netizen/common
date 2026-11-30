create table public.public_space_assessments (
  id uuid primary key default gen_random_uuid(),
  idempotency_key uuid not null unique,
  user_id uuid references auth.users on delete set null,
  municipality_id uuid not null references public.municipalities,
  place_name text not null check (length(trim(place_name)) between 2 and 120),
  place_type text not null check (place_type in ('park', 'playground', 'path', 'public facility')),
  cleanliness text not null check (cleanliness in ('clear', 'concern', 'unobserved')),
  maintenance text not null check (maintenance in ('clear', 'concern', 'unobserved')),
  access text not null check (access in ('clear', 'concern', 'unobserved')),
  check (cleanliness <> 'unobserved' or maintenance <> 'unobserved' or access <> 'unobserved'),
  receipt_hash text not null unique,
  created_at timestamptz not null default now()
);
alter table public.public_space_assessments enable row level security;
revoke all on public.public_space_assessments from public, anon, authenticated, service_role;
grant select, insert on public.public_space_assessments to service_role;

alter table public.public_space_assessments
  add column review_state text not null default 'pending_review'
    check (review_state in ('pending_review', 'accepted', 'rejected'));

create function public.assessment_review_queue()
returns table (id uuid, town text, place_name text, place_type text, cleanliness text,
  maintenance text, access text, review_state text, created_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.can_review_report_rewards() then
    raise insufficient_privilege using message = 'Moderator access with authenticator verification is required';
  end if;
  return query
    select a.id, m.name, a.place_name, a.place_type, a.cleanliness, a.maintenance, a.access, a.review_state, a.created_at
    from public.public_space_assessments a
    join public.municipalities m on m.id = a.municipality_id
    where a.review_state = 'pending_review'
      and a.user_id is distinct from (select auth.uid())
    order by a.created_at, a.id
    limit 100;
end;
$$;

create function public.review_space_assessment(p_id uuid, p_decision text, p_reason text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  assessment public.public_space_assessments;
  reviewer uuid := (select auth.uid());
begin
  if not public.can_review_report_rewards() then
    raise insufficient_privilege using message = 'Moderator access with authenticator verification is required';
  end if;
  if p_decision is null or p_decision not in ('accepted', 'rejected')
    or coalesce(length(trim(p_reason)), 0) not between 1 and 500 then
    raise exception 'A review decision and reason are required';
  end if;
  select * into strict assessment from public.public_space_assessments where id = p_id for update;
  if assessment.user_id = reviewer then
    raise insufficient_privilege using message = 'Independent review is required';
  end if;
  if assessment.review_state = p_decision then return; end if;
  if assessment.review_state <> 'pending_review' then raise exception 'This assessment was reviewed'; end if;
  update public.public_space_assessments set review_state = p_decision where id = p_id;
  insert into public.admin_audit_log (actor, action, object_id, reason, detail)
  values (reviewer, 'review_space_assessment', p_id, trim(p_reason), jsonb_build_object('decision', p_decision));
end;
$$;

revoke all on function public.assessment_review_queue(), public.review_space_assessment(uuid, text, text) from public, anon;
grant execute on function public.assessment_review_queue(), public.review_space_assessment(uuid, text, text) to authenticated;

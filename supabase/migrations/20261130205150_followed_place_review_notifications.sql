alter table public.member_notifications drop constraint member_notifications_event_type_check;
alter table public.member_notifications add constraint member_notifications_event_type_check
check(event_type in (
  'report_accepted','points_awarded','points_reversed','challenge_completed','challenge_points_reversed',
  'referral_awarded','referral_points_reversed','achievement_earned','verified_authority_delivery',
  'verified_authority_acknowledgment','authority_reported_completion','independent_fix_verified',
  'independent_reopen_verified','followed_place_updated'
));

create function public.notify_followed_place_review()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  place uuid;
begin
  if new.sampling_unit_id is null then return new; end if;

  select p.id into place
  from public.index_sampling_units unit
  join public.verified_public_places p on p.source_key=unit.source_key and p.municipality_id=new.municipality_id
  where unit.id=new.sampling_unit_id;
  if place is null then return new; end if;

  -- Match the profile's small-count suppression before announcing new observations.
  if (select count(*) from public.public_space_assessments a
      join public.index_sampling_units u on u.id=a.sampling_unit_id
      join public.verified_public_places p on p.id=place and p.source_key=u.source_key
      where a.municipality_id=p.municipality_id and a.review_state='accepted')<5
  then return new; end if;

  insert into public.member_notifications(user_id,event_type,source_id)
  select f.member_id,'followed_place_updated','assessment:'||new.id::text
  from public.member_place_follows f where f.place_id=place
    and not exists(select 1 from public.member_community_preferences settings
      where settings.user_id=f.member_id and not settings.in_app_notifications)
  on conflict(user_id,event_type,source_id) do nothing;
  return new;
end;
$$;
revoke all on function public.notify_followed_place_review() from public,anon,authenticated;
create trigger notify_followed_place_review
after update of review_state on public.public_space_assessments
for each row when(old.review_state is distinct from new.review_state and new.review_state='accepted')
execute function public.notify_followed_place_review();

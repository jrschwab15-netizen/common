begin;
do $$
declare
  town uuid;
  assessment uuid;
begin
  select id into strict town from public.municipalities order by id limit 1;
  insert into public.public_space_assessments(idempotency_key, municipality_id, place_name, place_type,
    cleanliness, maintenance, access, receipt_hash)
  values (gen_random_uuid(), town, 'Fixture park', 'park', 'clear', 'unobserved', 'concern', gen_random_uuid()::text)
  returning id into assessment;
  if (select review_state from public.public_space_assessments where id = assessment) <> 'pending_review' then
    raise exception 'Assessment skipped review';
  end if;

  begin
    perform public.assessment_review_queue();
    raise exception 'Unauthenticated moderation queue access';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.review_space_assessment(assessment, 'accepted', 'Fixture');
    raise exception 'Unauthenticated moderation decision';
  exception when insufficient_privilege then null;
  end;
  if has_table_privilege('anon', 'public.public_space_assessments', 'select')
    or has_table_privilege('authenticated', 'public.public_space_assessments', 'update') then
    raise exception 'Assessment table access exceeds expected scope';
  end if;
end;
$$;
rollback;

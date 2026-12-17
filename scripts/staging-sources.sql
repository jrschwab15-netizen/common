-- Install ONLY in the disposable staging project, outside the release migrations.
alter table public.municipal_sources add column if not exists auto_approved boolean not null default false;
create or replace function public.stage_discovery(batch jsonb) returns int
language plpgsql set search_path='' as $$
declare n int;
begin
 perform public.stage_municipal_sources(batch);
 update public.municipal_sources s set auto_approved=true,review_status='approved',reviewed_at=now()
 from public.municipalities m, public.pilot_cohort_members c,
 jsonb_array_elements(batch) p, lateral jsonb_array_elements(p->'sources') l
 where s.municipality_id=m.id and m.id=c.municipality_id and c.cohort='inside-95'
 and lower(m.name)=lower(p->>'town') and s.url=l->>'url' and s.kind=l->>'kind'
 and s.body=l->>'body' and s.review_status='pending' and s.robots_allowed is not false;
 get diagnostics n=row_count;
 return n;
end $$;
revoke all on function public.stage_discovery(jsonb) from public,anon,authenticated;
grant execute on function public.stage_discovery(jsonb) to service_role;

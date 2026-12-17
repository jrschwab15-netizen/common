-- These filtered projections need owner access to private source rows.
-- Public clients should have only SELECT even on projects with permissive defaults.
revoke all on public.vote_night,public.civic_year,public.stalled_candidates,
 public.civic_effective_flags,public.civic_public_meetings,public.civic_source_links,
 public.civic_coverage,public.pulse_results from public,anon,authenticated;
grant select on public.vote_night,public.civic_year,public.stalled_candidates,
 public.civic_effective_flags,public.civic_public_meetings,public.civic_source_links,
 public.civic_coverage,public.pulse_results to anon,authenticated;


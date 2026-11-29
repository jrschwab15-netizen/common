alter table public.submissions
  add column photo_use_acknowledged_at timestamptz;

comment on column public.submissions.photo_use_acknowledged_at is
  'Private timestamp for explicit acknowledgement of potential photo use in a town cleanliness report or public forum.';

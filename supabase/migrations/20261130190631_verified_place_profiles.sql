create table public.verified_public_places (
  id uuid primary key default gen_random_uuid(),
  municipality_id uuid not null references public.municipalities,
  source_key text not null check(length(trim(source_key)) between 1 and 200),
  name text not null check(length(trim(name)) between 2 and 120),
  place_type text not null check(place_type in ('park','playground','path','public facility')),
  latitude numeric not null check(latitude between 41 and 43),
  longitude numeric not null check(longitude between -74 and -69),
  official_source text not null check(official_source ~ '^https://[^[:space:]]+$'),
  source_version text not null check(length(trim(source_version)) between 1 and 80),
  reviewed_at timestamptz not null default now(),
  reviewed_by uuid not null references auth.users,
  unique(municipality_id,source_key)
);
alter table public.verified_public_places enable row level security;
revoke all on public.verified_public_places from public,anon,authenticated;

create function public.approve_verified_place(p_town text,p_source_key text,p_name text,p_type text,
  p_lat numeric,p_lng numeric,p_source text,p_version text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  town public.municipalities;
  place uuid;
begin
  if not public.can_review_report_rewards() then raise insufficient_privilege; end if;
  select * into strict town from public.municipalities where slug=p_town;
  if p_lat is null or p_lng is null or not extensions.st_covers(town.boundary,
    extensions.st_setsrid(extensions.st_makepoint(p_lng::double precision,p_lat::double precision),4326))
  then raise exception 'Official coordinates must fall inside the selected municipality'; end if;
  insert into public.verified_public_places(municipality_id,source_key,name,place_type,latitude,longitude,
    official_source,source_version,reviewed_by)
  values(town.id,trim(p_source_key),trim(p_name),p_type,p_lat,p_lng,trim(p_source),trim(p_version),(select auth.uid()))
  on conflict(municipality_id,source_key) do update set
    name=excluded.name,place_type=excluded.place_type,latitude=excluded.latitude,longitude=excluded.longitude,
    official_source=excluded.official_source,source_version=excluded.source_version,
    reviewed_by=excluded.reviewed_by,reviewed_at=now()
  returning id into place;
  insert into public.admin_audit_log(actor,action,object_id,reason,detail)
  values((select auth.uid()),'approve_verified_place',place,'Approved an official public place record',
    jsonb_build_object('source',p_source,'version',p_version));
  return place;
end;
$$;

create function public.municipality_verified_places(p_town text)
returns table(id uuid,name text,place_type text)
language sql stable security definer set search_path = '' as $$
  select p.id,p.name,p.place_type
  from public.verified_public_places p join public.municipalities m on m.id=p.municipality_id
  where m.slug=p_town order by p.name,p.id limit 200;
$$;

create function public.verified_place_profile(p_id uuid)
returns table(id uuid,name text,place_type text,town text,town_slug text,latitude numeric,longitude numeric,
  official_source text,source_version text,reviewed_at timestamptz,observations bigint,last_observed timestamptz)
language sql stable security definer set search_path = '' as $$
  select p.id,p.name,p.place_type,m.name,m.slug,p.latitude,p.longitude,p.official_source,p.source_version,p.reviewed_at,
    case when observations.total between 1 and 4 then null else observations.total end,
    case when observations.total>=5 then observations.last_seen end
  from public.verified_public_places p join public.municipalities m on m.id=p.municipality_id
  cross join lateral (
    select count(*) as total,max(a.created_at) as last_seen
    from public.public_space_assessments a
    join public.index_sampling_units u on u.id=a.sampling_unit_id
    where a.municipality_id=p.municipality_id and u.source_key=p.source_key and a.review_state='accepted'
  ) observations
  where p.id=p_id;
$$;

create table public.member_place_follows(
  member_id uuid references auth.users on delete cascade,
  place_id uuid references public.verified_public_places on delete cascade,
  primary key(member_id,place_id)
);
create index member_place_follows_place on public.member_place_follows(place_id);
alter table public.member_place_follows enable row level security;
revoke all on public.member_place_follows from public,anon,authenticated;

create function public.is_following_place(p_place uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists(select 1 from public.member_place_follows where member_id=(select auth.uid()) and place_id=p_place);
$$;

create function public.set_place_follow(p_place uuid,p_follow boolean)
returns boolean language plpgsql security definer set search_path = '' as $$
declare member uuid := (select auth.uid());
begin
  if member is null then raise insufficient_privilege; end if;
  if p_follow then
    insert into public.member_place_follows(member_id,place_id) values(member,p_place) on conflict do nothing;
  else
    delete from public.member_place_follows where member_id=member and place_id=p_place;
  end if;
  return coalesce(p_follow,false);
end;
$$;

create function public.my_followed_places()
returns table(id uuid,name text,town text)
language sql stable security definer set search_path = '' as $$
  select p.id,p.name,m.name from public.member_place_follows f
  join public.verified_public_places p on p.id=f.place_id
  join public.municipalities m on m.id=p.municipality_id
  where f.member_id=(select auth.uid()) order by p.name,p.id limit 100;
$$;
revoke all on function public.approve_verified_place(text,text,text,text,numeric,numeric,text,text),
  public.municipality_verified_places(text),public.verified_place_profile(uuid),
  public.is_following_place(uuid),public.set_place_follow(uuid,boolean),public.my_followed_places() from public,anon;
grant execute on function public.approve_verified_place(text,text,text,text,numeric,numeric,text,text),
  public.is_following_place(uuid),public.set_place_follow(uuid,boolean),public.my_followed_places() to authenticated;
grant execute on function public.municipality_verified_places(text),public.verified_place_profile(uuid) to anon,authenticated;

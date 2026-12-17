create table public.pilot_cohorts (
  slug text primary key, data_source_id uuid not null references public.data_sources
);
create table public.pilot_cohort_members (
  cohort text references public.pilot_cohorts, municipality_id uuid references public.municipalities,
  primary key(cohort,municipality_id)
);
alter table public.municipalities
  add column government_form text check (government_form in ('mayor_council','manager_council','mayor_manager_council','rep_town_meeting','open_town_meeting')),
  add column government_source_id uuid references public.data_sources,
  add constraint government_provenance check ((government_form is null)=(government_source_id is null));

do $$
declare sid uuid; mid uuid; item record;
begin
  insert into public.data_sources(key,name,url,version,checksum,metadata)
    values('inside-95','Owner supplied pilot CSV','https://github.com/jrschwab15-netizen/common/blob/9bc608478edd79252876af9658b9b3f4f6478baf/docs/redesign/inside-95-towns.csv',
    '2026-12-17','fa32bb28338379039e5fa93f7aa7596f6cbfd3326d13a3e2b6d2daec2a2d9c48','{"retrieved_at":"2026-12-17"}') returning id into sid;
  insert into public.pilot_cohorts values ('inside-95',sid);
  for item in select * from (values
('Arlington','rep_town_meeting'),
('Belmont','rep_town_meeting'),
('Boston','mayor_council'),
('Braintree','mayor_council'),
('Brookline','rep_town_meeting'),
('Burlington','rep_town_meeting'),
('Cambridge','mayor_manager_council'),
('Canton','open_town_meeting'),
('Chelsea','manager_council'),
('Dedham','rep_town_meeting'),
('Everett','mayor_council'),
('Lexington','rep_town_meeting'),
('Lynn','mayor_council'),
('Lynnfield','open_town_meeting'),
('Malden','mayor_council'),
('Marblehead','open_town_meeting'),
('Medford','mayor_council'),
('Melrose','mayor_council'),
('Milton','rep_town_meeting'),
('Nahant','open_town_meeting'),
('Needham','rep_town_meeting'),
('Newton','mayor_council'),
('Peabody','mayor_council'),
('Quincy','mayor_council'),
('Randolph','manager_council'),
('Reading','rep_town_meeting'),
('Revere','mayor_council'),
('Salem','mayor_council'),
('Saugus','rep_town_meeting'),
('Somerville','mayor_council'),
('Stoneham','open_town_meeting'),
('Swampscott','rep_town_meeting'),
('Wakefield','open_town_meeting'),
('Waltham','mayor_council'),
('Watertown','manager_council'),
('Wellesley','rep_town_meeting'),
('Weston','open_town_meeting'),
('Westwood','open_town_meeting'),
('Winchester','rep_town_meeting'),
('Winthrop','manager_council'),
('Woburn','mayor_council')
  ) as pilot(town,form) loop
    select id into strict mid from public.municipalities where state_code='MA' and lower(name)=lower(item.town);
    insert into public.pilot_cohort_members values ('inside-95',mid);
    update public.municipalities set government_form=item.form,government_source_id=sid where id=mid;
  end loop;
end $$;

create table public.municipal_sources(
  id uuid primary key default gen_random_uuid(),
  municipality_id uuid not null references public.municipalities,
  kind text not null check(kind in ('official_site','meeting_portal','agendas','minutes','video','budget','warrant_or_docket','annual_report','records_portal','bylaws_or_code')),
  body text not null check(body in ('select_board','city_council','town_meeting','planning_board','school_committee','finance_committee','zba','other')),
  label text, url text not null check(url ~ '^https?://[^[:space:]]+$'),
  platform text not null check(platform in ('civicplus_agendacenter','legistar','granicus','civicclerk','boarddocs','primegov','escribe','novus','laserfiche_weblink','municode_meetings','ecode360','custom','unknown')),
  review_status text not null default 'pending' check(review_status in ('pending','approved','rejected')),
  reviewer uuid references auth.users on delete set null, reviewed_at timestamptz,
  robots_allowed boolean, last_http_status int, last_checked_at timestamptz,
  data_source_id uuid not null references public.data_sources,
  home_source_id uuid references public.data_sources,
  unique(municipality_id,kind,body,url)
);
create index municipal_sources_review on public.municipal_sources(review_status,municipality_id);
alter table public.pilot_cohorts enable row level security;
alter table public.pilot_cohort_members enable row level security;
alter table public.municipal_sources enable row level security;
revoke all on public.pilot_cohorts,public.pilot_cohort_members,public.municipal_sources from public,anon,authenticated;
grant all on public.pilot_cohorts,public.pilot_cohort_members,public.municipal_sources to service_role;
grant select(id,municipality_id,kind,body,label,url,platform,review_status,robots_allowed,last_http_status,last_checked_at,data_source_id,home_source_id) on public.municipal_sources to anon,authenticated;
create policy approved_links on public.municipal_sources for select to anon,authenticated using(review_status='approved');
create policy private_discovery on public.data_sources as restrictive for select to anon,authenticated
  using(key not like 'discovery:%' or exists(select 1 from public.municipal_sources s where s.data_source_id=data_sources.id or s.home_source_id=data_sources.id));

create function public.review_municipal_source(p_actor uuid,p_id uuid,p_status text,p_reason text)
returns void language plpgsql set search_path='' as $$
begin
  if p_status not in ('approved','rejected') or length(trim(coalesce(p_reason,'')))<3 then raise exception 'Invalid decision'; end if;
  update public.municipal_sources set review_status=p_status,reviewer=p_actor,reviewed_at=now()
    where id=p_id and review_status='pending';
  if not found then raise exception 'Source unavailable'; end if;
  insert into public.admin_audit_log(actor,action,object_id,reason) values(p_actor,'source_'||p_status,p_id,p_reason);
end $$;
revoke all on function public.review_municipal_source(uuid,uuid,text,text) from public,anon,authenticated;
grant execute on function public.review_municipal_source(uuid,uuid,text,text) to service_role;

-- Import only candidate links. Rediscovery cannot change a review decision.
create function public.stage_municipal_sources(batch jsonb)
returns int language plpgsql set search_path='' as $$
declare place jsonb; link jsonb; doc jsonb; mid uuid; sid uuid; home uuid; result int:=0; inserted int;
begin
  for place in select jsonb_array_elements(batch) loop
    select m.id into strict mid from public.municipalities m
      join public.pilot_cohort_members c on c.municipality_id=m.id
      where c.cohort='inside-95' and lower(m.name)=lower(place->>'town');
    for link in select jsonb_array_elements(place->'sources') loop
      home:=null;
      for doc in select value from jsonb_array_elements(jsonb_build_array(link->'home',link->'source')) where value <> 'null'::jsonb loop
        if not coalesce(doc->>'checksum' ~ '^[a-f0-9]{64}$',false) then raise exception 'Invalid checksum'; end if;
        insert into public.data_sources as ds(key,name,url,version,checksum,metadata)
          values('discovery:'||md5(doc::text),'Municipal directory discovery',doc->>'url',doc->>'retrieved_at',doc->>'checksum',doc)
          on conflict(key) do update set key=excluded.key returning id into sid;
        if doc=link->'home' then home:=sid; end if;
      end loop;
      if link->'source'->>'checksum' is null then raise exception 'Missing source'; end if;
      insert into public.municipal_sources(municipality_id,kind,body,label,url,platform,data_source_id,home_source_id,robots_allowed,last_http_status,last_checked_at)
        values(mid,link->>'kind',link->>'body',link->>'label',link->>'url',link->>'platform',sid,home,
          case when home is not null then true end,(link->'home'->>'status')::int,(link->'home'->>'retrieved_at')::timestamptz)
        on conflict(municipality_id,kind,body,url) do nothing;
      get diagnostics inserted=row_count;
      result:=result+inserted;
    end loop;
  end loop;
  return result;
end $$;
revoke all on function public.stage_municipal_sources(jsonb) from public,anon,authenticated;
grant execute on function public.stage_municipal_sources(jsonb) to service_role;

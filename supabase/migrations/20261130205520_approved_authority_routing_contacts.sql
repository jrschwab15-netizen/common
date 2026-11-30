create table public.approved_authority_contacts (
  id uuid primary key default gen_random_uuid(),
  municipality_id uuid not null references public.municipalities,
  category text not null check(length(trim(category)) between 2 and 120),
  authority_name text not null check(length(trim(authority_name)) between 2 and 120),
  destination_url text not null check(destination_url ~ '^https://[^[:space:]]+$'),
  official_source text not null check(official_source ~ '^https://[^[:space:]]+$'),
  reviewed_by uuid not null references auth.users,
  reviewed_at timestamptz not null default now(),
  unique(municipality_id,category,authority_name)
);
alter table public.approved_authority_contacts enable row level security;
revoke all on public.approved_authority_contacts from public,anon,authenticated;

create function public.approve_authority_contact(p_town text,p_category text,p_authority text,p_destination text,p_source text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare town uuid;
  contact uuid;
begin
  if not public.can_review_report_rewards() then raise insufficient_privilege; end if;
  select id into strict town from public.municipalities where slug=p_town;
  insert into public.approved_authority_contacts(municipality_id,category,authority_name,destination_url,official_source,reviewed_by)
  values(town,trim(p_category),trim(p_authority),trim(p_destination),trim(p_source),(select auth.uid()))
  on conflict(municipality_id,category,authority_name) do update
  set destination_url=excluded.destination_url,official_source=excluded.official_source,
      reviewed_by=excluded.reviewed_by,reviewed_at=now()
  returning id into contact;
  insert into public.admin_audit_log(actor,action,object_id,reason,detail)
  values((select auth.uid()),'approve_authority_contact',contact,'Approved official routing contact',
    jsonb_build_object('source',p_source,'category',p_category));
  return contact;
end;
$$;

create function public.case_authority_contacts(p_public_id uuid)
returns table(id uuid,authority_name text,destination_url text,reviewed_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select c.id,c.authority_name,c.destination_url,c.reviewed_at
  from public.issues i join public.approved_authority_contacts c
    on c.municipality_id=i.municipality_id and c.category=i.category
  where i.public_id=p_public_id and i.publication_status='published' and i.geo_status='eligible_verified'
  order by c.authority_name,c.id;
$$;

create function public.record_registered_authority_update(p_public_id uuid,p_contact uuid,p_kind text,
  p_source text,p_occurred_at timestamptz)
returns void language plpgsql security definer set search_path = '' as $$
declare authority text;
begin
  if not public.can_review_report_rewards() then raise insufficient_privilege; end if;
  select c.authority_name into authority from public.case_authority_contacts(p_public_id) c where c.id=p_contact;
  if authority is null then raise exception 'Choose an approved authority for this issue'; end if;
  perform public.record_verified_authority_update(p_public_id,p_kind,authority,p_source,p_occurred_at);
end;
$$;
revoke all on function public.approve_authority_contact(text,text,text,text,text),
  public.record_registered_authority_update(uuid,uuid,text,text,timestamptz) from public,anon;
grant execute on function public.approve_authority_contact(text,text,text,text,text),
  public.record_registered_authority_update(uuid,uuid,text,text,timestamptz) to authenticated;
revoke execute on function public.record_verified_authority_update(uuid,text,text,text,timestamptz) from authenticated;
revoke all on function public.case_authority_contacts(uuid) from public;
grant execute on function public.case_authority_contacts(uuid) to anon,authenticated;

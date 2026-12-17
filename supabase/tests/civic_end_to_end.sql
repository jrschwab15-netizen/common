-- Disposable PostGIS only. All test records roll back.
begin;
do $$
declare
 actor_id uuid:=gen_random_uuid(); town uuid; ds uuid; source uuid; board uuid; meeting uuid; doc uuid; item uuid; poll uuid; slot jsonb; jobs uuid[];
begin
 select id,data_source_id into strict town,ds from public.municipalities where slug='cambridge';
 insert into auth.users(id) values(actor_id);
 insert into public.municipal_sources(municipality_id,kind,body,url,platform,review_status,data_source_id)
 values(town,'agendas','planning_board','https://example.invalid/archives','custom','approved',ds) returning id into source;
 insert into public.civic_bodies(municipality_id,type,name,data_source_id)
 values(town,'planning_board','Example Planning Board',ds) returning id into board;
 insert into public.civic_meetings(body_id,source_id,scheduled_at,status,data_source_id)
 values(board,source,now()-interval '3 days','held',ds) returning id into meeting;
 insert into public.civic_documents(meeting_id,data_source_id,kind,url,storage_path,sha256,bytes,mime,page_count,needs_ocr)
 values(meeting,ds,'agenda','https://example.invalid/doc','fixture',repeat('a',64),1,'application/pdf',1,false) returning id into doc;
 item:=(public.civic_edit(actor_id,jsonb_build_object('document',doc,'operation','create','page',1,'title','Example library roof','date',current_date,'summary','Example repair')) ->> 'id')::uuid;
 perform public.civic_follow(actor_id,jsonb_build_object('kind','item','target',item,'follow',true));
 insert into public.member_community_preferences(user_id,civic_alerts) values(actor_id,true);
 perform public.civic_edit(actor_id,jsonb_build_object('document',doc,'operation','funded','item',item,'page',1,'date',current_date,'summary','Example vote'));
 if not exists(select from public.civic_outbox where member_id=actor_id and topic='vote') then raise exception 'Missing vote alert';end if;
 perform public.change_civic_flag(actor_id,town,'polls_enabled',true);
 insert into public.civic_polls(municipality_id,item_id,question,data_source_id,published,ends_at)
 values(town,item,'Example only?',ds,true,now()+interval '1 day') returning id into poll;
 if exists(select from public.pulse_results where id=poll) then raise exception 'Civic switch failed';end if;
 perform public.change_civic_flag(actor_id,town,'civic_enabled',true);

 perform public.update_vote_night(actor_id,meeting,true,'[{"state":"passed","title":"Example roof"}]');
 if not exists(select from public.vote_night where id=meeting) then raise exception 'Missing live coverage';end if;
 if exists(select from public.civic_year where municipality_id=town) then raise exception 'Year leaked';end if;
 perform public.change_civic_flag(actor_id,town,'year_enabled',true);
 if not exists(select from public.civic_year where municipality_id=town) then raise exception 'Missing year';end if;
 perform public.change_civic_flag(actor_id,town,'plus_enabled',true);
 insert into public.civic_subscriptions(member_id,subscription_id,tier,active) values(actor_id,'sub_fixture','plus',true);
 select array_agg(id) into jobs from public.civic_due where member_id=actor_id;
 if jobs is null then raise exception 'Missing due job';end if;
 slot:=public.claim_digest(actor_id,jobs);
 if slot is null or slot->>'invite' is null then raise exception 'Missing dispatch';end if;
 perform public.finish_digest(actor_id,(slot->>'day')::date,'fixture');
 if public.claim_digest(actor_id,jobs) is not null then raise exception 'Duplicate send';end if;
 insert into public.civic_poll_responses select poll,i::text,'yes' from generate_series(1,49)i;
 if not exists(select from public.pulse_results where id=poll and total=49 and yes is null) then raise exception 'Threshold leak';end if;
 insert into public.civic_addresses(user_id,municipality_id,address_hash,verified_at) values(actor_id,town,'fixture',now());
 perform public.civic_vote(actor_id,jsonb_build_object('poll',poll,'choice','no'));
 begin
  perform public.civic_vote(actor_id,jsonb_build_object('poll',poll,'choice','no'));
  raise exception 'Duplicate vote';
 exception when unique_violation then null;end;
 if not exists(select from public.pulse_results where id=poll and total=50 and yes=49 and no=1) then raise exception 'Wrong tally';end if;
end $$;
set local role anon;
do $$ begin
 if not exists(select from public.civic_items where title='Example library roof') then raise exception 'Public item missing';end if;
 if has_table_privilege('anon','public.civic_documents','select') then raise exception 'Private text exposed';end if;
end $$;
rollback;

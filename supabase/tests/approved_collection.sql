begin;
do $$
declare
 actor uuid:=gen_random_uuid();town uuid;ds uuid;sid uuid;bid uuid;mid uuid;proof uuid;u text;
begin
 select id,data_source_id into strict town,ds from public.municipalities where name='Lexington' and state_code='MA';
 insert into auth.users(id) values(actor);
 insert into public.municipal_sources(municipality_id,kind,body,url,platform,data_source_id)
 values(town,'agendas','planning_board','https://example.invalid/archive','custom',ds) returning id into sid;
 if exists(select from public.civic_collection_queue where id=sid) then raise exception 'Pending record queued';end if;
 update public.municipal_sources set review_status='approved' where id=sid;
 if exists(select from public.civic_collection_queue where id=sid) then raise exception 'Automatic staging decision queued';end if;
 update public.municipal_sources set review_status='pending' where id=sid;
 perform public.review_municipal_source(actor,sid,'approved','Confirmed archive');
 if not exists(select from public.civic_collection_queue where id=sid) then raise exception 'No collection';end if;
 insert into public.civic_source_runs(source_id,next_check,outcome,last_collected) values(sid,now()+interval '1 day','collected',now());
 if exists(select from public.civic_collection_queue where id=sid) or public.civic_enabled_for(town,'civic_enabled') then raise exception 'Premature activation';end if;
 insert into public.civic_bodies(municipality_id,type,name,data_source_id) values(town,'planning_board','Example board',ds) returning id into bid;
 for n in 1..2 loop
 u:='https://example.invalid/'||n;
 insert into public.data_sources(key,name,url,version,checksum,metadata) values('proof-'||n,'Fixture',u,'1',repeat('b',64),'{}') returning id into proof;
 insert into public.civic_meetings(body_id,source_id,scheduled_at,status,data_source_id)
 values(bid,sid,now()-n*interval '1 day','held',ds) returning id into mid;
 insert into public.civic_fetches(source_id,url,data_source_id,last_success) values(sid,u,proof,now());
 insert into public.civic_documents(meeting_id,data_source_id,kind,url,storage_path,sha256,bytes,mime,page_count,needs_ocr,verified_source_id)
 values(mid,proof,case when n=1 then 'agenda' else 'minutes' end,u,'fixture',repeat('b',64),1,'application/pdf',1,true,sid);
 if public.civic_enabled_for(town,'recaps_enabled') then raise exception 'Unreadable document counted';end if;
 update public.civic_documents set needs_ocr=false where meeting_id=mid;
 if not public.civic_enabled_for(town,'civic_enabled') then raise exception 'Missing civic access';end if;
 if public.civic_enabled_for(town,'recaps_enabled')<>(n=2) then raise exception 'Wrong recap threshold';end if;
 end loop;
 if public.civic_enabled_for(town,'polls_enabled') or public.civic_enabled_for(town,'plus_enabled') or public.civic_enabled_for(town,'pro_enabled') then raise exception 'Unrelated service enabled';end if;
 perform public.change_civic_flag(actor,town,'civic_enabled',false);
 if exists(select from public.civic_public_meetings where municipality_id=town) then raise exception 'Manual off ignored';end if;
 perform public.change_civic_flag(actor,town,'civic_enabled',null);
 update public.municipal_sources set review_status='rejected' where id=sid;
 if public.civic_enabled_for(town,'civic_enabled') or public.civic_enabled_for(town,'recaps_enabled') then raise exception 'Withdrawn evidence counted';end if;
 if has_table_privilege('anon','civic_source_runs','select') or has_table_privilege('authenticated','civic_collection_queue','select') then raise exception 'Private queue exposed';end if;
end $$;
rollback;

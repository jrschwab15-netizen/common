create function public.publish_index_snapshot_batch(p_frames uuid[],p_version text,p_window_end date,p_reason text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  selected uuid;
  published uuid[]:=array[]::uuid[];
  failure_code text;
begin
  if not public.can_review_report_rewards() then raise insufficient_privilege; end if;
  if coalesce(cardinality(p_frames),0) not between 1 and 351
    or array_position(p_frames,null) is not null
    or coalesce(length(trim(p_reason)),0) not between 1 and 500
  then raise exception 'Choose at least one frame and enter a publication reason'; end if;

  begin
    for selected in select distinct frame from unnest(p_frames) as frames(frame) order by frame loop
      published:=array_append(published,public.publish_index_condition_snapshot(selected,p_version,p_window_end));
    end loop;
    insert into public.admin_audit_log(actor,action,reason,detail)
    values((select auth.uid()),'publish_index_snapshot_batch',trim(p_reason),
      jsonb_build_object('window_end',p_window_end,'method',p_version,'snapshot_ids',published));
    return jsonb_build_object('published',true,'snapshots',published);
  exception when others then
    get stacked diagnostics failure_code=returned_sqlstate;
    insert into public.admin_audit_log(actor,action,reason,detail)
    values((select auth.uid()),'index_snapshot_batch_failed',trim(p_reason),
      jsonb_build_object('window_end',p_window_end,'method',p_version,'sqlstate',failure_code));
    return jsonb_build_object('published',false,'snapshots','[]'::jsonb);
  end;
end;
$$;
revoke all on function public.publish_index_snapshot_batch(uuid[],text,date,text) from public,anon;
grant execute on function public.publish_index_snapshot_batch(uuid[],text,date,text) to authenticated;
revoke execute on function public.publish_index_condition_snapshot(uuid,text,date) from authenticated;

create function public.preview_index_snapshot_batch(p_frames uuid[],p_version text,p_window_end date)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  candidate jsonb;
  preview_rows jsonb;
begin
  if not public.can_review_report_rewards() then raise insufficient_privilege; end if;
  -- Calculate through the publication path inside a subtransaction. Retain only its returned values.
  begin
    candidate:=public.publish_index_snapshot_batch(p_frames,p_version,p_window_end,'Preview');
    if not (candidate->>'published')::boolean then raise exception 'Could not calculate these frames'; end if;
    select jsonb_agg(jsonb_build_object('town',m.name,'status',s.status,'score',s.score,
      'covered',s.covered_units,'eligible',s.eligible_units,'observations',s.effective_observations)
      order by m.name,f.version) into preview_rows
      from jsonb_array_elements_text(candidate->'snapshots') ids(id)
      join public.index_condition_snapshots s on s.id=ids.id::uuid
      join public.index_sampling_frames f on f.id=s.frame_id
      join public.municipalities m on m.id=f.municipality_id;
    raise exception using errcode='CP001',message='Discard preview writes';
  exception when sqlstate 'CP001' then return preview_rows;
  end;
end;
$$;
revoke all on function public.preview_index_snapshot_batch(uuid[],text,date) from public,anon;
grant execute on function public.preview_index_snapshot_batch(uuid[],text,date) to authenticated;

create or replace function public.admin_review_audit()
returns table(id uuid,action text,reason text,created_at timestamptz,actor uuid,object_id uuid)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.can_review_report_rewards() then raise insufficient_privilege; end if;
  return query select a.id,a.action,a.reason,a.created_at,a.actor,a.object_id
  from public.admin_audit_log a
  order by a.created_at desc,a.id desc limit 100;
end;
$$;

create function public.accept_independent_check_with_private_photo(p_check uuid,p_reason text)
returns void language plpgsql security invoker set search_path='' as $$
begin
  if not public.can_review_verification_photo(p_check) then raise insufficient_privilege; end if;
  perform public.review_independent_check(p_check,'accepted',p_reason,
    'https://ourcommon.co/admin/?verification='||p_check::text);
end;
$$;
revoke all on function public.accept_independent_check_with_private_photo(uuid,text) from public,anon;
grant execute on function public.accept_independent_check_with_private_photo(uuid,text) to authenticated;

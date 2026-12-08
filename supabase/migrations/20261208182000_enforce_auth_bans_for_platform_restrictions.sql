-- Enforce developer-issued suspensions/bans at Supabase Auth as well as RLS.
create or replace function public.platform_set_account_restriction(
  p_user_id uuid,p_action text,p_reason text default null,p_duration_days integer default null
) returns void language plpgsql security definer set search_path to ''
as $function$
declare
  current_user_id uuid := (select auth.uid());
  event_kind text;
  clean_reason text := nullif(pg_catalog.btrim(coalesce(p_reason,'')),'');
begin
  if current_user_id is null or not exists(select 1 from public.platform_admins pa where pa.user_id=current_user_id) then raise exception 'غير مصرح: صلاحية المطوّر مطلوبة'; end if;
  if p_user_id is null or not exists(select 1 from auth.users u where u.id=p_user_id) then raise exception 'الحساب المطلوب غير موجود'; end if;
  if exists(select 1 from public.platform_admins pa where pa.user_id=p_user_id) then raise exception 'لا يمكن تقييد حساب مطوّر المنصة'; end if;
  if p_action not in ('warning','suspend','ban','unban') then raise exception 'الإجراء غير صحيح'; end if;
  if p_action<>'unban' and (clean_reason is null or char_length(clean_reason)<4 or char_length(clean_reason)>500) then raise exception 'اكتب سبباً واضحاً بين 4 و500 حرف'; end if;
  if p_action='warning' then event_kind:='account_warning';
  elsif p_action='suspend' then
    if p_duration_days is null or p_duration_days<1 or p_duration_days>365 then raise exception 'مدة التعليق يجب أن تكون من يوم إلى 365 يوماً'; end if;
    insert into public.platform_account_restrictions(user_id,status,reason,created_by,created_at,expires_at,revoked_by,revoked_at)
    values(p_user_id,'suspended',clean_reason,current_user_id,now(),now()+make_interval(days=>p_duration_days),null,null)
    on conflict(user_id) do update set status='suspended',reason=excluded.reason,created_by=excluded.created_by,created_at=now(),expires_at=excluded.expires_at,revoked_by=null,revoked_at=null;
    update auth.users set banned_until=now()+make_interval(days=>p_duration_days) where id=p_user_id;
    event_kind:='account_suspended';
  elsif p_action='ban' then
    insert into public.platform_account_restrictions(user_id,status,reason,created_by,created_at,expires_at,revoked_by,revoked_at)
    values(p_user_id,'banned',clean_reason,current_user_id,now(),null,null,null)
    on conflict(user_id) do update set status='banned',reason=excluded.reason,created_by=excluded.created_by,created_at=now(),expires_at=null,revoked_by=null,revoked_at=null;
    update auth.users set banned_until='infinity'::timestamptz where id=p_user_id;
    event_kind:='account_banned';
  else
    update public.platform_account_restrictions set revoked_by=current_user_id,revoked_at=now() where user_id=p_user_id and revoked_at is null;
    update auth.users set banned_until=null where id=p_user_id;
    event_kind:='account_unbanned';
  end if;
  insert into public.platform_security_events(actor_user_id,performed_by,event_type,reason,metadata,review_status,reviewed_by,reviewed_at)
  values(p_user_id,current_user_id,event_kind,coalesce(clean_reason,'رفع التقييد'),jsonb_build_object('action',p_action,'duration_days',p_duration_days),'reviewed',current_user_id,now());
end;
$function$;

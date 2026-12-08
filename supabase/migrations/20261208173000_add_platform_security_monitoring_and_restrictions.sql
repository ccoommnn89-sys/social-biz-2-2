-- Developer-only security monitoring and account restrictions for MADARIK.
create table if not exists public.platform_security_events (
  id uuid primary key default gen_random_uuid(),
  actor_user_id uuid references auth.users(id) on delete set null,
  performed_by uuid references auth.users(id) on delete set null,
  event_type text not null check (event_type in ('workspace_creation_blocked','account_warning','account_suspended','account_banned','account_unbanned')),
  reason text,
  metadata jsonb not null default '{}'::jsonb,
  review_status text not null default 'pending' check (review_status in ('pending','reviewed','dismissed')),
  reviewed_by uuid references auth.users(id) on delete set null,
  reviewed_at timestamptz,
  review_note text,
  created_at timestamptz not null default now()
);
create index if not exists platform_security_events_created_idx on public.platform_security_events(created_at desc);
create index if not exists platform_security_events_actor_idx on public.platform_security_events(actor_user_id,created_at desc);

create table if not exists public.platform_account_restrictions (
  user_id uuid primary key references auth.users(id) on delete cascade,
  status text not null check (status in ('suspended','banned')),
  reason text not null,
  created_by uuid not null references auth.users(id),
  created_at timestamptz not null default now(),
  expires_at timestamptz,
  revoked_by uuid references auth.users(id),
  revoked_at timestamptz
);
alter table public.platform_security_events enable row level security;
alter table public.platform_account_restrictions enable row level security;
revoke all on public.platform_security_events from anon, authenticated;
revoke all on public.platform_account_restrictions from anon, authenticated;
grant select on public.platform_security_events to authenticated;
grant select on public.platform_account_restrictions to authenticated;
drop policy if exists platform_security_events_developer_read on public.platform_security_events;
create policy platform_security_events_developer_read on public.platform_security_events for select to authenticated
using (exists (select 1 from public.platform_admins pa where pa.user_id=(select auth.uid())));
drop policy if exists platform_account_restrictions_read on public.platform_account_restrictions;
create policy platform_account_restrictions_read on public.platform_account_restrictions for select to authenticated
using (user_id=(select auth.uid()) or exists (select 1 from public.platform_admins pa where pa.user_id=(select auth.uid())));

create or replace function public.record_workspace_creation_attempt()
returns void language plpgsql security definer set search_path to ''
as $function$
declare current_user_id uuid := (select auth.uid());
begin
  if current_user_id is null then raise exception 'يجب تسجيل الدخول أولاً'; end if;
  if not (exists(select 1 from public.company_members cm where cm.user_id=current_user_id)
    or exists(select 1 from public.companies c where c.created_by=current_user_id)) then return; end if;
  if not exists(select 1 from public.platform_security_events e where e.actor_user_id=current_user_id
    and e.event_type='workspace_creation_blocked' and e.created_at>now()-interval '10 minutes') then
    insert into public.platform_security_events(actor_user_id,event_type,reason,metadata)
    values(current_user_id,'workspace_creation_blocked','محاولة إنشاء مساحة إضافية لحساب مرتبط بشركة',
      jsonb_build_object('source','workspace_creation_rpc_client'));
  end if;
end;
$function$;

create or replace function public.platform_review_security_event(p_event_id uuid,p_status text,p_note text default null)
returns void language plpgsql security definer set search_path to ''
as $function$
declare current_user_id uuid := (select auth.uid());
begin
  if current_user_id is null or not exists(select 1 from public.platform_admins pa where pa.user_id=current_user_id) then
    raise exception 'غير مصرح: صلاحية المطوّر مطلوبة'; end if;
  if p_status not in ('reviewed','dismissed') then raise exception 'حالة المراجعة غير صحيحة'; end if;
  update public.platform_security_events set review_status=p_status,reviewed_by=current_user_id,reviewed_at=now(),
    review_note=nullif(pg_catalog.btrim(coalesce(p_note,'')),'') where id=p_event_id;
  if not found then raise exception 'سجل المراجعة غير موجود'; end if;
end;
$function$;

create or replace function public.platform_set_account_restriction(p_user_id uuid,p_action text,p_reason text default null,p_duration_days integer default null)
returns void language plpgsql security definer set search_path to ''
as $function$
declare
  current_user_id uuid := (select auth.uid());
  event_kind text;
  clean_reason text := nullif(pg_catalog.btrim(coalesce(p_reason,'')),'');
begin
  if current_user_id is null or not exists(select 1 from public.platform_admins pa where pa.user_id=current_user_id) then
    raise exception 'غير مصرح: صلاحية المطوّر مطلوبة'; end if;
  if p_user_id is null or not exists(select 1 from auth.users u where u.id=p_user_id) then raise exception 'الحساب المطلوب غير موجود'; end if;
  if exists(select 1 from public.platform_admins pa where pa.user_id=p_user_id) then raise exception 'لا يمكن تقييد حساب مطوّر المنصة'; end if;
  if p_action not in ('warning','suspend','ban','unban') then raise exception 'الإجراء غير صحيح'; end if;
  if p_action<>'unban' and (clean_reason is null or char_length(clean_reason)<4 or char_length(clean_reason)>500) then
    raise exception 'اكتب سبباً واضحاً بين 4 و500 حرف'; end if;
  if p_action='warning' then event_kind:='account_warning';
  elsif p_action='suspend' then
    if p_duration_days is null or p_duration_days<1 or p_duration_days>365 then raise exception 'مدة التعليق يجب أن تكون من يوم إلى 365 يوماً'; end if;
    insert into public.platform_account_restrictions(user_id,status,reason,created_by,created_at,expires_at,revoked_by,revoked_at)
    values(p_user_id,'suspended',clean_reason,current_user_id,now(),now()+make_interval(days=>p_duration_days),null,null)
    on conflict(user_id) do update set status='suspended',reason=excluded.reason,created_by=excluded.created_by,created_at=now(),expires_at=excluded.expires_at,revoked_by=null,revoked_at=null;
    event_kind:='account_suspended';
  elsif p_action='ban' then
    insert into public.platform_account_restrictions(user_id,status,reason,created_by,created_at,expires_at,revoked_by,revoked_at)
    values(p_user_id,'banned',clean_reason,current_user_id,now(),null,null,null)
    on conflict(user_id) do update set status='banned',reason=excluded.reason,created_by=excluded.created_by,created_at=now(),expires_at=null,revoked_by=null,revoked_at=null;
    event_kind:='account_banned';
  else
    update public.platform_account_restrictions set revoked_by=current_user_id,revoked_at=now() where user_id=p_user_id and revoked_at is null;
    event_kind:='account_unbanned';
  end if;
  insert into public.platform_security_events(actor_user_id,performed_by,event_type,reason,metadata,review_status,reviewed_by,reviewed_at)
  values(p_user_id,current_user_id,event_kind,coalesce(clean_reason,'رفع التقييد'),jsonb_build_object('action',p_action,'duration_days',p_duration_days),'reviewed',current_user_id,now());
end;
$function$;

create or replace function public.platform_list_security_events()
returns table(id uuid,actor_user_id uuid,event_type text,reason text,metadata jsonb,review_status text,reviewed_at timestamptz,review_note text,created_at timestamptz,restriction_status text,restriction_expires_at timestamptz)
language plpgsql security definer set search_path to ''
as $function$
declare current_user_id uuid := (select auth.uid());
begin
  if current_user_id is null or not exists(select 1 from public.platform_admins pa where pa.user_id=current_user_id) then
    raise exception 'غير مصرح: صلاحية المطوّر مطلوبة'; end if;
  return query select e.id,e.actor_user_id,e.event_type,e.reason,e.metadata,e.review_status,e.reviewed_at,e.review_note,e.created_at,r.status,r.expires_at
    from public.platform_security_events e left join public.platform_account_restrictions r
      on r.user_id=e.actor_user_id and r.revoked_at is null and (r.expires_at is null or r.expires_at>now())
    order by e.created_at desc limit 250;
end;
$function$;

create or replace function public.get_my_platform_access_status()
returns table(status text,reason text,expires_at timestamptz)
language sql stable security definer set search_path to ''
as $function$
  select r.status,r.reason,r.expires_at from public.platform_account_restrictions r
  where r.user_id=(select auth.uid()) and r.revoked_at is null and (r.expires_at is null or r.expires_at>now()) limit 1;
$function$;

create or replace function private.has_company_role(target_company uuid,allowed_roles text[] default array['manager','supervisor','agent'])
returns boolean language sql stable security definer set search_path to ''
as $function$
  select not exists(select 1 from public.platform_account_restrictions r where r.user_id=(select auth.uid())
      and r.revoked_at is null and (r.expires_at is null or r.expires_at>now()) and r.status in ('suspended','banned'))
    and exists(select 1 from public.company_members cm where cm.company_id=target_company
      and cm.user_id=(select auth.uid()) and cm.role=any(allowed_roles));
$function$;

revoke all on function public.record_workspace_creation_attempt() from public,anon;
grant execute on function public.record_workspace_creation_attempt() to authenticated;
revoke all on function public.platform_review_security_event(uuid,text,text) from public,anon;
grant execute on function public.platform_review_security_event(uuid,text,text) to authenticated;
revoke all on function public.platform_set_account_restriction(uuid,text,text,integer) from public,anon;
grant execute on function public.platform_set_account_restriction(uuid,text,text,integer) to authenticated;
revoke all on function public.platform_list_security_events() from public,anon;
grant execute on function public.platform_list_security_events() to authenticated;
revoke all on function public.get_my_platform_access_status() from public,anon;
grant execute on function public.get_my_platform_access_status() to authenticated;

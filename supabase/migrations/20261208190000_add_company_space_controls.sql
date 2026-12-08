-- Add developer-only company workspace disable/enable controls.
create table if not exists private.platform_company_restrictions (
  company_id uuid primary key references public.companies(id) on delete cascade,
  is_disabled boolean not null default false,
  reason text,
  disabled_by uuid references auth.users(id),
  disabled_at timestamptz,
  enabled_by uuid references auth.users(id),
  enabled_at timestamptz,
  created_at timestamptz not null default now()
);
alter table private.platform_company_restrictions enable row level security;
revoke all on private.platform_company_restrictions from anon,authenticated;
alter table public.platform_security_events drop constraint if exists platform_security_events_event_type_check;
alter table public.platform_security_events add constraint platform_security_events_event_type_check
check(event_type in ('workspace_creation_blocked','account_warning','account_suspended','account_banned','account_unbanned','company_disabled','company_enabled'));

create or replace function private.has_company_role(target_company uuid,allowed_roles text[] default array['manager','supervisor','agent'])
returns boolean language sql stable security definer set search_path to ''
as $function$
 select not exists(select 1 from public.platform_account_restrictions r where r.user_id=(select auth.uid())
   and r.revoked_at is null and (r.expires_at is null or r.expires_at>now()) and r.status in ('suspended','banned'))
 and not exists(select 1 from private.platform_company_restrictions cr where cr.company_id=target_company and cr.is_disabled)
 and exists(select 1 from public.company_members cm where cm.company_id=target_company and cm.user_id=(select auth.uid()) and cm.role=any(allowed_roles));
$function$;

create or replace function public.platform_list_companies()
returns table(id uuid,name text,business_type text,created_at timestamptz,created_by uuid,is_disabled boolean,restriction_reason text,disabled_at timestamptz)
language plpgsql security definer set search_path to ''
as $function$
declare current_user_id uuid := (select auth.uid());
begin
 if current_user_id is null or not exists(select 1 from public.platform_admins pa where pa.user_id=current_user_id) then raise exception 'غير مصرح: صلاحية المطوّر مطلوبة'; end if;
 return query select c.id,c.name,c.business_type,c.created_at,c.created_by,coalesce(r.is_disabled,false),r.reason,r.disabled_at
 from public.companies c left join private.platform_company_restrictions r on r.company_id=c.id order by c.created_at desc;
end;
$function$;

create or replace function public.platform_set_company_access(p_company_id uuid,p_action text,p_reason text default null)
returns void language plpgsql security definer set search_path to ''
as $function$
declare current_user_id uuid := (select auth.uid()); owner_user_id uuid; company_label text; clean_reason text:=nullif(pg_catalog.btrim(coalesce(p_reason,'')),''); event_kind text;
begin
 if current_user_id is null or not exists(select 1 from public.platform_admins pa where pa.user_id=current_user_id) then raise exception 'غير مصرح: صلاحية المطوّر مطلوبة'; end if;
 select c.created_by,c.name into owner_user_id,company_label from public.companies c where c.id=p_company_id;
 if not found then raise exception 'مساحة الشركة غير موجودة'; end if;
 if p_action not in ('disable','enable') then raise exception 'الإجراء غير صحيح'; end if;
 if p_action='disable' then
  if clean_reason is null or char_length(clean_reason)<4 or char_length(clean_reason)>500 then raise exception 'اكتب سبب التعطيل بين 4 و500 حرف'; end if;
  insert into private.platform_company_restrictions(company_id,is_disabled,reason,disabled_by,disabled_at,enabled_by,enabled_at)
  values(p_company_id,true,clean_reason,current_user_id,now(),null,null)
  on conflict(company_id) do update set is_disabled=true,reason=excluded.reason,disabled_by=excluded.disabled_by,disabled_at=now(),enabled_by=null,enabled_at=null;
  event_kind:='company_disabled';
 else
  update private.platform_company_restrictions set is_disabled=false,enabled_by=current_user_id,enabled_at=now() where company_id=p_company_id;
  event_kind:='company_enabled';
 end if;
 insert into public.platform_security_events(actor_user_id,performed_by,event_type,reason,metadata,review_status,reviewed_by,reviewed_at)
 values(owner_user_id,current_user_id,event_kind,coalesce(clean_reason,case when p_action='enable' then 'إعادة تفعيل مساحة الشركة' else company_label end),
 jsonb_build_object('company_id',p_company_id,'company_name',company_label,'action',p_action),'reviewed',current_user_id,now());
end;
$function$;

revoke all on function public.platform_list_companies() from public,anon;
grant execute on function public.platform_list_companies() to authenticated;
revoke all on function public.platform_set_company_access(uuid,text,text) from public,anon;
grant execute on function public.platform_set_company_access(uuid,text,text) to authenticated;

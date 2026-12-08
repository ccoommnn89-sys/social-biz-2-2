-- Reserve one workspace claim per subscribing account, even if its company is deleted.
create table if not exists private.platform_workspace_claims (
  user_id uuid primary key references auth.users(id) on delete cascade,
  company_id uuid references public.companies(id) on delete set null,
  claimed_at timestamptz not null default now()
);
alter table private.platform_workspace_claims enable row level security;
revoke all on private.platform_workspace_claims from anon, authenticated;
insert into private.platform_workspace_claims(user_id,company_id,claimed_at)
select distinct on (c.created_by) c.created_by,c.id,coalesce(c.created_at,now())
from public.companies c where c.created_by is not null
order by c.created_by,c.created_at asc on conflict(user_id) do nothing;

create or replace function public.create_company_workspace(
 p_company_name text,p_business_category text,p_subtype text,p_custom_activity_name text
) returns table(company_id uuid,company_name text)
language plpgsql security definer set search_path to ''
as $function$
declare
 current_user_id uuid := (select auth.uid());
 created_company_id uuid;
 clean_name text := pg_catalog.btrim(p_company_name);
 category_row public.business_category_catalog%rowtype;
 clean_subtype text := nullif(pg_catalog.btrim(coalesce(p_subtype,'')),'');
 clean_custom_name text := nullif(pg_catalog.btrim(coalesce(p_custom_activity_name,'')),'');
 is_developer boolean;
begin
 if current_user_id is null then raise exception 'يجب تسجيل الدخول أولاً'; end if;
 select exists(select 1 from public.platform_admins pa where pa.user_id=current_user_id) into is_developer;
 if not is_developer and (
   exists(select 1 from private.platform_workspace_claims wc where wc.user_id=current_user_id)
   or exists(select 1 from public.company_members cm where cm.user_id=current_user_id)
   or exists(select 1 from public.companies c where c.created_by=current_user_id)
 ) then
   if not exists(select 1 from public.platform_security_events e where e.actor_user_id=current_user_id and e.event_type='workspace_creation_blocked' and e.created_at>now()-interval '10 minutes') then
     insert into public.platform_security_events(actor_user_id,event_type,reason,metadata)
     values(current_user_id,'workspace_creation_blocked','محاولة إنشاء مساحة إضافية لحساب مرتبط بشركة',jsonb_build_object('source','create_company_workspace_rpc'));
   end if;
   return query select null::uuid,'غير مسموح بإنشاء مساحة شركة إضافية. كل اشتراك مخصص لشركة واحدة.'::text;
   return;
 end if;
 if clean_name is null or char_length(clean_name)<2 or char_length(clean_name)>120 then raise exception 'اسم الشركة يجب أن يكون بين حرفين و120 حرفاً'; end if;
 select * into category_row from public.business_category_catalog where code=p_business_category and is_active;
 if not found then raise exception 'فئة النشاط غير صحيحة'; end if;
 if clean_subtype is not null and not (clean_subtype=any(category_row.subtypes)) then raise exception 'نوع النشاط الفرعي غير مطابق للفئة المختارة'; end if;
 if p_business_category='other' and (clean_custom_name is null or char_length(clean_custom_name)<2 or char_length(clean_custom_name)>120) then raise exception 'اكتب اسم النشاط الآخر'; end if;
 insert into public.companies(name,business_type,created_by) values(clean_name,p_business_category,current_user_id) returning id into created_company_id;
 if not is_developer then insert into private.platform_workspace_claims(user_id,company_id) values(current_user_id,created_company_id); end if;
 insert into public.company_business_units(company_id,category_code,subtype,custom_activity_name,is_primary) values(created_company_id,p_business_category,clean_subtype,clean_custom_name,true);
 insert into public.company_branches(company_id,name,is_default) values(created_company_id,'الفرع الرئيسي',true);
 insert into public.company_module_settings(company_id,module_key,enabled,updated_by)
 select created_company_id,unnest(category_row.default_modules),true,current_user_id on conflict(company_id,module_key) do nothing;
 return query select created_company_id,clean_name;
end;
$function$;

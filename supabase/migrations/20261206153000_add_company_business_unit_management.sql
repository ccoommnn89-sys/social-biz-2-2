-- Manager-controlled additional activities and primary activity switching.
create or replace function public.add_company_business_unit(
  p_company_id uuid,p_category_code text,p_subtype text default null,
  p_custom_activity_name text default null,p_make_primary boolean default false
) returns uuid
language plpgsql security definer set search_path to ''
as $function$
declare
  current_user_id uuid := (select auth.uid());
  category_row public.business_category_catalog%rowtype;
  clean_subtype text := nullif(btrim(coalesce(p_subtype,'')),'');
  clean_custom_name text := nullif(btrim(coalesce(p_custom_activity_name,'')),'');
  unit_id uuid;
begin
  if current_user_id is null or not private.has_company_role(p_company_id,array['manager']::text[]) then
    raise exception 'غير مصرح بإدارة أنشطة هذه الشركة';
  end if;
  select * into category_row from public.business_category_catalog where code=p_category_code and is_active;
  if not found then raise exception 'فئة النشاط غير صحيحة'; end if;
  if clean_subtype is not null and not (clean_subtype=any(category_row.subtypes)) then raise exception 'النوع الفرعي غير مطابق للفئة'; end if;
  if p_category_code='other' and (clean_custom_name is null or char_length(clean_custom_name)<2 or char_length(clean_custom_name)>120) then raise exception 'اكتب اسم النشاط الآخر'; end if;
  select id into unit_id from public.company_business_units
  where company_id=p_company_id and category_code=p_category_code
    and subtype is not distinct from clean_subtype
    and custom_activity_name is not distinct from clean_custom_name
  order by created_at limit 1;
  if unit_id is null then
    insert into public.company_business_units(company_id,category_code,subtype,custom_activity_name,is_primary)
    values(p_company_id,p_category_code,clean_subtype,clean_custom_name,false) returning id into unit_id;
  end if;
  if p_make_primary then
    update public.company_business_units set is_primary=false,updated_at=now()
    where company_id=p_company_id and is_primary and id<>unit_id;
    update public.company_business_units set is_primary=true,updated_at=now() where id=unit_id;
    update public.companies set business_type=p_category_code,updated_at=now() where id=p_company_id;
  end if;
  insert into public.company_module_settings(company_id,module_key,enabled,updated_by)
  select p_company_id,unnest(category_row.default_modules),true,current_user_id
  on conflict(company_id,module_key) do nothing;
  return unit_id;
end;
$function$;
revoke all on function public.add_company_business_unit(uuid,text,text,text,boolean) from public,anon;
grant execute on function public.add_company_business_unit(uuid,text,text,text,boolean) to authenticated;

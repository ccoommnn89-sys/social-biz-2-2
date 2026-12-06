-- Restaurant order fulfillment and kitchen workflow.
alter table public.orders add column if not exists fulfillment_type text not null default 'delivery' check(fulfillment_type in ('takeaway','delivery','dine_in'));
alter table public.orders add column if not exists table_label text;
alter table public.orders add column if not exists kitchen_status text not null default 'queued' check(kitchen_status in ('queued','preparing','ready','served'));

create or replace function public.update_restaurant_order_details(
  p_order_id uuid,p_fulfillment_type text default null,p_table_label text default null,p_kitchen_status text default null
) returns boolean language plpgsql security definer set search_path to ''
as $function$
declare v_company_id uuid;
begin
  if auth.uid() is null then raise exception 'يجب تسجيل الدخول'; end if;
  select company_id into v_company_id from public.orders where id=p_order_id;
  if v_company_id is null then return false; end if;
  if not private.has_company_role(v_company_id,array['manager','supervisor']::text[]) then raise exception 'غير مخول لتحديث تفاصيل طلب المطعم'; end if;
  if not exists(select 1 from public.company_business_units where company_id=v_company_id and category_code='food_restaurants') then raise exception 'هذه الوظيفة متاحة لنشاط المطاعم فقط'; end if;
  if p_fulfillment_type is not null and p_fulfillment_type not in ('takeaway','delivery','dine_in') then raise exception 'نوع الاستلام غير صحيح'; end if;
  if p_kitchen_status is not null and p_kitchen_status not in ('queued','preparing','ready','served') then raise exception 'حالة المطبخ غير صحيحة'; end if;
  update public.orders set fulfillment_type=coalesce(p_fulfillment_type,fulfillment_type),
    table_label=case when p_fulfillment_type='dine_in' then nullif(btrim(coalesce(p_table_label,'')),'') else case when p_fulfillment_type is not null then null else table_label end end,
    kitchen_status=coalesce(p_kitchen_status,kitchen_status),updated_at=now()
  where id=p_order_id and company_id=v_company_id;
  return true;
end;
$function$;
revoke all on function public.update_restaurant_order_details(uuid,text,text,text) from public,anon;
grant execute on function public.update_restaurant_order_details(uuid,text,text,text) to authenticated;

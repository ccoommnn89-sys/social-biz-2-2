-- Customer-facing text invoices, mixed catalog/manual order lines, and unique per-company order numbers.
create table if not exists private.company_order_counters (
  company_id uuid primary key references public.companies(id) on delete cascade,
  last_order_number bigint not null check (last_order_number > 0),
  updated_at timestamptz not null default now()
);
alter table private.company_order_counters enable row level security;
revoke all on private.company_order_counters from public, anon, authenticated;

insert into private.company_order_counters(company_id,last_order_number)
select company_id,coalesce(max(order_number),0)+1 from public.orders group by company_id
on conflict(company_id) do update
set last_order_number=greatest(private.company_order_counters.last_order_number,excluded.last_order_number),
    updated_at=now();

create or replace function private.next_company_order_number(p_company_id uuid)
returns bigint language plpgsql security definer set search_path=''
as $function$
declare v_number bigint;
begin
  if auth.uid() is null or not private.has_company_role(p_company_id,array['manager','supervisor','agent']::text[]) then
    raise exception 'غير مخول لإنشاء رقم طلب لهذه الشركة';
  end if;
  insert into private.company_order_counters(company_id,last_order_number)
  select p_company_id,coalesce(max(o.order_number),0)+1 from public.orders o where o.company_id=p_company_id
  on conflict(company_id) do update
    set last_order_number=private.company_order_counters.last_order_number+1,updated_at=now()
  returning last_order_number into v_number;
  return v_number;
end;
$function$;
revoke all on function private.next_company_order_number(uuid) from public,anon,authenticated;

alter table public.orders add column if not exists invoice_text text;
alter table public.orders add column if not exists invoice_prepared_at timestamptz;

create or replace function public.create_company_order(
  p_company_id uuid,p_customer_id uuid,p_currency_code text,p_notes text,p_items jsonb,p_assigned_to uuid default null
) returns uuid language plpgsql security definer set search_path=''
as $function$
declare
  v_order_id uuid; v_order_number bigint; v_item jsonb; v_product record; v_variant record;
  v_quantity numeric(12,2); v_unit_price numeric(12,2); v_product_name text;
  v_variant_label text; v_variant_id uuid; v_manual_size text; v_is_online_agent boolean;
begin
  if auth.uid() is null then raise exception 'يجب تسجيل الدخول'; end if;
  v_is_online_agent := exists(select 1 from public.company_members cm
    where cm.company_id=p_company_id and cm.user_id=auth.uid() and cm.role='agent' and cm.employee_type='electronic');
  if not private.has_company_role(p_company_id,array['manager','supervisor']::text[]) and not v_is_online_agent then
    raise exception 'غير مخول لإنشاء طلب ضمن هذه الشركة';
  end if;
  if p_currency_code is null or p_currency_code not in ('IQD','USD') then raise exception 'عملة الطلب غير مدعومة'; end if;
  if p_items is null or jsonb_typeof(p_items)<>'array' or jsonb_array_length(p_items)<1 or jsonb_array_length(p_items)>50 then
    raise exception 'يجب إضافة منتج واحد على الأقل وبحد أقصى 50 منتجاً';
  end if;
  if p_customer_id is not null and not exists(select 1 from public.customers c where c.id=p_customer_id and c.company_id=p_company_id) then
    raise exception 'الزبون غير موجود ضمن هذه الشركة';
  end if;
  if p_assigned_to is not null and not exists(select 1 from public.company_members cm where cm.company_id=p_company_id and cm.user_id=p_assigned_to) then
    raise exception 'الموظف المحدد ليس عضواً في الشركة';
  end if;
  if v_is_online_agent and (p_assigned_to is null or not exists(select 1 from public.company_members cm
    where cm.company_id=p_company_id and cm.user_id=p_assigned_to and cm.role='agent' and cm.employee_type='onsite')) then
    raise exception 'يجب إسناد الطلب إلى موظف حضوري';
  end if;

  v_order_number := private.next_company_order_number(p_company_id);
  insert into public.orders(company_id,order_number,customer_id,currency_code,notes,assigned_to,created_by)
  values(p_company_id,v_order_number,p_customer_id,p_currency_code,nullif(trim(coalesce(p_notes,'')),''),p_assigned_to,auth.uid())
  returning id into v_order_id;

  for v_item in select value from jsonb_array_elements(p_items) loop
    v_variant_id:=null; v_variant_label:=null;
    v_manual_size:=nullif(trim(coalesce(v_item->>'size_label','')),'');
    v_quantity:=nullif(v_item->>'quantity','')::numeric;
    if v_quantity is null or v_quantity<=0 or v_quantity>1000000 then raise exception 'كمية المنتج غير صحيحة'; end if;

    if nullif(trim(coalesce(v_item->>'product_id','')),'') is null then
      v_product_name:=trim(coalesce(v_item->>'product_name',''));
      v_unit_price:=nullif(v_item->>'unit_price','')::numeric;
      if v_product_name='' or char_length(v_product_name)>160 then raise exception 'اسم المنتج اليدوي مطلوب وبحد أقصى 160 حرفاً'; end if;
      if v_unit_price is null or v_unit_price<0 or v_unit_price>100000000000 or v_unit_price<>round(v_unit_price,2) then
        raise exception 'سعر المنتج اليدوي غير صحيح';
      end if;
      if v_manual_size is not null then v_product_name:=v_product_name||' — قياس '||v_manual_size; end if;
      insert into public.order_items(company_id,order_id,product_id,variant_id,product_name,unit_price,quantity,line_total)
      values(p_company_id,v_order_id,null,null,v_product_name,v_unit_price,v_quantity,v_unit_price*v_quantity);
      continue;
    end if;

    select p.id,p.name,p.price,p.currency_code,p.is_active into v_product
    from public.products p where p.id=(v_item->>'product_id')::uuid and p.company_id=p_company_id for share;
    if not found or not v_product.is_active then raise exception 'أحد المنتجات غير موجود أو موقوف'; end if;
    if v_product.currency_code<>p_currency_code then raise exception 'عملة جميع المنتجات يجب أن تطابق عملة الطلب'; end if;
    v_unit_price:=v_product.price; v_product_name:=v_product.name;

    if nullif(v_item->>'variant_id','') is not null then
      select pv.id,pv.price,pv.stock_quantity,pv.is_active,pv.size_label,pv.color_label,pv.sku into v_variant
      from public.product_variants pv where pv.id=(v_item->>'variant_id')::uuid
        and pv.product_id=v_product.id and pv.company_id=p_company_id for update;
      if not found or not v_variant.is_active then raise exception 'متغير المنتج غير موجود أو موقوف'; end if;
      if v_variant.stock_quantity<v_quantity then raise exception 'الكمية المطلوبة أكبر من مخزون هذا المقاس أو اللون'; end if;
      v_variant_id:=v_variant.id; v_unit_price:=v_variant.price;
      v_variant_label:=concat_ws(' / ',nullif(v_variant.size_label,''),nullif(v_variant.color_label,''),nullif(v_variant.sku,''));
      if v_variant_label is not null and v_variant_label<>'' then v_product_name:=v_product_name||' — '||v_variant_label; end if;
    elsif v_manual_size is not null then
      v_product_name:=v_product_name||' — قياس '||v_manual_size;
    end if;
    insert into public.order_items(company_id,order_id,product_id,variant_id,product_name,unit_price,quantity,line_total)
    values(p_company_id,v_order_id,v_product.id,v_variant_id,v_product_name,v_unit_price,v_quantity,v_unit_price*v_quantity);
  end loop;
  return v_order_id;
end;
$function$;
revoke all on function public.create_company_order(uuid,uuid,text,text,jsonb,uuid) from public,anon;
grant execute on function public.create_company_order(uuid,uuid,text,text,jsonb,uuid) to authenticated;

create or replace function public.create_company_order_with_delivery(
  p_company_id uuid,p_customer_id uuid,p_currency_code text,p_notes text,p_items jsonb,p_assigned_to uuid,
  p_customer_name text default null,p_customer_phone text default null,p_delivery_address text default null
) returns uuid language plpgsql security definer set search_path=''
as $function$
declare v_order_id uuid; v_customer_name text; v_customer_phone text; v_is_online_agent boolean;
begin
  if auth.uid() is null then raise exception 'يجب تسجيل الدخول'; end if;
  v_is_online_agent:=exists(select 1 from public.company_members cm where cm.company_id=p_company_id
    and cm.user_id=auth.uid() and cm.role='agent' and cm.employee_type='electronic');
  if not private.has_company_role(p_company_id,array['manager','supervisor']::text[]) and not v_is_online_agent then
    raise exception 'غير مخول لإنشاء طلب ضمن هذه الشركة';
  end if;
  if length(coalesce(p_customer_name,''))>120 or length(coalesce(p_customer_phone,''))>40 or length(coalesce(p_delivery_address,''))>500 then
    raise exception 'بيانات الزبون أو عنوان التوصيل تجاوزت الحد المسموح';
  end if;
  if v_is_online_agent then
    if nullif(trim(coalesce(p_customer_name,'')),'') is null or nullif(trim(coalesce(p_customer_phone,'')),'') is null then
      raise exception 'اسم الزبون ورقم هاتفه مطلوبان لإنشاء طلب الموظف الإلكتروني';
    end if;
    if p_customer_id is not null then raise exception 'موظف الأونلاين يسجل بيانات الزبون مباشرة'; end if;
    if p_assigned_to is null or not exists(select 1 from public.company_members cm where cm.company_id=p_company_id
      and cm.user_id=p_assigned_to and cm.role='agent' and cm.employee_type='onsite') then
      raise exception 'اختر موظفاً حضورياً لاستلام الطلب';
    end if;
  end if;
  if p_customer_id is not null then
    select c.full_name,c.phone into v_customer_name,v_customer_phone from public.customers c
    where c.id=p_customer_id and c.company_id=p_company_id;
    if not found then raise exception 'الزبون غير موجود ضمن هذه الشركة'; end if;
  end if;
  v_order_id:=public.create_company_order(p_company_id,p_customer_id,p_currency_code,p_notes,p_items,p_assigned_to);
  update public.orders set customer_name=coalesce(nullif(trim(coalesce(p_customer_name,'')),''),v_customer_name),
    customer_phone=coalesce(nullif(trim(coalesce(p_customer_phone,'')),''),v_customer_phone),
    delivery_address=nullif(trim(coalesce(p_delivery_address,'')),''),updated_at=now()
  where id=v_order_id and company_id=p_company_id;
  if not found then raise exception 'تعذر حفظ بيانات التوصيل للطلب'; end if;
  return v_order_id;
end;
$function$;
revoke all on function public.create_company_order_with_delivery(uuid,uuid,text,text,jsonb,uuid,text,text,text) from public,anon;
grant execute on function public.create_company_order_with_delivery(uuid,uuid,text,text,jsonb,uuid,text,text,text) to authenticated;

create or replace function public.create_handoff_order(
  p_company_id uuid,p_assigned_to uuid,p_customer_name text,p_customer_phone text,p_delivery_address text,p_notes text,p_currency_code text,p_items jsonb
) returns uuid language plpgsql security definer set search_path=''
as $function$
declare v_order_id uuid; v_order_number bigint; v_item jsonb; v_name text; v_price numeric(12,2); v_qty numeric(12,2);
begin
  if auth.uid() is null or not exists(select 1 from public.company_members cm where cm.company_id=p_company_id
    and cm.user_id=auth.uid() and cm.role='agent' and cm.employee_type='electronic') then
    raise exception 'إنشاء طلب التحويل متاح لموظف أونلاين مسجل ضمن الشركة فقط';
  end if;
  if p_assigned_to is null or not exists(select 1 from public.company_members cm where cm.company_id=p_company_id
    and cm.user_id=p_assigned_to and cm.role='agent' and cm.employee_type='onsite') then
    raise exception 'اختر موظفاً حضورياً فعالاً لاستلام الطلب';
  end if;
  if nullif(trim(coalesce(p_customer_name,'')),'') is null or length(trim(p_customer_name))>120 then raise exception 'اسم الزبون مطلوب وبحد أقصى 120 حرفاً'; end if;
  if length(coalesce(p_customer_phone,''))>40 or length(coalesce(p_delivery_address,''))>500 or length(coalesce(p_notes,''))>1000 then raise exception 'بعض تفاصيل الطلب أطول من الحد المسموح'; end if;
  if p_currency_code not in ('IQD','USD') then raise exception 'عملة الطلب غير مدعومة'; end if;
  if p_items is null or jsonb_typeof(p_items)<>'array' or jsonb_array_length(p_items)<1 or jsonb_array_length(p_items)>50 then raise exception 'أضف منتجاً واحداً على الأقل وبحد أقصى 50 منتجاً'; end if;
  v_order_number:=private.next_company_order_number(p_company_id);
  insert into public.orders(company_id,order_number,customer_name,customer_phone,delivery_address,currency_code,notes,assigned_to,created_by)
  values(p_company_id,v_order_number,trim(p_customer_name),nullif(trim(coalesce(p_customer_phone,'')),''),nullif(trim(coalesce(p_delivery_address,'')),''),p_currency_code,nullif(trim(coalesce(p_notes,'')),''),p_assigned_to,auth.uid())
  returning id into v_order_id;
  for v_item in select value from jsonb_array_elements(p_items) loop
    v_name:=trim(coalesce(v_item->>'product_name',''));
    v_price:=coalesce(nullif(v_item->>'unit_price','')::numeric,0);
    v_qty:=(v_item->>'quantity')::numeric;
    if v_name='' or length(v_name)>160 then raise exception 'اسم المنتج مطلوب وبحد أقصى 160 حرفاً'; end if;
    if v_price<0 or v_price>100000000000 then raise exception 'سعر المنتج غير صحيح'; end if;
    if v_qty is null or v_qty<=0 or v_qty>100000 then raise exception 'كمية المنتج غير صحيحة'; end if;
    insert into public.order_items(company_id,order_id,product_name,unit_price,quantity,line_total)
    values(p_company_id,v_order_id,v_name,v_price,v_qty,v_price*v_qty);
  end loop;
  return v_order_id;
end;
$function$;
revoke all on function public.create_handoff_order(uuid,uuid,text,text,text,text,text,jsonb) from public,anon;
grant execute on function public.create_handoff_order(uuid,uuid,text,text,text,text,text,jsonb) to authenticated;

create or replace function public.save_company_order_invoice(p_order_id uuid,p_invoice_text text)
returns boolean language plpgsql security definer set search_path=''
as $function$
declare v_order public.orders%rowtype;
begin
  if auth.uid() is null then raise exception 'يجب تسجيل الدخول'; end if;
  if p_invoice_text is null or char_length(p_invoice_text)>10000 then raise exception 'نص الفاتورة غير صالح'; end if;
  select * into v_order from public.orders where id=p_order_id for update;
  if not found then return false; end if;
  if not private.has_company_role(v_order.company_id,array['manager','supervisor','agent']::text[])
     or (v_order.created_by<>auth.uid() and not private.has_company_role(v_order.company_id,array['manager','supervisor']::text[])) then
    raise exception 'غير مخول لحفظ فاتورة هذا الطلب';
  end if;
  update public.orders set invoice_text=p_invoice_text,invoice_prepared_at=now(),updated_at=now()
  where id=v_order.id and company_id=v_order.company_id;
  return true;
end;
$function$;
revoke all on function public.save_company_order_invoice(uuid,text) from public,anon;
grant execute on function public.save_company_order_invoice(uuid,text) to authenticated;

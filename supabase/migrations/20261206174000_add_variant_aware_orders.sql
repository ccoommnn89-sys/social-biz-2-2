-- Allow clothing orders to select a specific size/color variant and decrement its stock atomically.
create unique index if not exists product_variants_id_company_id_uidx on public.product_variants(id,company_id);
alter table public.order_items add column if not exists variant_id uuid;
do $$
begin
 if not exists(select 1 from pg_constraint where conname='order_items_variant_company_fk') then
  alter table public.order_items add constraint order_items_variant_company_fk
   foreign key(variant_id,company_id) references public.product_variants(id,company_id) on delete set null (variant_id);
 end if;
end $$;

create or replace function public.create_company_order(
  p_company_id uuid,p_customer_id uuid,p_currency_code text,p_notes text,p_items jsonb,p_assigned_to uuid default null
) returns uuid language plpgsql security definer set search_path to ''
as $function$
declare
  v_order_id uuid; v_item jsonb; v_product record; v_variant record;
  v_quantity numeric(12,2); v_unit_price numeric(12,2); v_product_name text;
  v_variant_label text; v_variant_id uuid;
begin
  if auth.uid() is null or not private.has_company_role(p_company_id,array['manager','supervisor']::text[]) then raise exception 'غير مخول لإنشاء طلب ضمن هذه الشركة'; end if;
  if p_currency_code is null or p_currency_code not in ('IQD','USD') then raise exception 'عملة الطلب غير مدعومة'; end if;
  if p_items is null or jsonb_typeof(p_items)<>'array' or jsonb_array_length(p_items)<1 or jsonb_array_length(p_items)>50 then raise exception 'يجب إضافة منتج واحد على الأقل وبحد أقصى 50 منتجاً'; end if;
  if p_customer_id is not null and not exists(select 1 from public.customers c where c.id=p_customer_id and c.company_id=p_company_id) then raise exception 'الزبون غير موجود ضمن هذه الشركة'; end if;
  if p_assigned_to is not null and not exists(select 1 from public.company_members cm where cm.company_id=p_company_id and cm.user_id=p_assigned_to) then raise exception 'الموظف المحدد ليس عضواً في الشركة'; end if;
  insert into public.orders(company_id,customer_id,currency_code,notes,assigned_to,created_by)
  values(p_company_id,p_customer_id,p_currency_code,nullif(trim(coalesce(p_notes,'')),''),p_assigned_to,auth.uid()) returning id into v_order_id;
  for v_item in select value from jsonb_array_elements(p_items)
  loop
    v_variant_id := null; v_variant_label := null;
    if coalesce(v_item->>'product_id','')='' then raise exception 'أحد المنتجات غير محدد'; end if;
    v_quantity := (v_item->>'quantity')::numeric;
    if v_quantity is null or v_quantity<=0 or v_quantity>1000000 then raise exception 'كمية المنتج غير صحيحة'; end if;
    select p.id,p.name,p.price,p.currency_code,p.is_active into v_product from public.products p where p.id=(v_item->>'product_id')::uuid and p.company_id=p_company_id for share;
    if not found or not v_product.is_active then raise exception 'أحد المنتجات غير موجود أو موقوف'; end if;
    if v_product.currency_code<>p_currency_code then raise exception 'عملة جميع المنتجات يجب أن تطابق عملة الطلب'; end if;
    v_unit_price := v_product.price; v_product_name := v_product.name;
    if nullif(v_item->>'variant_id','') is not null then
      select pv.id,pv.price,pv.stock_quantity,pv.is_active,pv.size_label,pv.color_label,pv.sku into v_variant
      from public.product_variants pv where pv.id=(v_item->>'variant_id')::uuid and pv.product_id=v_product.id and pv.company_id=p_company_id for update;
      if not found or not v_variant.is_active then raise exception 'متغير المنتج غير موجود أو موقوف'; end if;
      if v_variant.stock_quantity<v_quantity then raise exception 'الكمية المطلوبة أكبر من مخزون هذا المقاس أو اللون'; end if;
      update public.product_variants set stock_quantity=stock_quantity-v_quantity,updated_at=now() where id=v_variant.id and company_id=p_company_id;
      v_variant_id := v_variant.id; v_unit_price := v_variant.price;
      v_variant_label := concat_ws(' / ',nullif(v_variant.size_label,''),nullif(v_variant.color_label,''),nullif(v_variant.sku,''));
      if v_variant_label is not null and v_variant_label<>'' then v_product_name := v_product_name||' — '||v_variant_label; end if;
    end if;
    insert into public.order_items(company_id,order_id,product_id,variant_id,product_name,unit_price,quantity)
    values(p_company_id,v_order_id,v_product.id,v_variant_id,v_product_name,v_unit_price,v_quantity);
  end loop;
  return v_order_id;
end;
$function$;
revoke all on function public.create_company_order(uuid,uuid,text,text,jsonb,uuid) from public,anon;
grant execute on function public.create_company_order(uuid,uuid,text,text,jsonb,uuid) to authenticated;

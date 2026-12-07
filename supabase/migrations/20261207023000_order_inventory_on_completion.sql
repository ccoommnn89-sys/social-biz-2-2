-- Move stock deduction from order creation to the one-time completion transition.
-- This keeps order creation non-mutating and makes fulfillment stock changes auditable/idempotent.

alter table public.orders
  add column if not exists inventory_applied_at timestamptz;

alter table public.inventory_movements
  add column if not exists variant_id uuid,
  add column if not exists order_item_id uuid;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.inventory_movements'::regclass
      and conname = 'inventory_movements_variant_id_fkey'
  ) then
    alter table public.inventory_movements
      add constraint inventory_movements_variant_id_fkey
      foreign key (variant_id) references public.product_variants(id) on delete restrict;
  end if;
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.inventory_movements'::regclass
      and conname = 'inventory_movements_order_item_id_fkey'
  ) then
    alter table public.inventory_movements
      add constraint inventory_movements_order_item_id_fkey
      foreign key (order_item_id) references public.order_items(id) on delete restrict;
  end if;
end $$;

create unique index if not exists inventory_movements_one_fulfillment_per_item
  on public.inventory_movements(order_item_id)
  where order_item_id is not null and reason = 'order_fulfillment';

create or replace function public.create_company_order(
  p_company_id uuid,
  p_customer_id uuid,
  p_currency_code text,
  p_notes text,
  p_items jsonb,
  p_assigned_to uuid default null
) returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_order_id uuid;
  v_item jsonb;
  v_product record;
  v_variant record;
  v_quantity numeric(12,2);
  v_unit_price numeric(12,2);
  v_product_name text;
  v_variant_label text;
  v_variant_id uuid;
begin
  if auth.uid() is null
     or not private.has_company_role(p_company_id, array['manager','supervisor']::text[]) then
    raise exception 'غير مخول لإنشاء طلب ضمن هذه الشركة';
  end if;
  if p_currency_code is null or p_currency_code not in ('IQD','USD') then
    raise exception 'عملة الطلب غير مدعومة';
  end if;
  if p_items is null or jsonb_typeof(p_items) <> 'array'
     or jsonb_array_length(p_items) < 1 or jsonb_array_length(p_items) > 50 then
    raise exception 'يجب إضافة منتج واحد على الأقل وبحد أقصى 50 منتجاً';
  end if;
  if p_customer_id is not null and not exists (
    select 1 from public.customers c where c.id=p_customer_id and c.company_id=p_company_id
  ) then
    raise exception 'الزبون غير موجود ضمن هذه الشركة';
  end if;
  if p_assigned_to is not null and not exists (
    select 1 from public.company_members cm where cm.company_id=p_company_id and cm.user_id=p_assigned_to
  ) then
    raise exception 'الموظف المحدد ليس عضواً في الشركة';
  end if;

  insert into public.orders(company_id,customer_id,currency_code,notes,assigned_to,created_by)
  values(p_company_id,p_customer_id,p_currency_code,nullif(trim(coalesce(p_notes,'')),''),p_assigned_to,auth.uid())
  returning id into v_order_id;

  for v_item in select value from jsonb_array_elements(p_items)
  loop
    v_variant_id := null;
    v_variant_label := null;
    if coalesce(v_item->>'product_id','')='' then
      raise exception 'أحد المنتجات غير محدد';
    end if;
    v_quantity := (v_item->>'quantity')::numeric;
    if v_quantity is null or v_quantity<=0 or v_quantity>1000000 then
      raise exception 'كمية المنتج غير صحيحة';
    end if;

    select p.id,p.name,p.price,p.currency_code,p.is_active
      into v_product
    from public.products p
    where p.id=(v_item->>'product_id')::uuid and p.company_id=p_company_id
    for share;
    if not found or not v_product.is_active then
      raise exception 'أحد المنتجات غير موجود أو موقوف';
    end if;
    if v_product.currency_code<>p_currency_code then
      raise exception 'عملة جميع المنتجات يجب أن تطابق عملة الطلب';
    end if;

    v_unit_price := v_product.price;
    v_product_name := v_product.name;

    if nullif(v_item->>'variant_id','') is not null then
      select pv.id,pv.price,pv.stock_quantity,pv.is_active,pv.size_label,pv.color_label,pv.sku
        into v_variant
      from public.product_variants pv
      where pv.id=(v_item->>'variant_id')::uuid
        and pv.product_id=v_product.id and pv.company_id=p_company_id
      for update;
      if not found or not v_variant.is_active then
        raise exception 'متغير المنتج غير موجود أو موقوف';
      end if;
      if v_variant.stock_quantity < v_quantity then
        raise exception 'الكمية المطلوبة أكبر من مخزون هذا المقاس أو اللون';
      end if;

      v_variant_id := v_variant.id;
      v_unit_price := v_variant.price;
      v_variant_label := concat_ws(' / ',
        nullif(v_variant.size_label,''),nullif(v_variant.color_label,''),nullif(v_variant.sku,''));
      if v_variant_label is not null and v_variant_label<>'' then
        v_product_name := v_product_name||' — '||v_variant_label;
      end if;
    end if;

    insert into public.order_items(company_id,order_id,product_id,variant_id,product_name,unit_price,quantity)
    values(p_company_id,v_order_id,v_product.id,v_variant_id,v_product_name,v_unit_price,v_quantity);
  end loop;

  return v_order_id;
end;
$$;

create or replace function public.update_company_order_status(
  p_order_id uuid,
  p_status text,
  p_payment_status text default null
) returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_order public.orders%rowtype;
  v_item record;
  v_stock numeric;
begin
  if auth.uid() is null then return false; end if;

  select * into v_order
  from public.orders
  where id=p_order_id
  for update;

  if not found then return false; end if;

  if not (
    private.has_company_role(v_order.company_id, array['manager','supervisor']::text[])
    or (
      v_order.assigned_to=auth.uid()
      and private.has_company_role(v_order.company_id, array['agent']::text[])
    )
  ) then
    raise exception 'غير مخول لتعديل هذا الطلب';
  end if;

  if p_status is not null and p_status not in ('new','processing','ready','completed','cancelled') then
    raise exception 'حالة الطلب غير صحيحة';
  end if;

  if p_payment_status is not null
     and not private.has_company_role(v_order.company_id, array['manager','supervisor']::text[]) then
    raise exception 'تعديل حالة الدفع متاح للمدير والمشرف فقط';
  end if;
  if p_payment_status is not null and p_payment_status not in ('unpaid','partial','paid','refunded') then
    raise exception 'حالة الدفع غير صحيحة';
  end if;

  if v_order.inventory_applied_at is not null
     and p_status is not null and p_status <> 'completed' then
    raise exception 'الطلب المكتمل والمخصوم مخزونياً لا يمكن إرجاعه لحالة أخرى؛ استخدم إجراء إرجاع مستقل';
  end if;

  if p_status='completed' and v_order.inventory_applied_at is null then
    if v_order.fulfillment_type='delivery' and v_order.delivery_status<>'delivered' then
      raise exception 'لا يمكن إكمال طلب التوصيل قبل تأكيد استلام الزبون';
    end if;

    for v_item in
      select oi.id,oi.product_id,oi.variant_id,oi.quantity
      from public.order_items oi
      where oi.order_id=v_order.id and oi.company_id=v_order.company_id
      order by oi.product_id,oi.variant_id,oi.id
    loop
      if v_item.product_id is null then
        continue;
      end if;

      if v_item.variant_id is not null then
        update public.product_variants pv
        set stock_quantity=pv.stock_quantity-v_item.quantity,updated_at=now()
        where pv.id=v_item.variant_id
          and pv.product_id=v_item.product_id
          and pv.company_id=v_order.company_id
          and pv.stock_quantity>=v_item.quantity
        returning pv.stock_quantity into v_stock;

        if not found then
          raise exception 'المخزون غير كافٍ لأحد المقاسات أو الألوان؛ لم يتم إكمال الطلب';
        end if;
      else
        update public.products p
        set stock_quantity=p.stock_quantity-v_item.quantity,updated_at=now()
        where p.id=v_item.product_id
          and p.company_id=v_order.company_id
          and p.stock_quantity is not null
          and p.stock_quantity>=v_item.quantity
        returning p.stock_quantity into v_stock;

        if not found then
          select p.stock_quantity into v_stock
          from public.products p
          where p.id=v_item.product_id and p.company_id=v_order.company_id;
          if not found then
            raise exception 'أحد منتجات الطلب لم يعد موجوداً ضمن الشركة';
          end if;
          if v_stock is not null then
            raise exception 'المخزون غير كافٍ لأحد المنتجات؛ لم يتم إكمال الطلب';
          end if;
          -- NULL stock_quantity means this product is not stock-tracked.
          continue;
        end if;
      end if;

      insert into public.inventory_movements(
        company_id,product_id,variant_id,order_item_id,quantity_delta,
        reason,reference_order_id,created_by
      ) values (
        v_order.company_id,v_item.product_id,v_item.variant_id,v_item.id,
        -v_item.quantity,'order_fulfillment',v_order.id,auth.uid()
      );
    end loop;

    update public.orders
    set inventory_applied_at=now()
    where id=v_order.id and company_id=v_order.company_id;
  end if;

  update public.orders
  set status=coalesce(p_status,status),
      payment_status=coalesce(p_payment_status,payment_status),
      updated_at=now()
  where id=v_order.id and company_id=v_order.company_id;

  return true;
end;
$$;

revoke all on function public.create_company_order(uuid,uuid,text,text,jsonb,uuid) from public,anon;
grant execute on function public.create_company_order(uuid,uuid,text,text,jsonb,uuid) to authenticated;
revoke all on function public.update_company_order_status(uuid,text,text) from public,anon;
grant execute on function public.update_company_order_status(uuid,text,text) to authenticated;

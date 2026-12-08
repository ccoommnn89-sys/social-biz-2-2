-- Select the branch from the customer, assigned employee or selected catalog item.
create or replace function public.create_company_order(
  p_company_id uuid,
  p_customer_id uuid,
  p_currency_code text,
  p_notes text,
  p_items jsonb,
  p_assigned_to uuid default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_order_id uuid;
  v_order_number bigint;
  v_item jsonb;
  v_product record;
  v_variant record;
  v_quantity numeric(12,2);
  v_unit_price numeric(12,2);
  v_product_name text;
  v_variant_label text;
  v_variant_id uuid;
  v_manual_size text;
  v_is_online_agent boolean;
  v_branch_id uuid;
  v_candidate_branch uuid;
begin
  if auth.uid() is null then raise exception 'يجب تسجيل الدخول'; end if;
  v_is_online_agent := exists(
    select 1 from public.company_members cm
    where cm.company_id=p_company_id and cm.user_id=auth.uid()
      and cm.role='agent' and cm.employee_type='electronic'
  );
  if not private.has_company_role(p_company_id,array['manager','supervisor']::text[]) and not v_is_online_agent then
    raise exception 'غير مخول لإنشاء طلب ضمن هذه الشركة';
  end if;
  if p_currency_code is null or p_currency_code not in ('IQD','USD') then
    raise exception 'عملة الطلب غير مدعومة';
  end if;
  if p_items is null or jsonb_typeof(p_items)<>'array' or jsonb_array_length(p_items)<1 or jsonb_array_length(p_items)>50 then
    raise exception 'يجب إضافة منتج واحد على الأقل وبحد أقصى 50 منتجاً';
  end if;

  if p_assigned_to is not null then
    select cm.branch_id into v_branch_id from public.company_members cm
    where cm.company_id=p_company_id and cm.user_id=p_assigned_to;
    if not found then raise exception 'الموظف المحدد ليس عضواً في الشركة'; end if;
  end if;

  if p_customer_id is not null then
    select c.branch_id into v_candidate_branch from public.customers c
    where c.id=p_customer_id and c.company_id=p_company_id;
    if not found then raise exception 'الزبون غير موجود ضمن هذه الشركة'; end if;
    if v_branch_id is not null and v_branch_id<>v_candidate_branch then
      raise exception 'الزبون والموظف المحدد يتبعان فرعين مختلفين';
    end if;
    v_branch_id:=coalesce(v_branch_id,v_candidate_branch);
  end if;

  if v_branch_id is null then
    select p.branch_id into v_branch_id
    from jsonb_array_elements(p_items) item
    join public.products p
      on p.id=nullif(item.value->>'product_id','')::uuid
     and p.company_id=p_company_id
    where nullif(item.value->>'product_id','') is not null
    limit 1;
  end if;
  if v_branch_id is null then
    v_branch_id:=private.current_company_branch_id(p_company_id);
  end if;
  if v_branch_id is null or not private.can_access_company_branch(p_company_id,v_branch_id) then
    raise exception 'لا تملك صلاحية إنشاء طلب لهذا الفرع';
  end if;

  if v_is_online_agent and (
    p_assigned_to is null
    or not exists(
      select 1 from public.company_members cm
      where cm.company_id=p_company_id and cm.user_id=p_assigned_to
        and cm.role='agent' and cm.employee_type='onsite'
        and cm.branch_id=v_branch_id
    )
  ) then
    raise exception 'يجب إسناد الطلب إلى موظف حضوري من الفرع نفسه';
  end if;

  v_order_number:=private.next_company_order_number(p_company_id);
  insert into public.orders(company_id,branch_id,order_number,customer_id,currency_code,notes,assigned_to,created_by)
  values(p_company_id,v_branch_id,v_order_number,p_customer_id,p_currency_code,
    nullif(trim(coalesce(p_notes,'')),''),p_assigned_to,auth.uid())
  returning id into v_order_id;

  for v_item in select value from jsonb_array_elements(p_items) loop
    v_variant_id:=null;
    v_variant_label:=null;
    v_manual_size:=nullif(trim(coalesce(v_item->>'size_label','')),'');
    v_quantity:=nullif(v_item->>'quantity','')::numeric;
    if v_quantity is null or v_quantity<=0 or v_quantity>1000000 then
      raise exception 'كمية المنتج غير صحيحة';
    end if;

    if nullif(trim(coalesce(v_item->>'product_id','')),'') is null then
      v_product_name:=trim(coalesce(v_item->>'product_name',''));
      v_unit_price:=nullif(v_item->>'unit_price','')::numeric;
      if v_product_name='' or char_length(v_product_name)>160 then
        raise exception 'اسم المنتج اليدوي مطلوب وبحد أقصى 160 حرفاً';
      end if;
      if v_unit_price is null or v_unit_price<0 or v_unit_price>100000000000 or v_unit_price<>round(v_unit_price,2) then
        raise exception 'سعر المنتج اليدوي غير صحيح';
      end if;
      if v_manual_size is not null then v_product_name:=v_product_name||' — قياس '||v_manual_size; end if;
      insert into public.order_items(company_id,order_id,product_id,variant_id,product_name,unit_price,quantity)
      values(p_company_id,v_order_id,null,null,v_product_name,v_unit_price,v_quantity);
      continue;
    end if;

    select p.id,p.name,p.price,p.currency_code,p.is_active,p.branch_id into v_product
    from public.products p
    where p.id=(v_item->>'product_id')::uuid and p.company_id=p_company_id
    for share;
    if not found or not v_product.is_active then raise exception 'أحد المنتجات غير موجود أو موقوف'; end if;
    if v_product.branch_id<>v_branch_id then raise exception 'جميع منتجات الطلب يجب أن تتبع الفرع نفسه'; end if;
    if v_product.currency_code<>p_currency_code then raise exception 'عملة جميع المنتجات يجب أن تطابق عملة الطلب'; end if;
    v_unit_price:=v_product.price;
    v_product_name:=v_product.name;

    if nullif(v_item->>'variant_id','') is not null then
      select pv.id,pv.price,pv.stock_quantity,pv.is_active,pv.size_label,pv.color_label,pv.sku,pv.branch_id into v_variant
      from public.product_variants pv
      where pv.id=(v_item->>'variant_id')::uuid
        and pv.product_id=v_product.id and pv.company_id=p_company_id
      for update;
      if not found or not v_variant.is_active then raise exception 'متغير المنتج غير موجود أو موقوف'; end if;
      if v_variant.branch_id<>v_branch_id then raise exception 'متغير المنتج لا يتبع الفرع المحدد'; end if;
      if v_variant.stock_quantity<v_quantity then raise exception 'الكمية المطلوبة أكبر من مخزون هذا المقاس أو اللون'; end if;
      v_variant_id:=v_variant.id;
      v_unit_price:=v_variant.price;
      v_variant_label:=concat_ws(' / ',nullif(v_variant.size_label,''),nullif(v_variant.color_label,''),nullif(v_variant.sku,''));
      if v_variant_label is not null and v_variant_label<>'' then v_product_name:=v_product_name||' — '||v_variant_label; end if;
    elsif v_manual_size is not null then
      v_product_name:=v_product_name||' — قياس '||v_manual_size;
    end if;

    insert into public.order_items(company_id,order_id,product_id,variant_id,product_name,unit_price,quantity)
    values(p_company_id,v_order_id,v_product.id,v_variant_id,v_product_name,v_unit_price,v_quantity);
  end loop;
  return v_order_id;
end;
$$;

-- Purchase receipt branch is derived from the first selected product; every item must match it.
create or replace function public.record_company_purchase(
  p_company_id uuid,
  p_supplier_name text,
  p_invoice_number text,
  p_currency_code text,
  p_purchase_date date,
  p_notes text,
  p_items jsonb
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_receipt_id uuid;
  v_item jsonb;
  v_product_id uuid;
  v_variant_id uuid;
  v_quantity numeric(14,3);
  v_unit_cost numeric(14,4);
  v_old_stock numeric;
  v_old_cost numeric;
  v_new_stock numeric;
  v_new_cost numeric(14,4);
  v_product_currency text;
  v_product_branch uuid;
  v_variant_branch uuid;
  v_purchase_item_id uuid;
  v_total numeric(14,2):=0;
  v_count integer:=0;
  v_branch_id uuid;
begin
  if auth.uid() is null or not private.has_company_role(p_company_id,array['manager']::text[]) then
    raise exception 'تسجيل المشتريات متاح لمدير الشركة فقط';
  end if;
  if p_supplier_name is null or char_length(btrim(p_supplier_name))<2 or char_length(btrim(p_supplier_name))>160 then
    raise exception 'اسم المجهز يجب أن يكون بين حرفين و160 حرفاً';
  end if;
  if p_invoice_number is not null and char_length(p_invoice_number)>100 then raise exception 'رقم الفاتورة أطول من المسموح'; end if;
  if p_currency_code is null or p_currency_code not in ('IQD','USD') then raise exception 'عملة الشراء غير مدعومة'; end if;
  if p_notes is not null and char_length(p_notes)>1000 then raise exception 'ملاحظات الشراء أطول من المسموح'; end if;
  if p_items is null or jsonb_typeof(p_items)<>'array' or jsonb_array_length(p_items)<1 or jsonb_array_length(p_items)>50 then
    raise exception 'أضف منتجاً واحداً على الأقل وبحد أقصى 50 صنفاً';
  end if;

  begin
    v_product_id:=nullif(p_items->0->>'product_id','')::uuid;
  exception when others then
    raise exception 'المنتج الأول في سند الشراء غير صحيح';
  end;
  select p.branch_id into v_branch_id from public.products p
  where p.id=v_product_id and p.company_id=p_company_id;
  if not found then raise exception 'المنتج الأول غير موجود ضمن الشركة'; end if;

  insert into public.company_purchase_receipts(
    company_id,branch_id,supplier_name,invoice_number,currency_code,purchase_date,notes,created_by
  ) values(
    p_company_id,v_branch_id,btrim(p_supplier_name),nullif(btrim(coalesce(p_invoice_number,'')),''),
    p_currency_code,coalesce(p_purchase_date,(now() at time zone 'Asia/Baghdad')::date),
    nullif(btrim(coalesce(p_notes,'')),''),auth.uid()
  ) returning id into v_receipt_id;

  for v_item in select value from jsonb_array_elements(p_items) loop
    v_count:=v_count+1;
    begin
      v_product_id:=nullif(v_item->>'product_id','')::uuid;
      v_variant_id:=nullif(v_item->>'variant_id','')::uuid;
      v_quantity:=(v_item->>'quantity')::numeric;
      v_unit_cost:=(v_item->>'unit_cost')::numeric;
    exception when others then
      raise exception 'بيانات أحد أصناف الشراء غير صحيحة';
    end;

    if v_product_id is null or v_quantity is null or v_quantity<=0 or v_quantity>1000000
       or v_unit_cost is null or v_unit_cost<0 or v_unit_cost>1000000000 then
      raise exception 'تحقق من المنتج والكمية وتكلفة الوحدة';
    end if;

    select p.currency_code,p.branch_id into v_product_currency,v_product_branch
    from public.products p where p.id=v_product_id and p.company_id=p_company_id for update;
    if not found then raise exception 'أحد المنتجات غير موجود ضمن هذه الشركة'; end if;
    if v_product_branch<>v_branch_id then raise exception 'كل أصناف سند الشراء يجب أن تتبع الفرع نفسه'; end if;
    if v_product_currency<>p_currency_code then raise exception 'عملة الشراء يجب أن تطابق عملة المنتج'; end if;

    if v_variant_id is not null then
      select pv.stock_quantity,pv.average_cost,pv.branch_id
      into v_old_stock,v_old_cost,v_variant_branch
      from public.product_variants pv
      where pv.id=v_variant_id and pv.product_id=v_product_id and pv.company_id=p_company_id
      for update;
      if not found then raise exception 'أحد متغيرات المنتج غير موجود'; end if;
      if v_variant_branch<>v_branch_id then raise exception 'متغير المنتج لا يتبع الفرع نفسه'; end if;
      v_new_stock:=coalesce(v_old_stock,0)+v_quantity;
      v_new_cost:=case
        when v_old_cost is null or coalesce(v_old_stock,0)=0 then v_unit_cost
        else round(((coalesce(v_old_stock,0)*v_old_cost)+(v_quantity*v_unit_cost))/v_new_stock,4)
      end;
      update public.product_variants set stock_quantity=v_new_stock,average_cost=v_new_cost,updated_at=now()
      where id=v_variant_id and company_id=p_company_id;
    else
      select p.stock_quantity,p.average_cost into v_old_stock,v_old_cost
      from public.products p where p.id=v_product_id and p.company_id=p_company_id for update;
      v_new_stock:=coalesce(v_old_stock,0)+v_quantity;
      v_new_cost:=case
        when v_old_cost is null or coalesce(v_old_stock,0)=0 then v_unit_cost
        else round(((coalesce(v_old_stock,0)*v_old_cost)+(v_quantity*v_unit_cost))/v_new_stock,4)
      end;
      update public.products set stock_quantity=v_new_stock,average_cost=v_new_cost,updated_at=now()
      where id=v_product_id and company_id=p_company_id;
    end if;

    insert into public.company_purchase_items(company_id,receipt_id,product_id,variant_id,quantity,unit_cost)
    values(p_company_id,v_receipt_id,v_product_id,v_variant_id,v_quantity,v_unit_cost)
    returning id into v_purchase_item_id;

    insert into public.inventory_movements(company_id,product_id,variant_id,purchase_item_id,quantity_delta,unit_cost,reason,created_by)
    values(p_company_id,v_product_id,v_variant_id,v_purchase_item_id,v_quantity,v_unit_cost,'purchase_receipt',auth.uid());

    v_total:=v_total+round(v_quantity*v_unit_cost,2);
  end loop;

  update public.company_purchase_receipts set total_amount=v_total where id=v_receipt_id and company_id=p_company_id;
  return v_receipt_id;
end;
$$;

-- Commission rules and commission entries follow the employee's assigned branch.
create or replace function public.create_employee_commission(
  p_company_id uuid, p_user_id uuid, p_basis_amount numeric, p_currency_code text, p_note text default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare v_rate numeric; v_id uuid; v_branch_id uuid;
begin
  if auth.uid() is null or not private.has_company_role(p_company_id,array['manager','supervisor']) then
    raise exception 'غير مخول لتسجيل العمولة';
  end if;
  if p_basis_amount is null or p_basis_amount<=0 or p_basis_amount>100000000000 then raise exception 'مبلغ الأساس غير صحيح'; end if;
  if p_currency_code not in ('IQD','USD') then raise exception 'العملة غير مدعومة'; end if;
  select branch_id into v_branch_id from public.company_members
  where company_id=p_company_id and user_id=p_user_id;
  if not found or not private.can_access_company_branch(p_company_id,v_branch_id) then
    raise exception 'الموظف لا يتبع فرعاً يمكنك إدارته';
  end if;
  select rate_percent into v_rate from public.employee_commission_rules
  where company_id=p_company_id and user_id=p_user_id and branch_id=v_branch_id and is_active=true;
  if v_rate is null then raise exception 'حدد نسبة عمولة للموظف في فرعه أولاً'; end if;
  insert into public.employee_commissions(company_id,user_id,basis_amount,rate_percent,commission_amount,currency_code,note,created_by)
  values(p_company_id,p_user_id,p_basis_amount,v_rate,round(p_basis_amount*v_rate/100,2),p_currency_code,
    nullif(trim(coalesce(p_note,'')),''),auth.uid())
  returning id into v_id;
  return v_id;
end;
$$;

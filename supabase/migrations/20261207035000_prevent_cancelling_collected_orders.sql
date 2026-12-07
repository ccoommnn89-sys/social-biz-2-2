-- Prevent cancelling an order after money has been collected until a formal refund flow exists.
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

  if p_payment_status is not null and p_payment_status is distinct from v_order.payment_status then
    raise exception 'حالة الدفع تتحدث تلقائياً من سجل التحصيل؛ لا يمكن تغييرها يدوياً';
  end if;

  if p_status='cancelled' and exists (
    select 1 from public.company_order_payments cp
    where cp.order_id=v_order.id and cp.company_id=v_order.company_id
  ) then
    raise exception 'لا يمكن إلغاء طلب بعد تسجيل تحصيل؛ يجب معالجة المبلغ من الإدارة المالية أولاً';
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
      if v_item.product_id is null then continue; end if;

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
          if not found then raise exception 'أحد منتجات الطلب لم يعد موجوداً ضمن الشركة'; end if;
          if v_stock is not null then
            raise exception 'المخزون غير كافٍ لأحد المنتجات؛ لم يتم إكمال الطلب';
          end if;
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
  set status=coalesce(p_status,status),updated_at=now()
  where id=v_order.id and company_id=v_order.company_id;

  return true;
end;
$$;

revoke all on function public.update_company_order_status(uuid,text,text) from public,anon;
grant execute on function public.update_company_order_status(uuid,text,text) to authenticated;

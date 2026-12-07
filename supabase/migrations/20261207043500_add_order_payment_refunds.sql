-- Auditable, idempotent order-payment refunds.
create table if not exists public.company_order_payment_refunds (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  order_id uuid not null,
  payment_id uuid not null,
  financial_transaction_id uuid not null unique references public.company_financial_transactions(id) on delete restrict,
  amount numeric(14,2) not null check (amount > 0),
  currency_code text not null check (currency_code in ('IQD','USD')),
  refund_method text not null check (refund_method in ('cash','card','bank_transfer','wallet','other')),
  reason text,
  idempotency_key uuid not null unique,
  created_by uuid not null references auth.users(id),
  created_at timestamptz not null default now(),
  constraint company_order_payment_refunds_order_company_fkey foreign key (order_id, company_id) references public.orders(id, company_id) on delete restrict,
  constraint company_order_payment_refunds_payment_fkey foreign key (payment_id) references public.company_order_payments(id) on delete restrict
);
create index if not exists company_order_payment_refunds_order_idx on public.company_order_payment_refunds(company_id, order_id, created_at desc);
create index if not exists company_order_payment_refunds_payment_idx on public.company_order_payment_refunds(payment_id, created_at desc);
alter table public.company_order_payment_refunds enable row level security;
revoke all on public.company_order_payment_refunds from public, anon, authenticated;
grant select on public.company_order_payment_refunds to authenticated;
drop policy if exists company_order_payment_refunds_read_manager on public.company_order_payment_refunds;
create policy company_order_payment_refunds_read_manager on public.company_order_payment_refunds for select to authenticated using (private.has_company_role(company_id, array['manager']::text[]));

create or replace function public.record_company_order_payment_refund(
  p_payment_id uuid, p_amount numeric, p_refund_method text, p_reason text, p_idempotency_key uuid
) returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_payment public.company_order_payments%rowtype;
  v_order public.orders%rowtype;
  v_existing public.company_order_payment_refunds%rowtype;
  v_already_refunded numeric(14,2);
  v_order_net numeric(14,2);
  v_order_refunded numeric(14,2);
  v_financial_id uuid;
  v_refund_id uuid;
  v_method_label text;
begin
  if auth.uid() is null then raise exception 'يجب تسجيل الدخول'; end if;
  if p_idempotency_key is null then raise exception 'معرّف عملية الاسترجاع مطلوب'; end if;
  if p_amount is null or p_amount <= 0 or p_amount > 1000000000000 or p_amount <> round(p_amount,2) then raise exception 'مبلغ الاسترجاع غير صحيح؛ استخدم منزلتين عشريتين كحد أقصى'; end if;
  if p_refund_method not in ('cash','card','bank_transfer','wallet','other') then raise exception 'طريقة الاسترجاع غير مدعومة'; end if;
  if p_reason is not null and char_length(trim(p_reason)) > 500 then raise exception 'سبب الاسترجاع أطول من المسموح'; end if;
  select * into v_payment from public.company_order_payments where id=p_payment_id for update;
  if not found then raise exception 'دفعة الطلب غير موجودة'; end if;
  select * into v_order from public.orders where id=v_payment.order_id and company_id=v_payment.company_id for update;
  if not found then raise exception 'الطلب المرتبط بالدفعة غير موجود'; end if;
  if not private.has_company_role(v_order.company_id, array['manager']::text[]) then raise exception 'استرجاع مبالغ الطلب متاح للمدير فقط'; end if;
  select * into v_existing from public.company_order_payment_refunds where idempotency_key=p_idempotency_key for update;
  if found then
    if v_existing.payment_id<>p_payment_id or v_existing.order_id<>v_order.id or v_existing.company_id<>v_order.company_id or v_existing.amount<>p_amount or v_existing.refund_method<>p_refund_method or v_existing.created_by<>auth.uid() then
      raise exception 'معرّف الاسترجاع مستخدم سابقاً لعملية مختلفة';
    end if;
    return v_existing.id;
  end if;
  select coalesce(sum(amount),0)::numeric(14,2) into v_already_refunded from public.company_order_payment_refunds where payment_id=p_payment_id;
  if v_already_refunded+p_amount>v_payment.amount then raise exception 'مبلغ الاسترجاع أكبر من المتبقي القابل للاسترجاع لهذه الدفعة'; end if;
  v_method_label := case p_refund_method when 'cash' then 'نقداً' when 'card' then 'بطاقة' when 'bank_transfer' then 'تحويل مصرفي' when 'wallet' then 'محفظة إلكترونية' else 'أخرى' end;
  insert into public.company_financial_transactions(company_id,kind,amount,currency_code,category,description,transaction_date,created_by,reference_order_id)
  values (v_order.company_id,'expense',p_amount,v_order.currency_code,'استرجاع طلب','استرجاع الطلب رقم '||v_order.order_number::text||' · '||v_method_label||case when nullif(trim(p_reason),'') is null then '' else ' · '||trim(p_reason) end,(now() at time zone 'Asia/Baghdad')::date,auth.uid(),v_order.id)
  returning id into v_financial_id;
  insert into public.company_order_payment_refunds(company_id,order_id,payment_id,financial_transaction_id,amount,currency_code,refund_method,reason,idempotency_key,created_by)
  values (v_order.company_id,v_order.id,v_payment.id,v_financial_id,p_amount,v_order.currency_code,p_refund_method,nullif(trim(p_reason),''),p_idempotency_key,auth.uid())
  returning id into v_refund_id;
  select
    (coalesce((select sum(cp.amount) from public.company_order_payments cp where cp.order_id=v_order.id and cp.company_id=v_order.company_id),0)-coalesce((select sum(r.amount) from public.company_order_payment_refunds r where r.order_id=v_order.id and r.company_id=v_order.company_id),0))::numeric(14,2),
    coalesce((select sum(r.amount) from public.company_order_payment_refunds r where r.order_id=v_order.id and r.company_id=v_order.company_id),0)::numeric(14,2)
  into v_order_net,v_order_refunded;
  update public.orders set payment_status=case when v_order_net>=total_amount then 'paid' when v_order_net>0 then 'partial' when v_order_refunded>0 then 'refunded' else 'unpaid' end,updated_at=now()
  where id=v_order.id and company_id=v_order.company_id;
  return v_refund_id;
end;
$$;
revoke all on function public.record_company_order_payment_refund(uuid,numeric,text,text,uuid) from public,anon;
grant execute on function public.record_company_order_payment_refund(uuid,numeric,text,text,uuid) to authenticated;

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

  if p_status='cancelled' and (
    coalesce((select sum(cp.amount) from public.company_order_payments cp
      where cp.order_id=v_order.id and cp.company_id=v_order.company_id),0)
    - coalesce((select sum(r.amount) from public.company_order_payment_refunds r
      where r.order_id=v_order.id and r.company_id=v_order.company_id),0)
  ) > 0 then
    raise exception 'لا يمكن إلغاء الطلب قبل استرجاع كامل المبلغ المحصّل';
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

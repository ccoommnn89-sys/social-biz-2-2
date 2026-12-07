-- Track physical item returns separately from money refunds.
create table if not exists public.company_order_item_returns (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  order_id uuid not null,
  order_item_id uuid not null references public.order_items(id) on delete restrict,
  quantity numeric(14,3) not null check (quantity > 0),
  reason text,
  inventory_movement_id uuid references public.inventory_movements(id) on delete restrict,
  idempotency_key uuid not null unique,
  created_by uuid not null references auth.users(id),
  created_at timestamptz not null default now(),
  constraint company_order_item_returns_order_company_fkey
    foreign key (order_id, company_id) references public.orders(id, company_id) on delete restrict
);
create index if not exists company_order_item_returns_item_idx
  on public.company_order_item_returns(company_id, order_item_id, created_at desc);
alter table public.company_order_item_returns enable row level security;
revoke all on public.company_order_item_returns from public, anon, authenticated;
grant select on public.company_order_item_returns to authenticated;
drop policy if exists company_order_item_returns_read_manager on public.company_order_item_returns;
create policy company_order_item_returns_read_manager on public.company_order_item_returns
  for select to authenticated
  using (private.has_company_role(company_id, array['manager']::text[]));

create or replace function public.record_company_order_item_return(
  p_order_item_id uuid,
  p_quantity numeric,
  p_reason text,
  p_idempotency_key uuid
) returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_item public.order_items%rowtype;
  v_order public.orders%rowtype;
  v_existing public.company_order_item_returns%rowtype;
  v_already_returned numeric(14,3);
  v_product_stock numeric;
  v_movement_id uuid;
  v_return_id uuid;
begin
  if auth.uid() is null then raise exception 'يجب تسجيل الدخول'; end if;
  if p_idempotency_key is null then raise exception 'معرّف عملية الإرجاع مطلوب'; end if;
  if p_quantity is null or p_quantity <= 0 or p_quantity > 1000000000 then
    raise exception 'كمية الإرجاع غير صحيحة';
  end if;
  if p_reason is not null and char_length(trim(p_reason)) > 300 then
    raise exception 'سبب الإرجاع أطول من المسموح';
  end if;

  select * into v_item from public.order_items where id=p_order_item_id for update;
  if not found then raise exception 'صنف الطلب غير موجود'; end if;
  select * into v_order from public.orders
  where id=v_item.order_id and company_id=v_item.company_id for update;
  if not found then raise exception 'الطلب غير موجود'; end if;
  if not private.has_company_role(v_order.company_id, array['manager']::text[]) then
    raise exception 'إرجاع البضاعة للمخزون متاح للمدير فقط';
  end if;
  if v_order.status<>'completed' or v_order.inventory_applied_at is null then
    raise exception 'لا يمكن إرجاع الصنف للمخزون قبل إكمال الطلب وخصم مخزونه';
  end if;
  select * into v_existing from public.company_order_item_returns
  where idempotency_key=p_idempotency_key for update;
  if found then
    if v_existing.order_item_id<>p_order_item_id or v_existing.quantity<>p_quantity
       or v_existing.company_id<>v_order.company_id or v_existing.created_by<>auth.uid() then
      raise exception 'معرّف الإرجاع مستخدم سابقاً لعملية مختلفة';
    end if;
    return v_existing.id;
  end if;
  select coalesce(sum(quantity),0)::numeric(14,3) into v_already_returned
  from public.company_order_item_returns where order_item_id=p_order_item_id;
  if v_already_returned+p_quantity>v_item.quantity then
    raise exception 'كمية الإرجاع تتجاوز الكمية المباعة والمتبقية للإرجاع';
  end if;
  if v_item.product_id is null then
    raise exception 'هذا الصنف غير مرتبط بمنتج في المخزون؛ لا يمكن إضافته للمخزون تلقائياً';
  end if;

  if v_item.variant_id is not null then
    update public.product_variants
    set stock_quantity=stock_quantity+p_quantity,updated_at=now()
    where id=v_item.variant_id and product_id=v_item.product_id
      and company_id=v_order.company_id
    returning stock_quantity into v_product_stock;
    if not found then raise exception 'المقاس أو اللون المرتبط بالصنف غير موجود'; end if;
  else
    update public.products
    set stock_quantity=stock_quantity+p_quantity,updated_at=now()
    where id=v_item.product_id and company_id=v_order.company_id
      and stock_quantity is not null
    returning stock_quantity into v_product_stock;
    if not found then
      select stock_quantity into v_product_stock from public.products
      where id=v_item.product_id and company_id=v_order.company_id;
      if not found then raise exception 'المنتج غير موجود ضمن الشركة'; end if;
    end if;
  end if;

  if v_product_stock is not null then
    insert into public.inventory_movements(
      company_id,product_id,variant_id,order_item_id,quantity_delta,
      reason,reference_order_id,created_by
    ) values (
      v_order.company_id,v_item.product_id,v_item.variant_id,v_item.id,
      p_quantity,'order_return',v_order.id,auth.uid()
    ) returning id into v_movement_id;
  end if;

  insert into public.company_order_item_returns(
    company_id,order_id,order_item_id,quantity,reason,inventory_movement_id,idempotency_key,created_by
  ) values (
    v_order.company_id,v_order.id,v_item.id,p_quantity,nullif(trim(p_reason),''),
    v_movement_id,p_idempotency_key,auth.uid()
  ) returning id into v_return_id;
  return v_return_id;
end;
$$;
revoke all on function public.record_company_order_item_return(uuid,numeric,text,uuid) from public,anon;
grant execute on function public.record_company_order_item_return(uuid,numeric,text,uuid) to authenticated;

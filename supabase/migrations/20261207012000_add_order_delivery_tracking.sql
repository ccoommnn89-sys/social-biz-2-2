-- Add an explicit delivery lifecycle to company orders.
alter table public.orders
  add column if not exists delivery_status text not null default 'pending';

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conrelid='public.orders'::regclass and conname='orders_delivery_status_check'
  ) then
    alter table public.orders
      add constraint orders_delivery_status_check
      check (delivery_status in ('pending','assigned','picked_up','delivered','failed'));
  end if;
end $$;

create or replace function public.update_company_order_delivery_status(
  p_order_id uuid,
  p_delivery_status text
) returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_company_id uuid;
  v_assigned_to uuid;
  v_fulfillment_type text;
begin
  if auth.uid() is null then
    raise exception 'يجب تسجيل الدخول';
  end if;

  if p_delivery_status not in ('pending','assigned','picked_up','delivered','failed') then
    raise exception 'حالة التوصيل غير صحيحة';
  end if;

  select company_id, assigned_to, fulfillment_type
    into v_company_id, v_assigned_to, v_fulfillment_type
  from public.orders
  where id = p_order_id;

  if v_company_id is null then return false; end if;

  if v_fulfillment_type <> 'delivery' then
    raise exception 'تتبع التوصيل متاح لطلبات التوصيل فقط';
  end if;

  if not (
    private.has_company_role(v_company_id, array['manager','supervisor']::text[])
    or (v_assigned_to = auth.uid() and private.has_company_role(v_company_id, array['agent']::text[]))
  ) then
    raise exception 'غير مخول لتحديث حالة التوصيل';
  end if;

  update public.orders
  set delivery_status = p_delivery_status,
      updated_at = now()
  where id = p_order_id and company_id = v_company_id;

  return true;
end;
$$;

revoke all on function public.update_company_order_delivery_status(uuid,text) from public, anon;
grant execute on function public.update_company_order_delivery_status(uuid,text) to authenticated;

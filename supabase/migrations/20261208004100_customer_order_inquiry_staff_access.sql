-- Allow company order-support staff to search orders by customer phone and read order lines.
-- The access remains scoped to the authenticated user's own company.
drop policy if exists orders_select on public.orders;
create policy orders_select on public.orders
for select to authenticated
using (private.has_company_role(company_id, array['manager','supervisor','agent']::text[]));

drop policy if exists order_items_select on public.order_items;
create policy order_items_select on public.order_items
for select to authenticated
using (private.has_company_role(company_id, array['manager','supervisor','agent']::text[]));

-- Staff inquiry notes are visible to all authenticated employees in the same company.
drop policy if exists company_order_delivery_events_select on public.company_order_delivery_events;
create policy company_order_delivery_events_select on public.company_order_delivery_events
for select to authenticated
using (private.has_company_role(company_id, array['manager','supervisor','agent']::text[]));

drop policy if exists company_order_delivery_events_insert on public.company_order_delivery_events;
create policy company_order_delivery_events_insert on public.company_order_delivery_events
for insert to authenticated
with check (
  created_by = (select auth.uid())
  and private.has_company_role(company_id, array['manager','supervisor','agent']::text[])
  and exists (
    select 1 from public.orders o
    where o.id = order_id and o.company_id = company_order_delivery_events.company_id
  )
);

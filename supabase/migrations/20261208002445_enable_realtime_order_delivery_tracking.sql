-- Stream order and delivery tracking changes to subscribed company staff.
alter publication supabase_realtime add table public.orders, public.company_order_delivery_tracking, public.company_order_delivery_events;

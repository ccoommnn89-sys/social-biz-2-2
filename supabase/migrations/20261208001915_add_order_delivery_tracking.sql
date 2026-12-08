-- MADARIK order delivery tracking details and immutable timeline.
create table if not exists public.company_order_delivery_tracking (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  order_id uuid not null,
  provider_type text not null default 'onsite_employee' check (provider_type in ('delivery_company','courier','onsite_employee')),
  provider_name text, tracking_number text, courier_name text, courier_phone text,
  estimated_delivery_at timestamptz, last_location_text text,
  latitude double precision, longitude double precision, last_location_at timestamptz,
  created_by uuid not null references auth.users(id), updated_by uuid not null references auth.users(id),
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  constraint company_order_delivery_tracking_order_company_fk foreign key(order_id,company_id) references public.orders(id,company_id) on delete cascade,
  constraint company_order_delivery_tracking_order_unique unique(order_id),
  constraint company_order_delivery_tracking_provider_name_len check(provider_name is null or char_length(provider_name)<=160),
  constraint company_order_delivery_tracking_number_len check(tracking_number is null or char_length(tracking_number)<=160),
  constraint company_order_delivery_tracking_courier_name_len check(courier_name is null or char_length(courier_name)<=160),
  constraint company_order_delivery_tracking_courier_phone_len check(courier_phone is null or char_length(courier_phone)<=40),
  constraint company_order_delivery_tracking_location_len check(last_location_text is null or char_length(last_location_text)<=500),
  constraint company_order_delivery_tracking_lat check(latitude is null or latitude between -90 and 90),
  constraint company_order_delivery_tracking_lon check(longitude is null or longitude between -180 and 180),
  constraint company_order_delivery_tracking_coordinates_pair check((latitude is null)=(longitude is null))
);
create table if not exists public.company_order_delivery_events (
  id uuid primary key default gen_random_uuid(), company_id uuid not null references public.companies(id) on delete cascade,
  order_id uuid not null, status text not null check(status in ('pending','assigned','picked_up','delivered','failed')),
  source text not null default 'staff' check(source in ('staff','delivery_company','courier','onsite_employee')),
  note text, location_text text, latitude double precision, longitude double precision,
  created_by uuid references auth.users(id) on delete set null, created_at timestamptz not null default now(),
  constraint company_order_delivery_events_order_company_fk foreign key(order_id,company_id) references public.orders(id,company_id) on delete cascade,
  constraint company_order_delivery_events_note_len check(note is null or char_length(note)<=1000),
  constraint company_order_delivery_events_location_len check(location_text is null or char_length(location_text)<=500),
  constraint company_order_delivery_events_lat check(latitude is null or latitude between -90 and 90),
  constraint company_order_delivery_events_lon check(longitude is null or longitude between -180 and 180),
  constraint company_order_delivery_events_coordinates_pair check((latitude is null)=(longitude is null))
);
create index if not exists company_order_delivery_tracking_company_idx on public.company_order_delivery_tracking(company_id,updated_at desc);
create index if not exists company_order_delivery_events_order_idx on public.company_order_delivery_events(company_id,order_id,created_at desc);
alter table public.company_order_delivery_tracking enable row level security;
alter table public.company_order_delivery_events enable row level security;
revoke all on public.company_order_delivery_tracking,public.company_order_delivery_events from public,anon,authenticated;
grant select,insert,update on public.company_order_delivery_tracking to authenticated;
grant select,insert on public.company_order_delivery_events to authenticated;
create policy company_order_delivery_tracking_select on public.company_order_delivery_tracking for select to authenticated using (
 private.has_company_role(company_id,array['manager','supervisor']::text[]) or
 (private.has_company_role(company_id,array['agent']::text[]) and exists(select 1 from public.orders o where o.id=order_id and o.company_id=company_id and (o.assigned_to=(select auth.uid()) or o.created_by=(select auth.uid()))))
);
create policy company_order_delivery_tracking_insert on public.company_order_delivery_tracking for insert to authenticated with check (
 created_by=(select auth.uid()) and updated_by=(select auth.uid()) and
 (private.has_company_role(company_id,array['manager','supervisor']::text[]) or
 (private.has_company_role(company_id,array['agent']::text[]) and exists(select 1 from public.orders o where o.id=order_id and o.company_id=company_id and (o.assigned_to=(select auth.uid()) or o.created_by=(select auth.uid())))))
);
create policy company_order_delivery_tracking_update on public.company_order_delivery_tracking for update to authenticated
using (private.has_company_role(company_id,array['manager','supervisor']::text[]) or
 (private.has_company_role(company_id,array['agent']::text[]) and exists(select 1 from public.orders o where o.id=order_id and o.company_id=company_id and (o.assigned_to=(select auth.uid()) or o.created_by=(select auth.uid())))))
with check (updated_by=(select auth.uid()) and
 (private.has_company_role(company_id,array['manager','supervisor']::text[]) or
 (private.has_company_role(company_id,array['agent']::text[]) and exists(select 1 from public.orders o where o.id=order_id and o.company_id=company_id and (o.assigned_to=(select auth.uid()) or o.created_by=(select auth.uid()))))));
create policy company_order_delivery_events_select on public.company_order_delivery_events for select to authenticated using (
 private.has_company_role(company_id,array['manager','supervisor']::text[]) or
 (private.has_company_role(company_id,array['agent']::text[]) and exists(select 1 from public.orders o where o.id=order_id and o.company_id=company_id and (o.assigned_to=(select auth.uid()) or o.created_by=(select auth.uid()))))
);
create policy company_order_delivery_events_insert on public.company_order_delivery_events for insert to authenticated with check (
 created_by=(select auth.uid()) and
 (private.has_company_role(company_id,array['manager','supervisor']::text[]) or
 (private.has_company_role(company_id,array['agent']::text[]) and exists(select 1 from public.orders o where o.id=order_id and o.company_id=company_id and (o.assigned_to=(select auth.uid()) or o.created_by=(select auth.uid())))))
);
create or replace function public.update_company_order_delivery_status(p_order_id uuid,p_delivery_status text)
returns boolean language plpgsql security definer set search_path to '' as $function$
declare v_company_id uuid; v_assigned_to uuid; v_fulfillment_type text;
begin
 if auth.uid() is null then raise exception 'يجب تسجيل الدخول'; end if;
 if p_delivery_status not in ('pending','assigned','picked_up','delivered','failed') then raise exception 'حالة التوصيل غير صحيحة'; end if;
 select company_id,assigned_to,fulfillment_type into v_company_id,v_assigned_to,v_fulfillment_type from public.orders where id=p_order_id;
 if v_company_id is null then return false; end if;
 if v_fulfillment_type <> 'delivery' then raise exception 'تتبع التوصيل متاح لطلبات التوصيل فقط'; end if;
 if not (private.has_company_role(v_company_id,array['manager','supervisor']::text[]) or (v_assigned_to=auth.uid() and private.has_company_role(v_company_id,array['agent']::text[]))) then
  raise exception 'غير مخول لتحديث حالة التوصيل';
 end if;
 update public.orders set delivery_status=p_delivery_status,updated_at=now() where id=p_order_id and company_id=v_company_id;
 insert into public.company_order_delivery_events(company_id,order_id,status,source,created_by) values(v_company_id,p_order_id,p_delivery_status,'staff',auth.uid());
 return true;
end;
$function$;

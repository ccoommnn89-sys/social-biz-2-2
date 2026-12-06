create schema if not exists extensions;
create extension if not exists btree_gist with schema extensions;
do $ begin
 if exists(select 1 from pg_extension e join pg_namespace n on n.oid=e.extnamespace where e.extname='btree_gist' and n.nspname='public') then
  alter extension btree_gist set schema extensions;
 end if;
end $;

create table if not exists public.company_hotel_bookings (
 id uuid primary key default gen_random_uuid(),
 company_id uuid not null references public.companies(id) on delete cascade,
 booking_number bigint generated always as identity,
 guest_name text not null check(char_length(btrim(guest_name)) between 2 and 140),
 guest_phone text,
 room_label text not null check(char_length(btrim(room_label)) between 1 and 40),
 check_in date not null,
 check_out date not null,
 guest_count integer not null default 1 check(guest_count between 1 and 30),
 nightly_rate numeric(12,2) not null default 0 check(nightly_rate>=0),
 currency_code text not null default 'IQD' check(currency_code in ('IQD','USD')),
 status text not null default 'confirmed' check(status in ('pending','confirmed','checked_in','checked_out','cancelled','no_show')),
 notes text not null default '',
 assigned_to uuid,
 created_by uuid not null references auth.users(id),
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 check(check_out>check_in),
 foreign key(company_id,assigned_to) references public.company_members(company_id,user_id) on delete set null (assigned_to),
 constraint company_hotel_bookings_no_room_overlap
 exclude using gist (company_id with =, room_label with =, daterange(check_in,check_out,'[)') with &&)
 where (status in ('confirmed','checked_in'))
);
create index if not exists company_hotel_bookings_company_dates_idx on public.company_hotel_bookings(company_id,check_in,check_out);
create index if not exists company_hotel_bookings_assignee_idx on public.company_hotel_bookings(company_id,assigned_to,check_in);
alter table public.company_hotel_bookings enable row level security;
drop policy if exists company_hotel_bookings_read on public.company_hotel_bookings;
create policy company_hotel_bookings_read on public.company_hotel_bookings for select to authenticated using (
 private.has_company_role(company_id,array['manager','supervisor']::text[])
 or (private.has_company_role(company_id,array['agent']::text[]) and (assigned_to=(select auth.uid()) or created_by=(select auth.uid())))
);
drop policy if exists company_hotel_bookings_insert on public.company_hotel_bookings;
create policy company_hotel_bookings_insert on public.company_hotel_bookings for insert to authenticated with check (
 private.has_company_role(company_id,array['manager','supervisor']::text[]) and created_by=(select auth.uid())
);
drop policy if exists company_hotel_bookings_update on public.company_hotel_bookings;
create policy company_hotel_bookings_update on public.company_hotel_bookings for update to authenticated
using(private.has_company_role(company_id,array['manager','supervisor']::text[]))
with check(private.has_company_role(company_id,array['manager','supervisor']::text[]));
drop policy if exists company_hotel_bookings_delete on public.company_hotel_bookings;
create policy company_hotel_bookings_delete on public.company_hotel_bookings for delete to authenticated
using(private.has_company_role(company_id,array['manager']::text[]));
grant select,insert,update,delete on public.company_hotel_bookings to authenticated;

create table if not exists public.company_gym_memberships (
 id uuid primary key default gen_random_uuid(),
 company_id uuid not null references public.companies(id) on delete cascade,
 membership_number bigint generated always as identity,
 member_name text not null check(char_length(btrim(member_name)) between 2 and 140),
 phone text,
 plan_name text not null check(char_length(btrim(plan_name)) between 2 and 100),
 starts_on date not null,
 ends_on date not null,
 fee numeric(12,2) not null default 0 check(fee>=0),
 paid_amount numeric(12,2) not null default 0 check(paid_amount>=0 and paid_amount<=fee),
 currency_code text not null default 'IQD' check(currency_code in ('IQD','USD')),
 status text not null default 'active' check(status in ('active','frozen','expired','cancelled')),
 assigned_to uuid,
 notes text not null default '',
 created_by uuid not null references auth.users(id),
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 check(ends_on>=starts_on),
 foreign key(company_id,assigned_to) references public.company_members(company_id,user_id) on delete set null (assigned_to)
);
create index if not exists company_gym_memberships_company_status_idx on public.company_gym_memberships(company_id,status,ends_on);
create index if not exists company_gym_memberships_assignee_idx on public.company_gym_memberships(company_id,assigned_to,ends_on);
alter table public.company_gym_memberships enable row level security;
drop policy if exists company_gym_memberships_read on public.company_gym_memberships;
create policy company_gym_memberships_read on public.company_gym_memberships for select to authenticated using (
 private.has_company_role(company_id,array['manager','supervisor']::text[])
 or (private.has_company_role(company_id,array['agent']::text[]) and (assigned_to=(select auth.uid()) or created_by=(select auth.uid())))
);
drop policy if exists company_gym_memberships_insert on public.company_gym_memberships;
create policy company_gym_memberships_insert on public.company_gym_memberships for insert to authenticated with check (
 private.has_company_role(company_id,array['manager','supervisor']::text[]) and created_by=(select auth.uid())
);
drop policy if exists company_gym_memberships_update on public.company_gym_memberships;
create policy company_gym_memberships_update on public.company_gym_memberships for update to authenticated
using(private.has_company_role(company_id,array['manager','supervisor']::text[]))
with check(private.has_company_role(company_id,array['manager','supervisor']::text[]));
drop policy if exists company_gym_memberships_delete on public.company_gym_memberships;
create policy company_gym_memberships_delete on public.company_gym_memberships for delete to authenticated
using(private.has_company_role(company_id,array['manager']::text[]));
grant select,insert,update,delete on public.company_gym_memberships to authenticated;

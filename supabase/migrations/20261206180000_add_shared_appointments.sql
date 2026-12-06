-- Shared appointments and reservations for service, beauty, healthcare, education, sports and hospitality businesses.
create unique index if not exists customers_id_company_id_uidx on public.customers(id,company_id);
create unique index if not exists company_branches_id_company_id_uidx on public.company_branches(id,company_id);

create table if not exists public.company_appointments (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  customer_id uuid,
  branch_id uuid,
  assigned_to uuid,
  customer_name text not null check(char_length(btrim(customer_name)) between 2 and 140),
  customer_phone text,
  title text not null check(char_length(btrim(title)) between 2 and 160),
  details text not null default '',
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  status text not null default 'scheduled' check(status in ('scheduled','confirmed','completed','cancelled','no_show')),
  created_by uuid not null references auth.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check(ends_at>starts_at),
  foreign key(customer_id,company_id) references public.customers(id,company_id) on delete set null (customer_id),
  foreign key(branch_id,company_id) references public.company_branches(id,company_id) on delete set null (branch_id),
  foreign key(company_id,assigned_to) references public.company_members(company_id,user_id) on delete set null (assigned_to)
);
create index if not exists company_appointments_company_start_idx on public.company_appointments(company_id,starts_at);
create index if not exists company_appointments_assignee_start_idx on public.company_appointments(company_id,assigned_to,starts_at);
alter table public.company_appointments enable row level security;
drop policy if exists company_appointments_read on public.company_appointments;
create policy company_appointments_read on public.company_appointments for select to authenticated using (
 private.has_company_role(company_id,array['manager','supervisor']::text[])
 or (private.has_company_role(company_id,array['agent']::text[]) and (assigned_to=(select auth.uid()) or created_by=(select auth.uid())))
);
drop policy if exists company_appointments_insert on public.company_appointments;
create policy company_appointments_insert on public.company_appointments for insert to authenticated with check (
 private.has_company_role(company_id,array['manager','supervisor']::text[]) and created_by=(select auth.uid())
);
drop policy if exists company_appointments_update on public.company_appointments;
create policy company_appointments_update on public.company_appointments for update to authenticated
using(private.has_company_role(company_id,array['manager','supervisor']::text[]))
with check(private.has_company_role(company_id,array['manager','supervisor']::text[]));
drop policy if exists company_appointments_delete on public.company_appointments;
create policy company_appointments_delete on public.company_appointments for delete to authenticated
using(private.has_company_role(company_id,array['manager']::text[]));
grant select,insert,update,delete on public.company_appointments to authenticated;

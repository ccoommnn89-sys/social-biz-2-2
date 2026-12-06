-- Shared work orders for repair shops, field services, construction and professional service businesses.
create table if not exists public.company_service_jobs (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  job_number bigint generated always as identity,
  customer_id uuid,
  branch_id uuid,
  assigned_to uuid,
  customer_name text not null check(char_length(btrim(customer_name)) between 2 and 140),
  customer_phone text,
  title text not null check(char_length(btrim(title)) between 2 and 160),
  details text not null default '',
  status text not null default 'received' check(status in ('received','diagnosing','waiting_parts','in_progress','ready','delivered','cancelled')),
  priority text not null default 'normal' check(priority in ('low','normal','high','urgent')),
  estimated_cost numeric(12,2) not null default 0 check(estimated_cost>=0),
  final_cost numeric(12,2) check(final_cost is null or final_cost>=0),
  currency_code text not null default 'IQD' check(currency_code in ('IQD','USD')),
  due_at timestamptz,
  completed_at timestamptz,
  created_by uuid not null references auth.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key(customer_id,company_id) references public.customers(id,company_id) on delete set null (customer_id),
  foreign key(branch_id,company_id) references public.company_branches(id,company_id) on delete set null (branch_id),
  foreign key(company_id,assigned_to) references public.company_members(company_id,user_id) on delete set null (assigned_to)
);
create index if not exists company_service_jobs_company_status_idx on public.company_service_jobs(company_id,status,created_at desc);
create index if not exists company_service_jobs_assignee_idx on public.company_service_jobs(company_id,assigned_to,status);
alter table public.company_service_jobs enable row level security;
drop policy if exists company_service_jobs_read on public.company_service_jobs;
create policy company_service_jobs_read on public.company_service_jobs for select to authenticated using (
 private.has_company_role(company_id,array['manager','supervisor']::text[])
 or (private.has_company_role(company_id,array['agent']::text[]) and (assigned_to=(select auth.uid()) or created_by=(select auth.uid())))
);
drop policy if exists company_service_jobs_insert on public.company_service_jobs;
create policy company_service_jobs_insert on public.company_service_jobs for insert to authenticated with check (
 private.has_company_role(company_id,array['manager','supervisor']::text[]) and created_by=(select auth.uid())
);
drop policy if exists company_service_jobs_update on public.company_service_jobs;
create policy company_service_jobs_update on public.company_service_jobs for update to authenticated
using(private.has_company_role(company_id,array['manager','supervisor']::text[]))
with check(private.has_company_role(company_id,array['manager','supervisor']::text[]));
drop policy if exists company_service_jobs_delete on public.company_service_jobs;
create policy company_service_jobs_delete on public.company_service_jobs for delete to authenticated using(private.has_company_role(company_id,array['manager']::text[]));
grant select,insert,update,delete on public.company_service_jobs to authenticated;

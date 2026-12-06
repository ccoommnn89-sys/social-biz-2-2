create table if not exists public.employee_shift_schedules (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null,
  user_id uuid not null,
  day_of_week smallint not null check (day_of_week between 0 and 6),
  is_working_day boolean not null default true,
  start_time time,
  end_time time,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint employee_shift_schedules_member_fk
    foreign key (company_id,user_id) references public.company_members(company_id,user_id) on delete cascade,
  constraint employee_shift_schedules_day_unique unique(company_id,user_id,day_of_week),
  constraint employee_shift_schedules_time_check check (
    (is_working_day = false and start_time is null and end_time is null)
    or (is_working_day = true and start_time is not null and end_time is not null and start_time <> end_time)
  )
);
alter table public.employee_shift_schedules enable row level security;
grant select, insert, update, delete on public.employee_shift_schedules to authenticated;
drop policy if exists employee_shift_schedules_read on public.employee_shift_schedules;
create policy employee_shift_schedules_read on public.employee_shift_schedules
for select to authenticated
using (user_id = (select auth.uid()) or private.has_company_role(company_id, array['manager'::text]));
drop policy if exists employee_shift_schedules_manager_write on public.employee_shift_schedules;
create policy employee_shift_schedules_manager_write on public.employee_shift_schedules
for all to authenticated
using (private.has_company_role(company_id, array['manager'::text]))
with check (private.has_company_role(company_id, array['manager'::text]));
create index if not exists employee_shift_schedules_company_user_idx
on public.employee_shift_schedules(company_id,user_id);
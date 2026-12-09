-- Dedicated payroll settlement ledger. Pending deductions remain visible until a salary is paid.
alter table public.employee_financial_records
  add column if not exists settled_in_payroll_id uuid references public.employee_financial_records(id) on delete set null,
  add column if not exists settled_at timestamptz,
  add column if not exists settled_by uuid references auth.users(id) on delete set null;

alter table public.employee_financial_records
  drop constraint if exists employee_financial_records_record_type_check;
alter table public.employee_financial_records
  add constraint employee_financial_records_record_type_check
  check (record_type = any (array['salary'::text, 'penalty'::text, 'deduction'::text, 'reward'::text]));

-- All salary payments must pass through the atomic payroll RPC; direct salary inserts are blocked.
drop policy if exists employee_financial_records_manager_insert on public.employee_financial_records;
create policy employee_financial_records_manager_insert
on public.employee_financial_records for insert to authenticated
with check (
  private.has_company_role(company_id, array['manager']::text[])
  and private.can_access_company_branch(company_id, branch_id)
  and created_by = (select auth.uid())
  and record_type in ('penalty','deduction','reward')
);

create index if not exists employee_financial_records_pending_deductions_idx
  on public.employee_financial_records(company_id, employee_user_id, created_at desc)
  where record_type in ('penalty','deduction')
    and settled_in_payroll_id is null and deleted_at is null;

drop index if exists public.employee_financial_records_one_salary_per_month_idx;
create unique index employee_financial_records_one_salary_per_month_idx
  on public.employee_financial_records(company_id, employee_user_id, (date_trunc('month', period_month::timestamp)::date))
  where record_type = 'salary' and period_month is not null and deleted_at is null;

create or replace function public.record_employee_payroll_payment(
  p_company_id uuid,
  p_employee_user_id uuid,
  p_period_month date,
  p_notes text default null
)
returns table (
  payroll_id uuid,
  employee_user_id uuid,
  employee_name text,
  amount numeric,
  currency_code text,
  period_month date,
  paid_at date,
  settled_deductions integer
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_branch_id uuid;
  v_salary numeric;
  v_currency text;
  v_name text;
  v_payroll_id uuid;
  v_paid_at date := (now() at time zone 'Asia/Baghdad')::date;
  v_period date := date_trunc('month', p_period_month::timestamp)::date;
  v_settled integer := 0;
begin
  if auth.uid() is null then
    raise exception 'يجب تسجيل الدخول أولاً';
  end if;
  if p_company_id is null or p_employee_user_id is null or p_period_month is null then
    raise exception 'بيانات صرف الراتب غير مكتملة';
  end if;
  if not private.has_company_role(p_company_id, array['manager']::text[]) then
    raise exception 'صرف الرواتب متاح لمدير الشركة فقط';
  end if;

  select cm.branch_id into v_branch_id
  from public.company_members cm
  where cm.company_id = p_company_id and cm.user_id = p_employee_user_id
    and cm.role in ('agent','supervisor')
  for update;

  if v_branch_id is null or not private.can_access_company_branch(p_company_id, v_branch_id) then
    raise exception 'لا تملك صلاحية الوصول إلى فرع هذا الموظف';
  end if;

  select h.monthly_salary, h.currency_code, p.display_name
    into v_salary, v_currency, v_name
  from public.employee_hr_profiles h
  join public.profiles p on p.id = h.user_id
  where h.company_id = p_company_id and h.user_id = p_employee_user_id;

  if v_salary is null or v_salary <= 0 then
    raise exception 'يجب تحديد راتب شهري صحيح في الملف الوظيفي أولاً';
  end if;

  if exists (
    select 1 from public.employee_financial_records r
    where r.company_id = p_company_id
      and r.employee_user_id = p_employee_user_id
      and r.record_type = 'salary'
      and date_trunc('month', r.period_month::timestamp)::date = v_period
      and r.deleted_at is null
  ) then
    raise exception 'تم تسجيل صرف راتب هذا الموظف لهذا الشهر مسبقاً';
  end if;

  insert into public.employee_financial_records(
    company_id, branch_id, employee_user_id, record_type, title,
    amount, currency_code, period_month, paid_at, notes, created_by
  ) values (
    p_company_id, v_branch_id, p_employee_user_id, 'salary',
    'راتب شهر ' || to_char(v_period, 'YYYY-MM'),
    v_salary, coalesce(v_currency, 'IQD'), v_period, v_paid_at,
    nullif(btrim(coalesce(p_notes,'')),''), auth.uid()
  ) returning id into v_payroll_id;

  update public.employee_financial_records r
  set settled_in_payroll_id = v_payroll_id,
      settled_at = now(),
      settled_by = auth.uid()
  where r.company_id = p_company_id
    and r.employee_user_id = p_employee_user_id
    and r.record_type in ('penalty','deduction')
    and r.settled_in_payroll_id is null
    and r.deleted_at is null;

  get diagnostics v_settled = row_count;

  return query select v_payroll_id, p_employee_user_id, v_name, v_salary,
    coalesce(v_currency,'IQD'), v_period, v_paid_at, v_settled;
end;
$$;

revoke all on function public.record_employee_payroll_payment(uuid,uuid,date,text) from public, anon;
grant execute on function public.record_employee_payroll_payment(uuid,uuid,date,text) to authenticated;

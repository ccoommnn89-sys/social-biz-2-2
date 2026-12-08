-- Employee self-service account: payroll statement, penalties, rewards, and loan requests.
create table if not exists public.employee_financial_records (
 id uuid primary key default gen_random_uuid(),
 company_id uuid not null,
 branch_id uuid not null,
 employee_user_id uuid not null,
 record_type text not null check(record_type in ('salary','penalty','reward')),
 title text not null,
 amount numeric(14,2) not null check(amount>=0),
 currency_code text not null default 'IQD' check(currency_code in ('IQD','USD')),
 period_month date,
 paid_at date,
 notes text,
 created_by uuid not null default auth.uid(),
 created_at timestamptz not null default now(),
 constraint employee_financial_records_member_fk foreign key(company_id,employee_user_id) references public.company_members(company_id,user_id) on delete cascade,
 constraint employee_financial_records_branch_fk foreign key(company_id,branch_id) references public.company_branches(company_id,id) on delete restrict
);
create index if not exists employee_financial_records_employee_idx on public.employee_financial_records(company_id,employee_user_id,created_at desc);
create index if not exists employee_financial_records_branch_idx on public.employee_financial_records(company_id,branch_id,record_type,created_at desc);
alter table public.employee_financial_records enable row level security;
drop policy if exists employee_financial_records_employee_read on public.employee_financial_records;
create policy employee_financial_records_employee_read on public.employee_financial_records for select to authenticated
using(employee_user_id=(select auth.uid()) or (private.has_company_role(company_id,array['manager']::text[]) and private.can_access_company_branch(company_id,branch_id)));
drop policy if exists employee_financial_records_manager_insert on public.employee_financial_records;
create policy employee_financial_records_manager_insert on public.employee_financial_records for insert to authenticated
with check(private.has_company_role(company_id,array['manager']::text[]) and private.can_access_company_branch(company_id,branch_id) and created_by=(select auth.uid()));
drop policy if exists employee_financial_records_manager_update on public.employee_financial_records;
create policy employee_financial_records_manager_update on public.employee_financial_records for update to authenticated
using(private.has_company_role(company_id,array['manager']::text[]) and private.can_access_company_branch(company_id,branch_id))
with check(private.has_company_role(company_id,array['manager']::text[]) and private.can_access_company_branch(company_id,branch_id));
drop policy if exists employee_financial_records_manager_delete on public.employee_financial_records;
create policy employee_financial_records_manager_delete on public.employee_financial_records for delete to authenticated
using(private.has_company_role(company_id,array['manager']::text[]) and private.can_access_company_branch(company_id,branch_id));

create table if not exists public.employee_loan_requests (
 id uuid primary key default gen_random_uuid(),
 company_id uuid not null,
 branch_id uuid not null,
 employee_user_id uuid not null,
 amount numeric(14,2) not null check(amount>0),
 currency_code text not null default 'IQD' check(currency_code in ('IQD','USD')),
 reason text not null,
 requested_installments integer not null default 1 check(requested_installments between 1 and 36),
 status text not null default 'pending' check(status in ('pending','approved','rejected','paid_back')),
 manager_note text,
 reviewed_by uuid,
 reviewed_at timestamptz,
 created_at timestamptz not null default now(),
 constraint employee_loan_requests_member_fk foreign key(company_id,employee_user_id) references public.company_members(company_id,user_id) on delete cascade,
 constraint employee_loan_requests_branch_fk foreign key(company_id,branch_id) references public.company_branches(company_id,id) on delete restrict
);
create index if not exists employee_loan_requests_employee_idx on public.employee_loan_requests(company_id,employee_user_id,created_at desc);
create index if not exists employee_loan_requests_branch_idx on public.employee_loan_requests(company_id,branch_id,status,created_at desc);
alter table public.employee_loan_requests enable row level security;
drop policy if exists employee_loan_requests_employee_read on public.employee_loan_requests;
create policy employee_loan_requests_employee_read on public.employee_loan_requests for select to authenticated
using(employee_user_id=(select auth.uid()) or (private.has_company_role(company_id,array['manager']::text[]) and private.can_access_company_branch(company_id,branch_id)));
drop policy if exists employee_loan_requests_employee_insert on public.employee_loan_requests;
create policy employee_loan_requests_employee_insert on public.employee_loan_requests for insert to authenticated
with check(employee_user_id=(select auth.uid()) and status='pending' and reviewed_by is null and private.has_company_role(company_id,array['agent','supervisor']::text[]) and branch_id=private.current_company_branch_id(company_id));
drop policy if exists employee_loan_requests_manager_update on public.employee_loan_requests;
create policy employee_loan_requests_manager_update on public.employee_loan_requests for update to authenticated
using(private.has_company_role(company_id,array['manager']::text[]) and private.can_access_company_branch(company_id,branch_id))
with check(private.has_company_role(company_id,array['manager']::text[]) and private.can_access_company_branch(company_id,branch_id) and reviewed_by=(select auth.uid()));

create or replace function private.enforce_employee_financial_branch()
returns trigger language plpgsql security definer set search_path to ''
as $function$
declare v_branch uuid; v_role text;
begin
 select cm.branch_id,cm.role into v_branch,v_role from public.company_members cm
 where cm.company_id=new.company_id and cm.user_id=new.employee_user_id;
 if v_branch is null or v_branch is distinct from new.branch_id then raise exception 'سجل الموظف يجب أن يتبع فرعه المسجل'; end if;
 if tg_table_name='employee_loan_requests' and (v_role not in ('agent','supervisor')) then raise exception 'طلبات السلف متاحة للموظفين والمشرفين فقط'; end if;
 return new;
end;
$function$;
drop trigger if exists employee_financial_branch_guard on public.employee_financial_records;
create trigger employee_financial_branch_guard before insert or update on public.employee_financial_records for each row execute function private.enforce_employee_financial_branch();
drop trigger if exists employee_loan_branch_guard on public.employee_loan_requests;
create trigger employee_loan_branch_guard before insert or update on public.employee_loan_requests for each row execute function private.enforce_employee_financial_branch();

create or replace function public.get_my_employee_account(p_company_id uuid)
returns table(display_name text,username text,branch_name text,monthly_salary numeric,currency_code text,role text)
language sql stable security definer set search_path to ''
as $function$
 select p.display_name,p.username,b.name,coalesce(h.monthly_salary,0),coalesce(h.currency_code,'IQD'),m.role
 from public.company_members m
 join public.profiles p on p.id=m.user_id
 join public.company_branches b on b.id=m.branch_id and b.company_id=m.company_id
 left join public.employee_hr_profiles h on h.company_id=m.company_id and h.user_id=m.user_id
 where m.user_id=(select auth.uid()) and m.company_id=p_company_id and m.role in ('agent','supervisor')
 limit 1
$function$;
revoke all on function public.get_my_employee_account(uuid) from public,anon;
grant execute on function public.get_my_employee_account(uuid) to authenticated;
grant select,insert,update,delete on public.employee_financial_records to authenticated;
grant select,insert,update on public.employee_loan_requests to authenticated;

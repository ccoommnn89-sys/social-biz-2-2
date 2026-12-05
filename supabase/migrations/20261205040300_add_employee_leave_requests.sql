create table public.leave_requests (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  start_date date not null,
  end_date date not null,
  leave_type text not null check (leave_type in ('annual','sick','personal','unpaid','other')),
  reason text not null check (char_length(trim(reason)) between 3 and 1000),
  status text not null default 'pending' check (status in ('pending','approved','rejected')),
  reviewed_by uuid references auth.users(id),
  reviewed_at timestamptz,
  created_at timestamptz not null default now(),
  constraint leave_requests_date_order check (end_date >= start_date)
);

create index leave_requests_company_created_idx on public.leave_requests(company_id, created_at desc);
create index leave_requests_user_created_idx on public.leave_requests(user_id, created_at desc);

alter table public.leave_requests enable row level security;
revoke all on public.leave_requests from anon, authenticated;
grant select, insert, update on public.leave_requests to authenticated;

create policy "leave_requests_select_company_scope"
on public.leave_requests for select to authenticated
using (
  user_id = (select auth.uid())
  or private.has_company_role(company_id, array['manager','supervisor']::text[])
);

create policy "leave_requests_insert_own"
on public.leave_requests for insert to authenticated
with check (
  user_id = (select auth.uid())
  and exists (
    select 1 from public.company_members cm
    where cm.company_id = leave_requests.company_id
      and cm.user_id = (select auth.uid())
  )
  and status = 'pending'
  and reviewed_by is null
  and reviewed_at is null
);

create policy "leave_requests_review"
on public.leave_requests for update to authenticated
using (private.has_company_role(company_id, array['manager','supervisor']::text[]))
with check (private.has_company_role(company_id, array['manager','supervisor']::text[]));

create or replace function private.guard_leave_request_review()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.company_id is distinct from old.company_id
    or new.user_id is distinct from old.user_id
    or new.start_date is distinct from old.start_date
    or new.end_date is distinct from old.end_date
    or new.leave_type is distinct from old.leave_type
    or new.reason is distinct from old.reason
    or new.created_at is distinct from old.created_at then
    raise exception 'لا يمكن تعديل تفاصيل طلب الإجازة بعد إرساله';
  end if;
  if old.status <> 'pending' or new.status not in ('approved','rejected')
    or new.reviewed_by is distinct from auth.uid()
    or new.reviewed_at is null then
    raise exception 'يمكن مراجعة الطلب المعلق فقط';
  end if;
  return new;
end;
$$;

create trigger leave_requests_guard_review
before update on public.leave_requests
for each row execute function private.guard_leave_request_review();

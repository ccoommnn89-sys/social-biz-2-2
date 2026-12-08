alter table public.profiles add column if not exists avatar_path text;
update public.profiles p
set avatar_path = h.photo_path
from public.employee_hr_profiles h
where h.user_id = p.id and h.photo_path is not null and p.avatar_path is null;

alter table public.employee_financial_records
  add column if not exists deleted_at timestamptz,
  add column if not exists deleted_by uuid references auth.users(id) on delete set null;

create index if not exists employee_financial_records_deleted_idx
  on public.employee_financial_records(company_id, employee_user_id, deleted_at)
  where deleted_at is not null;

drop policy if exists employee_financial_records_employee_read on public.employee_financial_records;
create policy employee_financial_records_employee_read
on public.employee_financial_records for select to authenticated
using (
  (employee_user_id = (select auth.uid()) and deleted_at is null)
  or (private.has_company_role(company_id, array['manager']::text[])
      and private.can_access_company_branch(company_id, branch_id))
);

drop policy if exists employee_financial_records_employee_deleted_read on public.employee_financial_records;
create policy employee_financial_records_employee_deleted_read
on public.employee_financial_records for select to authenticated
using (employee_user_id = (select auth.uid()) and deleted_at is not null);

-- Replace permanent deletion with manager-controlled archive/restore.
drop policy if exists employee_financial_records_manager_delete on public.employee_financial_records;

-- Employees may upload and read only their own image inside their company's folder.
drop policy if exists employee_photos_member_select on storage.objects;
create policy employee_photos_member_select on storage.objects
for select to authenticated
using (
  bucket_id = 'employee-photos'
  and (storage.foldername(name))[2] = (select auth.uid())::text
  and exists (
    select 1 from public.company_members cm
    where cm.company_id = ((storage.foldername(name))[1])::uuid
      and cm.user_id = (select auth.uid())
  )
);

drop policy if exists employee_photos_member_insert on storage.objects;
create policy employee_photos_member_insert on storage.objects
for insert to authenticated
with check (
  bucket_id = 'employee-photos'
  and (storage.foldername(name))[2] = (select auth.uid())::text
  and exists (
    select 1 from public.company_members cm
    where cm.company_id = ((storage.foldername(name))[1])::uuid
      and cm.user_id = (select auth.uid())
  )
);

drop policy if exists employee_photos_member_update on storage.objects;
create policy employee_photos_member_update on storage.objects
for update to authenticated
using (
  bucket_id = 'employee-photos'
  and (storage.foldername(name))[2] = (select auth.uid())::text
  and exists (
    select 1 from public.company_members cm
    where cm.company_id = ((storage.foldername(name))[1])::uuid
      and cm.user_id = (select auth.uid())
  )
)
with check (
  bucket_id = 'employee-photos'
  and (storage.foldername(name))[2] = (select auth.uid())::text
  and exists (
    select 1 from public.company_members cm
    where cm.company_id = ((storage.foldername(name))[1])::uuid
      and cm.user_id = (select auth.uid())
  )
);

drop policy if exists employee_photos_member_delete on storage.objects;
create policy employee_photos_member_delete on storage.objects
for delete to authenticated
using (
  bucket_id = 'employee-photos'
  and (storage.foldername(name))[2] = (select auth.uid())::text
  and exists (
    select 1 from public.company_members cm
    where cm.company_id = ((storage.foldername(name))[1])::uuid
      and cm.user_id = (select auth.uid())
  )
);

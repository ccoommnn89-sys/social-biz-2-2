-- Assign every company member to exactly one branch and price additional branches.
alter table public.company_branches
  add column if not exists monthly_fee_iqd integer not null default 5000;

update public.company_branches set monthly_fee_iqd = 0 where is_default = true;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'company_branches_company_id_id_key'
      and conrelid = 'public.company_branches'::regclass
  ) then
    alter table public.company_branches
      add constraint company_branches_company_id_id_key unique (company_id, id);
  end if;
  if not exists (
    select 1 from pg_constraint
    where conname = 'company_branches_monthly_fee_nonnegative'
      and conrelid = 'public.company_branches'::regclass
  ) then
    alter table public.company_branches
      add constraint company_branches_monthly_fee_nonnegative check (monthly_fee_iqd >= 0);
  end if;
end $$;

alter table public.company_members
  add column if not exists branch_id uuid;

update public.company_members m
set branch_id = b.id
from public.company_branches b
where b.company_id = m.company_id
  and b.is_default = true
  and m.branch_id is null;

alter table public.company_members
  alter column branch_id set not null;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'company_members_company_branch_fkey'
      and conrelid = 'public.company_members'::regclass
  ) then
    alter table public.company_members
      add constraint company_members_company_branch_fkey
      foreign key (company_id, branch_id)
      references public.company_branches(company_id, id)
      on delete restrict;
  end if;
end $$;

create index if not exists company_members_company_branch_idx
  on public.company_members(company_id, branch_id);

create or replace function private.assign_default_company_branch()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.branch_id is null then
    select b.id into new.branch_id
    from public.company_branches b
    where b.company_id = new.company_id and b.is_default = true
    limit 1;
  end if;
  if new.branch_id is null then
    raise exception 'لم يتم إعداد الفرع الرئيسي لهذه الشركة';
  end if;
  return new;
end;
$$;

drop trigger if exists company_members_assign_default_branch on public.company_members;
create trigger company_members_assign_default_branch
before insert on public.company_members
for each row execute function private.assign_default_company_branch();

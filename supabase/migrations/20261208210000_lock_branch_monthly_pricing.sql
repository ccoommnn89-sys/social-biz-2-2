-- Keep one free main branch and a fixed 5,000 IQD monthly fee per additional active branch.
create unique index if not exists company_branches_one_default_per_company
  on public.company_branches(company_id) where is_default = true;

create or replace function private.enforce_company_branch_pricing()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.is_default then
    if exists (
      select 1 from public.company_branches b
      where b.company_id = new.company_id
        and b.is_default = true
        and b.id is distinct from new.id
    ) then
      raise exception 'يوجد فرع رئيسي واحد فقط لكل شركة';
    end if;
    new.monthly_fee_iqd := 0;
  else
    new.monthly_fee_iqd := 5000;
  end if;
  return new;
end;
$$;
revoke all on function private.enforce_company_branch_pricing() from public, anon, authenticated;

drop trigger if exists enforce_company_branch_pricing on public.company_branches;
create trigger enforce_company_branch_pricing
before insert or update of is_default, monthly_fee_iqd on public.company_branches
for each row execute function private.enforce_company_branch_pricing();

create or replace function private.sync_company_subscription_branch_total()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_company_id uuid;
begin
  if tg_op = 'DELETE' then
    v_company_id := old.company_id;
  else
    v_company_id := new.company_id;
  end if;

  update public.company_subscriptions s
  set amount_iqd = p.amount_iqd + coalesce((
    select sum(b.monthly_fee_iqd)
    from public.company_branches b
    where b.company_id = v_company_id and not b.is_default and b.is_active
  ), 0),
  updated_at = pg_catalog.now()
  from public.subscription_plans p
  where s.company_id = v_company_id and p.code = s.plan_code;

  if tg_op = 'DELETE' then return old; end if;
  return new;
end;
$$;
revoke all on function private.sync_company_subscription_branch_total() from public, anon, authenticated;

update public.company_subscriptions s
set amount_iqd = p.amount_iqd + coalesce((
  select sum(b.monthly_fee_iqd)
  from public.company_branches b
  where b.company_id = s.company_id and not b.is_default and b.is_active
), 0),
updated_at = pg_catalog.now()
from public.subscription_plans p
where p.code = s.plan_code;

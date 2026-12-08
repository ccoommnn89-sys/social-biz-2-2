-- Branch-level data isolation for operational, inventory, sales, finance and HR records.
create or replace function private.current_company_branch_id(target_company uuid)
returns uuid
language sql stable security definer
set search_path = ''
as $$
  select cm.branch_id
  from public.company_members cm
  where cm.company_id = target_company
    and cm.user_id = (select auth.uid())
  limit 1;
$$;
revoke all on function private.current_company_branch_id(uuid) from public, anon;
grant execute on function private.current_company_branch_id(uuid) to authenticated;

create or replace function private.can_access_company_branch(target_company uuid, target_branch uuid)
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select private.has_company_role(target_company, array['manager']::text[])
    or (
      target_branch is not null
      and target_branch = private.current_company_branch_id(target_company)
      and private.has_company_role(target_company, array['supervisor','agent']::text[])
    );
$$;
revoke all on function private.can_access_company_branch(uuid,uuid) from public, anon;
grant execute on function private.can_access_company_branch(uuid,uuid) to authenticated;

create or replace function private.assign_current_company_branch()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.branch_id is null then
    new.branch_id := private.current_company_branch_id(new.company_id);
  end if;
  if new.branch_id is null then
    select b.id into new.branch_id
    from public.company_branches b
    where b.company_id = new.company_id and b.is_default = true
    limit 1;
  end if;
  if new.branch_id is null then
    raise exception 'لم يتم إعداد فرع لهذا السجل';
  end if;
  if not exists (
    select 1 from public.company_branches b
    where b.company_id = new.company_id and b.id = new.branch_id
  ) then
    raise exception 'الفرع المحدد لا يتبع هذه الشركة';
  end if;
  return new;
end;
$$;
revoke all on function private.assign_current_company_branch() from public, anon, authenticated;

do $$
declare
  t text;
  p record;
  v_using text;
  v_check text;
  v_fk_name text;
  v_index_name text;
begin
  foreach t in array array['attendance_records','attendance_sites','attendance_surprise_checks','company_appointments','company_course_enrollments','company_courses','company_debt_payments','company_debts','company_financial_transactions','company_gym_memberships','company_hotel_bookings','company_order_delivery_events','company_order_delivery_tracking','company_order_export_outbox','company_order_item_returns','company_order_payment_refunds','company_order_payments','company_properties','company_purchase_items','company_purchase_receipts','company_service_jobs','company_tasks','customer_loyalty_accounts','customer_loyalty_transactions','customers','employee_commission_rules','employee_commissions','employee_compensation','employee_hr_profiles','employee_shift_schedules','inventory_movements','leave_requests','order_items','orders','product_variants','products','recurring_company_expenses','restaurant_menu_categories','restaurant_menu_items','restaurant_order_quotes','sales_leads','shifts','support_tickets'] loop
    execute format('alter table public.%I add column if not exists branch_id uuid', t);
    execute format(
      'update public.%I x set branch_id = b.id from public.company_branches b where b.company_id = x.company_id and b.is_default = true and x.branch_id is null',
      t
    );
    execute format('alter table public.%I alter column branch_id set not null', t);

    v_fk_name := left(t, 43) || '_branch_fk';
    if not exists (
      select 1 from pg_constraint
      where conrelid = format('public.%I', t)::regclass and conname = v_fk_name
    ) then
      execute format(
        'alter table public.%I add constraint %I foreign key (company_id, branch_id) references public.company_branches(company_id, id) on delete restrict',
        t, v_fk_name
      );
    end if;

    v_index_name := left(t, 43) || '_branch_idx';
    execute format('create index if not exists %I on public.%I(company_id, branch_id)', v_index_name, t);

    execute format('drop trigger if exists assign_company_branch_scope on public.%I', t);
    execute format(
      'create trigger assign_company_branch_scope before insert on public.%I for each row execute function private.assign_current_company_branch()',
      t
    );
  end loop;

  -- Add a branch predicate to every existing policy on each operational table.
  for p in
    select schemaname, tablename, policyname, cmd, qual, with_check
    from pg_policies
    where schemaname = 'public' and tablename = any(array['attendance_records','attendance_sites','attendance_surprise_checks','company_appointments','company_course_enrollments','company_courses','company_debt_payments','company_debts','company_financial_transactions','company_gym_memberships','company_hotel_bookings','company_order_delivery_events','company_order_delivery_tracking','company_order_export_outbox','company_order_item_returns','company_order_payment_refunds','company_order_payments','company_properties','company_purchase_items','company_purchase_receipts','company_service_jobs','company_tasks','customer_loyalty_accounts','customer_loyalty_transactions','customers','employee_commission_rules','employee_commissions','employee_compensation','employee_hr_profiles','employee_shift_schedules','inventory_movements','leave_requests','order_items','orders','product_variants','products','recurring_company_expenses','restaurant_menu_categories','restaurant_menu_items','restaurant_order_quotes','sales_leads','shifts','support_tickets'])
  loop
    v_using := null;
    v_check := null;
    if p.qual is not null and p.cmd in ('SELECT','UPDATE','DELETE','ALL') then
      v_using := '(' || p.qual || ') and private.can_access_company_branch(company_id, branch_id)';
    end if;
    if p.with_check is not null and p.cmd in ('INSERT','UPDATE','ALL') then
      v_check := '(' || p.with_check || ') and private.can_access_company_branch(company_id, branch_id)';
    end if;
    if v_using is not null and v_check is not null then
      execute format('alter policy %I on %I.%I using (%s) with check (%s)',
        p.policyname, p.schemaname, p.tablename, v_using, v_check);
    elsif v_using is not null then
      execute format('alter policy %I on %I.%I using (%s)',
        p.policyname, p.schemaname, p.tablename, v_using);
    elsif v_check is not null then
      execute format('alter policy %I on %I.%I with check (%s)',
        p.policyname, p.schemaname, p.tablename, v_check);
    end if;
  end loop;
end $$;

-- Managers see the whole employee directory; supervisors see only their own branch.
drop policy if exists members_select on public.company_members;
create policy members_select on public.company_members
for select to authenticated
using (
  user_id = (select auth.uid())
  or private.has_company_role(company_id, array['manager']::text[])
  or (
    branch_id = private.current_company_branch_id(company_id)
    and private.has_company_role(company_id, array['supervisor']::text[])
  )
);

drop policy if exists profiles_select_scope on public.profiles;
create policy profiles_select_scope on public.profiles
for select to authenticated
using (
  id = (select auth.uid())
  or exists (
    select 1
    from public.company_members mine
    join public.company_members teammate
      on teammate.company_id = mine.company_id
    where mine.user_id = (select auth.uid())
      and teammate.user_id = profiles.id
      and private.has_company_role(mine.company_id, array['manager','supervisor']::text[])
      and (
        mine.role = 'manager'
        or (mine.role = 'supervisor' and teammate.branch_id = mine.branch_id)
      )
  )
);

-- Monthly branch fees are added to the base subscription amount and charged at renewal.
create or replace function private.sync_company_subscription_branch_total()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_company_id uuid;
begin
  v_company_id := coalesce(new.company_id, old.company_id);
  update public.company_subscriptions s
  set amount_iqd = p.amount_iqd + coalesce((
    select sum(b.monthly_fee_iqd)
    from public.company_branches b
    where b.company_id = v_company_id and not b.is_default and b.is_active
  ), 0),
  updated_at = pg_catalog.now()
  from public.subscription_plans p
  where s.company_id = v_company_id and p.code = s.plan_code;
  return coalesce(new, old);
end;
$$;
revoke all on function private.sync_company_subscription_branch_total() from public, anon, authenticated;
drop trigger if exists sync_branch_fee_after_insert on public.company_branches;
create trigger sync_branch_fee_after_insert after insert on public.company_branches
for each row execute function private.sync_company_subscription_branch_total();
drop trigger if exists sync_branch_fee_after_update on public.company_branches;
create trigger sync_branch_fee_after_update after update of is_active, monthly_fee_iqd on public.company_branches
for each row execute function private.sync_company_subscription_branch_total();
drop trigger if exists sync_branch_fee_after_delete on public.company_branches;
create trigger sync_branch_fee_after_delete after delete on public.company_branches
for each row execute function private.sync_company_subscription_branch_total();

drop policy if exists company_subscriptions_platform_admin_update on public.company_subscriptions;
create policy company_subscriptions_platform_admin_update
on public.company_subscriptions for update to authenticated
using (exists (select 1 from public.platform_admins pa where pa.user_id = (select auth.uid())))
with check (
  exists (select 1 from public.platform_admins pa where pa.user_id = (select auth.uid()))
  and exists (
    select 1 from public.subscription_plans p
    where p.code = company_subscriptions.plan_code
      and company_subscriptions.amount_iqd = p.amount_iqd + coalesce((
        select sum(b.monthly_fee_iqd) from public.company_branches b
        where b.company_id = company_subscriptions.company_id and not b.is_default and b.is_active
      ), 0)
  )
);

drop policy if exists subscription_requests_insert_manager on public.subscription_payment_requests;
create policy subscription_requests_insert_manager
on public.subscription_payment_requests for insert to authenticated
with check (
  requested_by = (select auth.uid())
  and months = 1
  and payment_method = 'manual'
  and status = 'pending'
  and private.has_company_role(company_id, array['manager']::text[])
  and exists (
    select 1 from public.subscription_plans p
    where p.code = subscription_payment_requests.plan_code and p.is_active
      and subscription_payment_requests.amount_iqd = p.amount_iqd + coalesce((
        select sum(b.monthly_fee_iqd) from public.company_branches b
        where b.company_id = subscription_payment_requests.company_id
          and not b.is_default and b.is_active
      ), 0)
  )
);

create or replace function public.platform_admin_activate_subscription(
  p_company_id uuid,
  p_plan_code text,
  p_months integer default 1,
  p_payment_id uuid default null
)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_base_amount integer;
  v_branch_fees integer;
  v_total_amount integer;
begin
  if v_user_id is null or not exists (
    select 1 from public.platform_admins pa where pa.user_id = v_user_id
  ) then
    raise exception 'غير مصرح';
  end if;
  if p_months is null or p_months < 1 or p_months > 12 then
    raise exception 'مدة الاشتراك غير صحيحة';
  end if;

  select p.amount_iqd into v_base_amount
  from public.subscription_plans p
  where p.code = p_plan_code and p.is_active;
  if v_base_amount is null then raise exception 'الباقة غير متاحة'; end if;

  select coalesce(sum(b.monthly_fee_iqd), 0)::integer into v_branch_fees
  from public.company_branches b
  where b.company_id = p_company_id and not b.is_default and b.is_active;
  v_total_amount := v_base_amount + v_branch_fees;

  if p_payment_id is not null then
    update public.subscription_payment_requests
    set status = 'approved', reviewed_by = v_user_id,
        reviewed_at = pg_catalog.now(), admin_note = null
    where id = p_payment_id and company_id = p_company_id
      and plan_code = p_plan_code and amount_iqd = v_total_amount and status = 'pending';
    if not found then
      raise exception 'طلب الدفع لا يطابق الباقة ورسوم الفروع أو تمت مراجعته مسبقاً';
    end if;
  end if;

  update public.company_subscriptions
  set status = 'active',
      plan_code = p_plan_code,
      amount_iqd = v_total_amount,
      starts_at = case when status = 'active' and ends_at > pg_catalog.now() then starts_at else pg_catalog.now() end,
      ends_at = case when status = 'active' and ends_at > pg_catalog.now() then ends_at else pg_catalog.now() end
        + pg_catalog.make_interval(months => p_months),
      trial_ends_at = null,
      updated_at = pg_catalog.now()
  where company_id = p_company_id;
  if not found then raise exception 'اشتراك الشركة غير موجود'; end if;
end;
$$;
revoke all on function public.platform_admin_activate_subscription(uuid,text,integer,uuid) from public, anon;
grant execute on function public.platform_admin_activate_subscription(uuid,text,integer,uuid) to authenticated;

-- Keep the current subscription amount synchronized for existing companies too.
update public.company_subscriptions s
set amount_iqd = p.amount_iqd + coalesce((
  select sum(b.monthly_fee_iqd) from public.company_branches b
  where b.company_id = s.company_id and not b.is_default and b.is_active
), 0),
updated_at = pg_catalog.now()
from public.subscription_plans p
where p.code = s.plan_code;

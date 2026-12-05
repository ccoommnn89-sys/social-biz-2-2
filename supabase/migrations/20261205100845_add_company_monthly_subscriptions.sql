create table if not exists public.platform_admins (
  user_id uuid primary key references auth.users(id) on delete cascade,
  created_at timestamptz not null default pg_catalog.now()
);
alter table public.platform_admins enable row level security;
revoke all on public.platform_admins from anon, authenticated;
grant select on public.platform_admins to authenticated;
create policy platform_admins_read_self on public.platform_admins
  for select to authenticated using (user_id = (select auth.uid()));
insert into public.platform_admins (user_id)
values ('d22ca2ce-f56f-4325-9e66-b554cf0a07e8'::uuid)
on conflict (user_id) do nothing;

create table if not exists public.company_subscriptions (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null unique references public.companies(id) on delete cascade,
  plan_code text not null default 'launch' check (plan_code in ('launch')),
  status text not null default 'trial' check (status in ('trial','active','suspended','cancelled')),
  amount_iqd integer not null default 10000 check (amount_iqd >= 0),
  starts_at timestamptz not null default pg_catalog.now(),
  ends_at timestamptz,
  trial_ends_at timestamptz,
  created_at timestamptz not null default pg_catalog.now(),
  updated_at timestamptz not null default pg_catalog.now()
);
alter table public.company_subscriptions enable row level security;
revoke all on public.company_subscriptions from anon, authenticated;
grant select on public.company_subscriptions to authenticated;
create policy company_subscriptions_read_company_or_platform_admin
  on public.company_subscriptions for select to authenticated
  using (
    private.has_company_role(company_id)
    or exists (select 1 from public.platform_admins pa where pa.user_id = (select auth.uid()))
  );

create table if not exists public.subscription_payment_requests (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  requested_by uuid not null references auth.users(id) on delete restrict,
  plan_code text not null default 'launch' check (plan_code in ('launch')),
  months integer not null default 1 check (months = 1),
  amount_iqd integer not null default 10000 check (amount_iqd = 10000),
  payment_method text not null default 'manual' check (payment_method = 'manual'),
  payment_reference text,
  status text not null default 'pending' check (status in ('pending','approved','rejected')),
  admin_note text,
  reviewed_by uuid references auth.users(id),
  reviewed_at timestamptz,
  created_at timestamptz not null default pg_catalog.now()
);
alter table public.subscription_payment_requests enable row level security;
revoke all on public.subscription_payment_requests from anon, authenticated;
grant select, insert on public.subscription_payment_requests to authenticated;
create policy subscription_requests_read_company_or_platform_admin
  on public.subscription_payment_requests for select to authenticated
  using (
    private.has_company_role(company_id)
    or exists (select 1 from public.platform_admins pa where pa.user_id = (select auth.uid()))
  );
create policy subscription_requests_insert_manager
  on public.subscription_payment_requests for insert to authenticated
  with check (
    requested_by = (select auth.uid())
    and plan_code = 'launch'
    and months = 1
    and amount_iqd = 10000
    and payment_method = 'manual'
    and status = 'pending'
    and private.has_company_role(company_id, ARRAY['manager']::text[])
  );

create policy companies_platform_admin_select on public.companies
  for select to authenticated
  using (exists (select 1 from public.platform_admins pa where pa.user_id = (select auth.uid())));

create function private.create_company_subscription_trial()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.company_subscriptions (company_id, plan_code, status, amount_iqd, starts_at, trial_ends_at)
  values (new.id, 'launch', 'trial', 10000, pg_catalog.now(), pg_catalog.now() + interval '7 days')
  on conflict (company_id) do nothing;
  return new;
end;
$$;
revoke all on function private.create_company_subscription_trial() from public, anon, authenticated;
create trigger create_company_subscription_trial
  after insert on public.companies
  for each row execute function private.create_company_subscription_trial();

insert into public.company_subscriptions (company_id, plan_code, status, amount_iqd, starts_at, trial_ends_at)
select c.id, 'launch', 'trial', 10000, pg_catalog.now(), pg_catalog.now() + interval '30 days'
from public.companies c
on conflict (company_id) do nothing;

create function public.platform_admin_activate_subscription(
  p_company_id uuid, p_months integer default 1, p_payment_id uuid default null
)
returns void language plpgsql security definer set search_path = ''
as $$
declare v_user_id uuid := auth.uid();
begin
  if v_user_id is null or not exists (select 1 from public.platform_admins pa where pa.user_id = v_user_id) then
    raise exception 'غير مصرح';
  end if;
  if p_months is null or p_months < 1 or p_months > 12 then
    raise exception 'مدة الاشتراك غير صحيحة';
  end if;
  if p_payment_id is not null then
    update public.subscription_payment_requests
      set status = 'approved', reviewed_by = v_user_id, reviewed_at = pg_catalog.now(), admin_note = null
      where id = p_payment_id and company_id = p_company_id and status = 'pending';
    if not found then raise exception 'طلب الدفع غير موجود أو تمت مراجعته مسبقاً'; end if;
  end if;
  insert into public.company_subscriptions (company_id, plan_code, status, amount_iqd, starts_at, ends_at, trial_ends_at, updated_at)
  values (p_company_id, 'launch', 'active', 10000, pg_catalog.now(),
    pg_catalog.now() + pg_catalog.make_interval(months => p_months), null, pg_catalog.now())
  on conflict (company_id) do update set
    plan_code = 'launch', status = 'active', amount_iqd = 10000,
    starts_at = case when public.company_subscriptions.status = 'active' and public.company_subscriptions.ends_at > pg_catalog.now()
      then public.company_subscriptions.starts_at else pg_catalog.now() end,
    ends_at = case when public.company_subscriptions.status = 'active' and public.company_subscriptions.ends_at > pg_catalog.now()
      then public.company_subscriptions.ends_at else pg_catalog.now() end + pg_catalog.make_interval(months => p_months),
    trial_ends_at = null, updated_at = pg_catalog.now();
end;
$$;
revoke all on function public.platform_admin_activate_subscription(uuid, integer, uuid) from public, anon;
grant execute on function public.platform_admin_activate_subscription(uuid, integer, uuid) to authenticated;

create function public.platform_admin_reject_subscription_payment(p_payment_id uuid, p_note text default null)
returns void language plpgsql security definer set search_path = ''
as $$
declare v_user_id uuid := auth.uid();
begin
  if v_user_id is null or not exists (select 1 from public.platform_admins pa where pa.user_id = v_user_id) then
    raise exception 'غير مصرح';
  end if;
  update public.subscription_payment_requests
    set status = 'rejected', reviewed_by = v_user_id, reviewed_at = pg_catalog.now(),
      admin_note = nullif(pg_catalog.left(pg_catalog.btrim(coalesce(p_note, '')), 500), '')
    where id = p_payment_id and status = 'pending';
  if not found then raise exception 'طلب الدفع غير موجود أو تمت مراجعته مسبقاً'; end if;
end;
$$;
revoke all on function public.platform_admin_reject_subscription_payment(uuid, text) from public, anon;
grant execute on function public.platform_admin_reject_subscription_payment(uuid, text) to authenticated;

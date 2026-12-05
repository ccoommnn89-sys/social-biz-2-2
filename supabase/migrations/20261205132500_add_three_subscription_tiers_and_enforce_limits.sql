create table if not exists public.subscription_plans (
  code text primary key,
  name text not null,
  amount_iqd integer not null check (amount_iqd > 0),
  max_channels integer not null check (max_channels > 0),
  max_members integer not null check (max_members > 0),
  max_monthly_posts integer not null check (max_monthly_posts > 0),
  description text not null,
  features text[] not null default '{}'::text[],
  is_active boolean not null default true,
  sort_order integer not null default 0,
  created_at timestamptz not null default pg_catalog.now(),
  updated_at timestamptz not null default pg_catalog.now()
);
alter table public.subscription_plans enable row level security;
revoke all on public.subscription_plans from anon, authenticated;
grant select on public.subscription_plans to authenticated;
create policy subscription_plans_read_active on public.subscription_plans
  for select to authenticated using (is_active or exists (
    select 1 from public.platform_admins pa where pa.user_id = (select auth.uid())
  ));

insert into public.subscription_plans
  (code,name,amount_iqd,max_channels,max_members,max_monthly_posts,description,features,sort_order)
values
  ('launch','الإطلاق',10000,1,3,30,'للشركات الصغيرة والصفحات الناشئة',
   array['مساحة عمل لشركة واحدة','حتى 1 حساب اجتماعي مسجل','حتى 3 موظفين','حتى 30 مسودة محتوى شهرياً','مراجعة واعتماد المحتوى','تقارير أساسية'],1),
  ('pro','الاحترافية',20000,5,10,150,'للشركات النامية وفرق التسويق',
   array['كل مزايا باقة الإطلاق','حتى 5 حسابات اجتماعية مسجلة','حتى 10 موظفين','حتى 150 مسودة محتوى شهرياً','إدارة فريق أكبر'],2),
  ('agency','الوكالات',35000,15,25,500,'لوكالات التسويق وإدارة عدة حسابات',
   array['كل مزايا باقة الاحترافية','حتى 15 حساباً اجتماعياً مسجلاً','حتى 25 موظفاً','حتى 500 مسودة محتوى شهرياً','مساحة أوسع لإدارة العملاء والفرق'],3)
on conflict (code) do update set
  name=excluded.name, amount_iqd=excluded.amount_iqd,
  max_channels=excluded.max_channels, max_members=excluded.max_members,
  max_monthly_posts=excluded.max_monthly_posts, description=excluded.description,
  features=excluded.features, sort_order=excluded.sort_order, updated_at=pg_catalog.now();

alter table public.company_subscriptions drop constraint if exists company_subscriptions_plan_code_check;
alter table public.company_subscriptions
  add constraint company_subscriptions_plan_code_fkey
  foreign key (plan_code) references public.subscription_plans(code);
alter table public.subscription_payment_requests drop constraint if exists subscription_payment_requests_plan_code_check;
alter table public.subscription_payment_requests drop constraint if exists subscription_payment_requests_amount_iqd_check;
alter table public.subscription_payment_requests
  add constraint subscription_payment_requests_plan_code_fkey
  foreign key (plan_code) references public.subscription_plans(code);
alter table public.subscription_payment_requests
  add constraint subscription_payment_requests_amount_iqd_check check (amount_iqd > 0);

drop policy if exists company_subscriptions_platform_admin_update on public.company_subscriptions;
create policy company_subscriptions_platform_admin_update
  on public.company_subscriptions for update to authenticated
  using (exists (select 1 from public.platform_admins pa where pa.user_id = (select auth.uid())))
  with check (
    exists (select 1 from public.platform_admins pa where pa.user_id = (select auth.uid()))
    and exists (select 1 from public.subscription_plans p
      where p.code = plan_code and p.amount_iqd = amount_iqd)
  );

drop policy if exists subscription_requests_insert_manager on public.subscription_payment_requests;
create policy subscription_requests_insert_manager
  on public.subscription_payment_requests for insert to authenticated
  with check (
    requested_by = (select auth.uid())
    and months = 1
    and payment_method = 'manual'
    and status = 'pending'
    and private.has_company_role(company_id, ARRAY['manager']::text[])
    and exists (select 1 from public.subscription_plans p
      where p.code = plan_code and p.amount_iqd = amount_iqd and p.is_active)
  );

create or replace function private.enforce_subscription_plan_limits()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare
  v_company_id uuid := new.company_id;
  v_plan_code text;
  v_max_channels integer;
  v_max_members integer;
  v_max_posts integer;
  v_used integer;
begin
  select s.plan_code, p.max_channels, p.max_members, p.max_monthly_posts
    into v_plan_code, v_max_channels, v_max_members, v_max_posts
  from public.company_subscriptions s
  join public.subscription_plans p on p.code = s.plan_code
  where s.company_id = v_company_id
    and ((s.status = 'trial' and s.trial_ends_at > pg_catalog.now())
      or (s.status = 'active' and s.ends_at > pg_catalog.now()))
    and p.is_active;
  if v_plan_code is null then
    raise exception 'اشتراك الشركة غير فعال. يرجى تجديد الاشتراك.';
  end if;
  if tg_table_name = 'channels' then
    select count(*) into v_used from public.channels c where c.company_id = v_company_id;
    if v_used >= v_max_channels then raise exception 'وصلت إلى الحد الأقصى للحسابات الاجتماعية في باقتك.'; end if;
  elsif tg_table_name = 'company_members' and new.role <> 'manager' then
    select count(*) into v_used from public.company_members m where m.company_id = v_company_id and m.role <> 'manager';
    if v_used >= v_max_members then raise exception 'وصلت إلى الحد الأقصى للموظفين في باقتك.'; end if;
  elsif tg_table_name = 'content_drafts' then
    select count(*) into v_used from public.content_drafts d
      where d.company_id = v_company_id and d.created_at >= pg_catalog.date_trunc('month', pg_catalog.now());
    if v_used >= v_max_posts then raise exception 'وصلت إلى الحد الشهري لمسودات المحتوى في باقتك.'; end if;
  end if;
  return new;
end;
$$;
revoke all on function private.enforce_subscription_plan_limits() from public, anon, authenticated;
drop trigger if exists enforce_plan_channel_limit on public.channels;
create trigger enforce_plan_channel_limit before insert on public.channels for each row execute function private.enforce_subscription_plan_limits();
drop trigger if exists enforce_plan_member_limit on public.company_members;
create trigger enforce_plan_member_limit before insert on public.company_members for each row execute function private.enforce_subscription_plan_limits();
drop trigger if exists enforce_plan_content_limit on public.content_drafts;
create trigger enforce_plan_content_limit before insert on public.content_drafts for each row execute function private.enforce_subscription_plan_limits();

drop function if exists public.platform_admin_activate_subscription(uuid, integer, uuid);
create function public.platform_admin_activate_subscription(
  p_company_id uuid, p_plan_code text, p_months integer default 1, p_payment_id uuid default null
)
returns void language plpgsql security invoker set search_path = ''
as $$
declare v_user_id uuid := auth.uid(); v_amount integer;
begin
  if v_user_id is null or not exists (select 1 from public.platform_admins pa where pa.user_id = v_user_id) then
    raise exception 'غير مصرح';
  end if;
  if p_months is null or p_months < 1 or p_months > 12 then raise exception 'مدة الاشتراك غير صحيحة'; end if;
  select amount_iqd into v_amount from public.subscription_plans where code = p_plan_code and is_active;
  if v_amount is null then raise exception 'الباقة غير متاحة'; end if;
  if p_payment_id is not null then
    update public.subscription_payment_requests
      set status = 'approved', reviewed_by = v_user_id, reviewed_at = pg_catalog.now(), admin_note = null
      where id = p_payment_id and company_id = p_company_id and plan_code = p_plan_code
        and amount_iqd = v_amount and status = 'pending';
    if not found then raise exception 'طلب الدفع لا يطابق الباقة أو تمت مراجعته مسبقاً'; end if;
  end if;
  update public.company_subscriptions
  set status = 'active', plan_code = p_plan_code, amount_iqd = v_amount,
      starts_at = case when status = 'active' and ends_at > pg_catalog.now() then starts_at else pg_catalog.now() end,
      ends_at = case when status = 'active' and ends_at > pg_catalog.now() then ends_at else pg_catalog.now() end
        + pg_catalog.make_interval(months => p_months),
      trial_ends_at = null, updated_at = pg_catalog.now()
  where company_id = p_company_id;
  if not found then raise exception 'اشتراك الشركة غير موجود'; end if;
end;
$$;
revoke all on function public.platform_admin_activate_subscription(uuid, text, integer, uuid) from public, anon;
grant execute on function public.platform_admin_activate_subscription(uuid, text, integer, uuid) to authenticated;

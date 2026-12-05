drop function if exists public.platform_admin_activate_subscription(uuid, integer, uuid);
drop function if exists public.platform_admin_reject_subscription_payment(uuid, text);

grant update (status, plan_code, amount_iqd, starts_at, ends_at, trial_ends_at, updated_at)
  on public.company_subscriptions to authenticated;
create policy company_subscriptions_platform_admin_update
  on public.company_subscriptions for update to authenticated
  using (exists (select 1 from public.platform_admins pa where pa.user_id = (select auth.uid())))
  with check (
    exists (select 1 from public.platform_admins pa where pa.user_id = (select auth.uid()))
    and plan_code = 'launch' and amount_iqd = 10000
  );

grant update (status, admin_note, reviewed_by, reviewed_at)
  on public.subscription_payment_requests to authenticated;
create policy subscription_requests_platform_admin_update
  on public.subscription_payment_requests for update to authenticated
  using (
    status = 'pending'
    and exists (select 1 from public.platform_admins pa where pa.user_id = (select auth.uid()))
  )
  with check (
    status in ('approved','rejected')
    and reviewed_by = (select auth.uid())
    and reviewed_at is not null
    and exists (select 1 from public.platform_admins pa where pa.user_id = (select auth.uid()))
  );

create function public.platform_admin_activate_subscription(
  p_company_id uuid, p_months integer default 1, p_payment_id uuid default null
)
returns void language plpgsql security invoker set search_path = ''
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
  update public.company_subscriptions
  set status = 'active', plan_code = 'launch', amount_iqd = 10000,
      starts_at = case when status = 'active' and ends_at > pg_catalog.now() then starts_at else pg_catalog.now() end,
      ends_at = case when status = 'active' and ends_at > pg_catalog.now() then ends_at else pg_catalog.now() end
        + pg_catalog.make_interval(months => p_months),
      trial_ends_at = null, updated_at = pg_catalog.now()
  where company_id = p_company_id;
  if not found then raise exception 'اشتراك الشركة غير موجود'; end if;
end;
$$;
revoke all on function public.platform_admin_activate_subscription(uuid, integer, uuid) from public, anon;
grant execute on function public.platform_admin_activate_subscription(uuid, integer, uuid) to authenticated;

create function public.platform_admin_reject_subscription_payment(p_payment_id uuid, p_note text default null)
returns void language plpgsql security invoker set search_path = ''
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

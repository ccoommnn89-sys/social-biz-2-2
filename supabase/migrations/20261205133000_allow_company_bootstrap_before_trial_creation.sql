create or replace function private.enforce_subscription_plan_limits()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_company_id uuid := new.company_id;
  v_plan_code text;
  v_max_channels integer;
  v_max_members integer;
  v_max_posts integer;
  v_used integer;
begin
  -- Company creation inserts its first manager before the AFTER INSERT
  -- subscription trigger runs; allow only that bootstrap row.
  if tg_table_name = 'company_members'
     and new.role = 'manager'
     and not exists (select 1 from public.company_subscriptions s where s.company_id = v_company_id) then
    return new;
  end if;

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
    if v_used >= v_max_channels then
      raise exception 'وصلت إلى الحد الأقصى للحسابات الاجتماعية في باقتك.';
    end if;
  elsif tg_table_name = 'company_members' and new.role <> 'manager' then
    select count(*) into v_used from public.company_members m
      where m.company_id = v_company_id and m.role <> 'manager';
    if v_used >= v_max_members then
      raise exception 'وصلت إلى الحد الأقصى للموظفين في باقتك.';
    end if;
  elsif tg_table_name = 'content_drafts' then
    select count(*) into v_used from public.content_drafts d
      where d.company_id = v_company_id
        and d.created_at >= pg_catalog.date_trunc('month', pg_catalog.now());
    if v_used >= v_max_posts then
      raise exception 'وصلت إلى الحد الشهري لمسودات المحتوى في باقتك.';
    end if;
  end if;
  return new;
end;
$$;
revoke all on function private.enforce_subscription_plan_limits() from public, anon, authenticated;

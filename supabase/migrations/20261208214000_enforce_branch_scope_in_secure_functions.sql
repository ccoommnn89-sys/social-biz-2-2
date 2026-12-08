-- Infer the correct branch from linked employees/records and enforce branch scope even in SECURITY DEFINER RPCs.
create or replace function private.assign_current_company_branch()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_row jsonb := to_jsonb(new);
  v_user_id uuid;
  v_parent_id uuid;
  v_branch_id uuid;
begin
  if new.branch_id is not null then return new; end if;

  v_user_id := coalesce(
    nullif(v_row->>'assigned_to','')::uuid,
    nullif(v_row->>'user_id','')::uuid
  );
  if v_user_id is not null then
    select cm.branch_id into v_branch_id
    from public.company_members cm
    where cm.company_id = new.company_id and cm.user_id = v_user_id;
  end if;

  if v_branch_id is null then
    v_parent_id := coalesce(nullif(v_row->>'order_id','')::uuid, nullif(v_row->>'reference_order_id','')::uuid);
    if v_parent_id is not null then
      select o.branch_id into v_branch_id from public.orders o
      where o.company_id = new.company_id and o.id = v_parent_id;
    end if;
  end if;
  if v_branch_id is null then
    v_parent_id := nullif(v_row->>'debt_id','')::uuid;
    if v_parent_id is not null then
      select d.branch_id into v_branch_id from public.company_debts d
      where d.company_id = new.company_id and d.id = v_parent_id;
    end if;
  end if;
  if v_branch_id is null then
    v_parent_id := nullif(v_row->>'receipt_id','')::uuid;
    if v_parent_id is not null then
      select r.branch_id into v_branch_id from public.company_purchase_receipts r
      where r.company_id = new.company_id and r.id = v_parent_id;
    end if;
  end if;
  if v_branch_id is null then
    v_parent_id := nullif(v_row->>'customer_id','')::uuid;
    if v_parent_id is not null then
      select c.branch_id into v_branch_id from public.customers c
      where c.company_id = new.company_id and c.id = v_parent_id;
    end if;
  end if;
  if v_branch_id is null then
    v_parent_id := nullif(v_row->>'product_id','')::uuid;
    if v_parent_id is not null then
      select p.branch_id into v_branch_id from public.products p
      where p.company_id = new.company_id and p.id = v_parent_id;
    end if;
  end if;
  if v_branch_id is null then
    v_parent_id := nullif(v_row->>'course_id','')::uuid;
    if v_parent_id is not null then
      select c.branch_id into v_branch_id from public.company_courses c
      where c.company_id = new.company_id and c.id = v_parent_id;
    end if;
  end if;
  if v_branch_id is null then
    v_parent_id := nullif(v_row->>'category_id','')::uuid;
    if v_parent_id is not null then
      select c.branch_id into v_branch_id from public.restaurant_menu_categories c
      where c.company_id = new.company_id and c.id = v_parent_id;
    end if;
  end if;
  if v_branch_id is null then
    v_parent_id := nullif(v_row->>'order_item_id','')::uuid;
    if v_parent_id is not null then
      select i.branch_id into v_branch_id from public.order_items i
      where i.company_id = new.company_id and i.id = v_parent_id;
    end if;
  end if;
  if v_branch_id is null then
    v_parent_id := nullif(v_row->>'payment_id','')::uuid;
    if v_parent_id is not null then
      select p.branch_id into v_branch_id from public.company_order_payments p
      where p.company_id = new.company_id and p.id = v_parent_id;
    end if;
  end if;
  if v_branch_id is null then
    v_parent_id := nullif(v_row->>'site_id','')::uuid;
    if v_parent_id is not null then
      select s.branch_id into v_branch_id from public.attendance_sites s
      where s.company_id = new.company_id and s.id = v_parent_id;
    end if;
  end if;
  if v_branch_id is null and jsonb_typeof(v_row->'items_snapshot') = 'array'
     and jsonb_array_length(v_row->'items_snapshot') > 0 then
    select nullif(item.value->>'item_id','')::uuid into v_parent_id
    from jsonb_array_elements(v_row->'items_snapshot') item
    limit 1;
    if v_parent_id is not null then
      select m.branch_id into v_branch_id from public.restaurant_menu_items m
      where m.company_id = new.company_id and m.id = v_parent_id;
    end if;
  end if;

  if v_branch_id is null then
    v_branch_id := private.current_company_branch_id(new.company_id);
  end if;
  if v_branch_id is null then
    select b.id into v_branch_id from public.company_branches b
    where b.company_id = new.company_id and b.is_default = true limit 1;
  end if;
  if v_branch_id is null then raise exception 'لم يتم إعداد فرع لهذا السجل'; end if;
  new.branch_id := v_branch_id;
  return new;
end;
$$;
revoke all on function private.assign_current_company_branch() from public, anon, authenticated;
grant execute on function private.assign_current_company_branch() to authenticated;

create or replace function private.enforce_company_branch_row_scope()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_row jsonb := to_jsonb(new);
  v_id uuid;
  v_parent_branch uuid;
  v_item jsonb;
begin
  if auth.uid() is null then
    if session_user <> 'postgres'
       and coalesce(current_setting('request.jwt.claim.role', true), '') <> 'service_role' then
      raise exception 'يجب تسجيل الدخول للوصول إلى بيانات الفرع';
    end if;
    return new;
  end if;

  if not private.can_access_company_branch(new.company_id, new.branch_id) then
    raise exception 'لا تملك صلاحية الوصول إلى بيانات هذا الفرع';
  end if;

  v_id := coalesce(nullif(v_row->>'assigned_to','')::uuid, nullif(v_row->>'user_id','')::uuid);
  if v_id is not null then
    select cm.branch_id into v_parent_branch from public.company_members cm
    where cm.company_id = new.company_id and cm.user_id = v_id;
    if v_parent_branch is distinct from new.branch_id then
      raise exception 'الموظف المحدد لا يتبع الفرع نفسه';
    end if;
  end if;

  v_id := nullif(v_row->>'customer_id','')::uuid;
  if v_id is not null then
    select c.branch_id into v_parent_branch from public.customers c
    where c.company_id = new.company_id and c.id = v_id;
    if v_parent_branch is distinct from new.branch_id then
      raise exception 'الزبون لا يتبع الفرع نفسه';
    end if;
  end if;

  v_id := nullif(v_row->>'product_id','')::uuid;
  if v_id is not null then
    select p.branch_id into v_parent_branch from public.products p
    where p.company_id = new.company_id and p.id = v_id;
    if v_parent_branch is distinct from new.branch_id then
      raise exception 'المنتج لا يتبع الفرع نفسه';
    end if;
  end if;

  v_id := nullif(v_row->>'variant_id','')::uuid;
  if v_id is not null then
    select pv.branch_id into v_parent_branch from public.product_variants pv
    where pv.company_id = new.company_id and pv.id = v_id;
    if v_parent_branch is distinct from new.branch_id then
      raise exception 'متغير المنتج لا يتبع الفرع نفسه';
    end if;
  end if;

  v_id := coalesce(nullif(v_row->>'order_id','')::uuid, nullif(v_row->>'reference_order_id','')::uuid);
  if v_id is not null then
    select o.branch_id into v_parent_branch from public.orders o
    where o.company_id = new.company_id and o.id = v_id;
    if v_parent_branch is distinct from new.branch_id then
      raise exception 'الطلب لا يتبع الفرع نفسه';
    end if;
  end if;

  v_id := nullif(v_row->>'debt_id','')::uuid;
  if v_id is not null then
    select d.branch_id into v_parent_branch from public.company_debts d
    where d.company_id = new.company_id and d.id = v_id;
    if v_parent_branch is distinct from new.branch_id then
      raise exception 'الذمة لا تتبع الفرع نفسه';
    end if;
  end if;

  v_id := nullif(v_row->>'receipt_id','')::uuid;
  if v_id is not null then
    select r.branch_id into v_parent_branch from public.company_purchase_receipts r
    where r.company_id = new.company_id and r.id = v_id;
    if v_parent_branch is distinct from new.branch_id then
      raise exception 'سند الشراء لا يتبع الفرع نفسه';
    end if;
  end if;

  v_id := nullif(v_row->>'course_id','')::uuid;
  if v_id is not null then
    select c.branch_id into v_parent_branch from public.company_courses c
    where c.company_id = new.company_id and c.id = v_id;
    if v_parent_branch is distinct from new.branch_id then
      raise exception 'الدورة لا تتبع الفرع نفسه';
    end if;
  end if;

  v_id := nullif(v_row->>'category_id','')::uuid;
  if v_id is not null then
    select c.branch_id into v_parent_branch from public.restaurant_menu_categories c
    where c.company_id = new.company_id and c.id = v_id;
    if v_parent_branch is distinct from new.branch_id then
      raise exception 'تصنيف القائمة لا يتبع الفرع نفسه';
    end if;
  end if;

  v_id := nullif(v_row->>'order_item_id','')::uuid;
  if v_id is not null then
    select i.branch_id into v_parent_branch from public.order_items i
    where i.company_id = new.company_id and i.id = v_id;
    if v_parent_branch is distinct from new.branch_id then
      raise exception 'صنف الطلب لا يتبع الفرع نفسه';
    end if;
  end if;

  v_id := nullif(v_row->>'payment_id','')::uuid;
  if v_id is not null then
    select p.branch_id into v_parent_branch from public.company_order_payments p
    where p.company_id = new.company_id and p.id = v_id;
    if v_parent_branch is distinct from new.branch_id then
      raise exception 'دفعة الطلب لا تتبع الفرع نفسه';
    end if;
  end if;

  v_id := nullif(v_row->>'site_id','')::uuid;
  if v_id is not null then
    select s.branch_id into v_parent_branch from public.attendance_sites s
    where s.company_id = new.company_id and s.id = v_id;
    if v_parent_branch is distinct from new.branch_id then
      raise exception 'موقع الحضور لا يتبع الفرع نفسه';
    end if;
  end if;

  if tg_table_name = 'restaurant_order_quotes'
     and jsonb_typeof(v_row->'items_snapshot') = 'array' then
    for v_item in select value from jsonb_array_elements(v_row->'items_snapshot') loop
      v_id := nullif(v_item->>'item_id','')::uuid;
      if v_id is not null then
        select m.branch_id into v_parent_branch from public.restaurant_menu_items m
        where m.company_id = new.company_id and m.id = v_id;
        if v_parent_branch is distinct from new.branch_id then
          raise exception 'كل وجبات العرض يجب أن تتبع الفرع نفسه';
        end if;
      end if;
    end loop;
  end if;

  return new;
end;
$$;
revoke all on function private.enforce_company_branch_row_scope() from public, anon, authenticated;
grant execute on function private.enforce_company_branch_row_scope() to authenticated;

do $$
declare t text;
begin
  foreach t in array array['attendance_records','attendance_sites','attendance_surprise_checks','company_appointments','company_course_enrollments','company_courses','company_debt_payments','company_debts','company_financial_transactions','company_gym_memberships','company_hotel_bookings','company_order_delivery_events','company_order_delivery_tracking','company_order_export_outbox','company_order_item_returns','company_order_payment_refunds','company_order_payments','company_properties','company_purchase_items','company_purchase_receipts','company_service_jobs','company_tasks','customer_loyalty_accounts','customer_loyalty_transactions','customers','employee_commission_rules','employee_commissions','employee_compensation','employee_hr_profiles','employee_shift_schedules','inventory_movements','leave_requests','order_items','orders','product_variants','products','recurring_company_expenses','restaurant_menu_categories','restaurant_menu_items','restaurant_order_quotes','sales_leads','shifts','support_tickets'] loop
    execute format('drop trigger if exists enforce_company_branch_row_scope on public.%I', t);
    execute format(
      'create trigger enforce_company_branch_row_scope before insert or update on public.%I for each row execute function private.enforce_company_branch_row_scope()',
      t
    );
  end loop;
end $$;

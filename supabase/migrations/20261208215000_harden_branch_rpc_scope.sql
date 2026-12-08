-- Keep privileged RPCs inside the selected branch and preserve parent branch IDs.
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
  v_bypass_access boolean := false;
begin
  if auth.uid() is null then
    if session_user = 'postgres'
       or coalesce(current_setting('request.jwt.claim.role', true), '') = 'service_role' then
      v_bypass_access := true;
    else
      raise exception 'يجب تسجيل الدخول للوصول إلى بيانات الفرع';
    end if;
  end if;

  if not v_bypass_access and not private.can_access_company_branch(new.company_id, new.branch_id) then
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
    if v_parent_branch is distinct from new.branch_id then raise exception 'الزبون لا يتبع الفرع نفسه'; end if;
  end if;

  v_id := nullif(v_row->>'product_id','')::uuid;
  if v_id is not null then
    select p.branch_id into v_parent_branch from public.products p
    where p.company_id = new.company_id and p.id = v_id;
    if v_parent_branch is distinct from new.branch_id then raise exception 'المنتج لا يتبع الفرع نفسه'; end if;
  end if;

  v_id := nullif(v_row->>'variant_id','')::uuid;
  if v_id is not null then
    select pv.branch_id into v_parent_branch from public.product_variants pv
    where pv.company_id = new.company_id and pv.id = v_id;
    if v_parent_branch is distinct from new.branch_id then raise exception 'متغير المنتج لا يتبع الفرع نفسه'; end if;
  end if;

  v_id := coalesce(nullif(v_row->>'order_id','')::uuid, nullif(v_row->>'reference_order_id','')::uuid);
  if v_id is not null then
    select o.branch_id into v_parent_branch from public.orders o
    where o.company_id = new.company_id and o.id = v_id;
    if v_parent_branch is distinct from new.branch_id then raise exception 'الطلب لا يتبع الفرع نفسه'; end if;
  end if;

  v_id := nullif(v_row->>'debt_id','')::uuid;
  if v_id is not null then
    select d.branch_id into v_parent_branch from public.company_debts d
    where d.company_id = new.company_id and d.id = v_id;
    if v_parent_branch is distinct from new.branch_id then raise exception 'الذمة لا تتبع الفرع نفسه'; end if;
  end if;

  v_id := nullif(v_row->>'receipt_id','')::uuid;
  if v_id is not null then
    select r.branch_id into v_parent_branch from public.company_purchase_receipts r
    where r.company_id = new.company_id and r.id = v_id;
    if v_parent_branch is distinct from new.branch_id then raise exception 'سند الشراء لا يتبع الفرع نفسه'; end if;
  end if;

  v_id := nullif(v_row->>'course_id','')::uuid;
  if v_id is not null then
    select c.branch_id into v_parent_branch from public.company_courses c
    where c.company_id = new.company_id and c.id = v_id;
    if v_parent_branch is distinct from new.branch_id then raise exception 'الدورة لا تتبع الفرع نفسه'; end if;
  end if;

  v_id := nullif(v_row->>'category_id','')::uuid;
  if v_id is not null then
    select c.branch_id into v_parent_branch from public.restaurant_menu_categories c
    where c.company_id = new.company_id and c.id = v_id;
    if v_parent_branch is distinct from new.branch_id then raise exception 'تصنيف القائمة لا يتبع الفرع نفسه'; end if;
  end if;

  v_id := nullif(v_row->>'order_item_id','')::uuid;
  if v_id is not null then
    select i.branch_id into v_parent_branch from public.order_items i
    where i.company_id = new.company_id and i.id = v_id;
    if v_parent_branch is distinct from new.branch_id then raise exception 'صنف الطلب لا يتبع الفرع نفسه'; end if;
  end if;

  v_id := nullif(v_row->>'payment_id','')::uuid;
  if v_id is not null then
    select p.branch_id into v_parent_branch from public.company_order_payments p
    where p.company_id = new.company_id and p.id = v_id;
    if v_parent_branch is distinct from new.branch_id then raise exception 'دفعة الطلب لا تتبع الفرع نفسه'; end if;
  end if;

  v_id := nullif(v_row->>'site_id','')::uuid;
  if v_id is not null then
    select s.branch_id into v_parent_branch from public.attendance_sites s
    where s.company_id = new.company_id and s.id = v_id;
    if v_parent_branch is distinct from new.branch_id then raise exception 'موقع الحضور لا يتبع الفرع نفسه'; end if;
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

-- Attendance geofence sites must belong to the employee's own branch.
create or replace function public.attendance_punch_in(
  p_company_id uuid, p_site_id uuid, p_lat double precision, p_lon double precision
)
returns public.attendance_records
language plpgsql
security definer
set search_path = ''
as $$
declare s public.attendance_sites%rowtype; d integer; r public.attendance_records%rowtype;
begin
  if auth.uid() is null then raise exception 'يجب تسجيل الدخول'; end if;
  if not private.has_company_role(p_company_id) then raise exception 'لا يمكنك الوصول إلى مساحة الشركة'; end if;
  if not exists(select 1 from public.company_members where company_id=p_company_id and user_id=auth.uid() and employee_type='onsite') then
    raise exception 'هذه البصمة مخصصة للموظف الحضوري فقط';
  end if;
  if p_lat is null or p_lon is null or p_lat not between -90 and 90 or p_lon not between -180 and 180 then
    raise exception 'إحداثيات الموقع غير صحيحة';
  end if;
  if exists(select 1 from public.attendance_records where company_id=p_company_id and user_id=auth.uid() and check_out_at is null) then
    raise exception 'لديك بصمة دخول مفتوحة، سجل الخروج أولاً';
  end if;
  select * into s from public.attendance_sites
  where id=p_site_id and company_id=p_company_id and is_active
    and branch_id=private.current_company_branch_id(p_company_id);
  if not found then raise exception 'موقع العمل غير متاح ضمن فرعك'; end if;
  d := public.attendance_distance_m(p_lat,p_lon,s.latitude,s.longitude);
  if d > s.radius_meters then
    raise exception 'أنت خارج نطاق موقع العمل. المسافة % متر والنطاق المسموح % متر',d,s.radius_meters;
  end if;
  insert into public.attendance_records(company_id,user_id,site_id,check_in_lat,check_in_lon,check_in_distance_m,currency_code)
  select p_company_id,auth.uid(),p_site_id,p_lat,p_lon,d,coalesce(ec.currency_code,'IQD')
  from (select 1) x left join public.employee_compensation ec on ec.company_id=p_company_id and ec.user_id=auth.uid()
  returning * into r;
  return r;
exception when unique_violation then raise exception 'تم تسجيل حضورك لهذا اليوم مسبقاً';
end;
$$;

create or replace function public.attendance_punch_out(
  p_company_id uuid, p_lat double precision, p_lon double precision
)
returns public.attendance_records
language plpgsql
security definer
set search_path = ''
as $$
declare r public.attendance_records%rowtype; s public.attendance_sites%rowtype; d integer;
  mins integer; wage numeric; scheduled integer; curr text;
begin
  if auth.uid() is null then raise exception 'يجب تسجيل الدخول'; end if;
  if not private.has_company_role(p_company_id) then raise exception 'لا يمكنك الوصول إلى مساحة الشركة'; end if;
  if not exists(select 1 from public.company_members where company_id=p_company_id and user_id=auth.uid() and employee_type='onsite') then
    raise exception 'هذه البصمة مخصصة للموظف الحضوري فقط';
  end if;
  if p_lat is null or p_lon is null or p_lat not between -90 and 90 or p_lon not between -180 and 180 then
    raise exception 'إحداثيات الموقع غير صحيحة';
  end if;
  select * into r from public.attendance_records where company_id=p_company_id and user_id=auth.uid()
    and check_out_at is null order by check_in_at desc limit 1 for update;
  if not found then raise exception 'لا يوجد تسجيل دخول مفتوح'; end if;
  if r.site_id is null then raise exception 'سجل الخروج من مسار بصمة الموظف الإلكتروني'; end if;
  select * into s from public.attendance_sites
    where id=r.site_id and company_id=p_company_id and branch_id=r.branch_id;
  if not found then raise exception 'تعذر العثور على موقع البصمة الأصلي ضمن الفرع'; end if;
  d := public.attendance_distance_m(p_lat,p_lon,s.latitude,s.longitude);
  if d > s.radius_meters then
    raise exception 'أنت خارج نطاق موقع العمل. المسافة % متر والنطاق المسموح % متر',d,s.radius_meters;
  end if;
  mins := greatest(0,floor(extract(epoch from (now()-r.check_in_at))/60)::integer);
  select coalesce(daily_wage,20000),coalesce(scheduled_minutes,480),coalesce(currency_code,'IQD')
    into wage,scheduled,curr from public.employee_compensation where company_id=p_company_id and user_id=auth.uid();
  if not found then wage:=20000; scheduled:=480; curr:='IQD'; end if;
  update public.attendance_records set check_out_at=now(),check_out_lat=p_lat,check_out_lon=p_lon,
    check_out_distance_m=d,worked_minutes=mins,
    earned_amount=round(wage*least(mins,scheduled)::numeric/scheduled,2),currency_code=curr
  where id=r.id returning * into r;
  return r;
end;
$$;

-- Dispatch restaurant quote orders into the same branch as the confirmed quote.
create or replace function public.dispatch_confirmed_restaurant_quote(p_quote_id uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_quote public.restaurant_order_quotes%rowtype;
  v_order_id uuid;
  v_item jsonb;
  v_assigned uuid;
  v_customer_id uuid;
begin
  select * into v_quote from public.restaurant_order_quotes where id=p_quote_id for update;
  if not found or auth.uid() is null
     or not private.has_company_role(v_quote.company_id,array['manager','supervisor','agent']::text[]) then
    raise exception 'عرض الطلب غير موجود أو لا تملك الصلاحية';
  end if;
  if not private.can_access_company_branch(v_quote.company_id,v_quote.branch_id) then
    raise exception 'هذا العرض يتبع فرعاً آخر';
  end if;
  select assigned_to,customer_id into v_assigned,v_customer_id from public.conversations
  where id=v_quote.conversation_id and company_id=v_quote.company_id;
  if private.has_company_role(v_quote.company_id,array['agent']::text[])
    and not private.has_company_role(v_quote.company_id,array['manager','supervisor']::text[])
    and v_assigned is distinct from auth.uid() then
    raise exception 'يمكن للموظف إرسال طلب المحادثة المسندة إليه فقط';
  end if;
  if v_quote.order_id is not null then return v_quote.order_id; end if;
  if v_quote.status<>'confirmed' then raise exception 'لا يمكن إرسال الطلب للمطبخ قبل تأكيد الزبون'; end if;
  insert into public.orders(company_id,branch_id,customer_id,customer_name,customer_phone,currency_code,total_amount,notes,created_by,status,kitchen_status)
  values(v_quote.company_id,v_quote.branch_id,v_customer_id,v_quote.customer_name,v_quote.customer_phone,v_quote.currency_code,
    v_quote.total_amount,'طلب مؤكد من محادثة رقم '||left(v_quote.conversation_id::text,8),auth.uid(),'processing','preparing')
  returning id into v_order_id;
  for v_item in select value from jsonb_array_elements(v_quote.items_snapshot) loop
    insert into public.order_items(company_id,order_id,product_name,unit_price,quantity)
    values(v_quote.company_id,v_order_id,v_item->>'name',(v_item->>'unit_price')::numeric,(v_item->>'quantity')::numeric);
  end loop;
  update public.restaurant_order_quotes set order_id=v_order_id,status='sent_to_kitchen',updated_at=now() where id=v_quote.id;
  return v_order_id;
end;
$$;

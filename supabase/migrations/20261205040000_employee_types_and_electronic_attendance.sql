
alter table public.company_members
  add column if not exists employee_type text not null default 'onsite';
alter table public.company_members
  drop constraint if exists company_members_employee_type_check;
alter table public.company_members
  add constraint company_members_employee_type_check
  check (employee_type in ('electronic','onsite'));

alter table public.attendance_records
  alter column site_id drop not null,
  alter column check_in_lat drop not null,
  alter column check_in_lon drop not null,
  alter column check_in_distance_m drop not null;

create or replace function public.attendance_punch_in(
  p_company_id uuid, p_site_id uuid, p_lat double precision, p_lon double precision
) returns public.attendance_records
language plpgsql security definer
set search_path = public, private, pg_temp
as $$
declare s public.attendance_sites%rowtype; d integer; r public.attendance_records%rowtype;
begin
  if auth.uid() is null then raise exception 'يجب تسجيل الدخول'; end if;
  if not exists (select 1 from public.company_members where company_id=p_company_id and user_id=auth.uid() and employee_type='onsite') then
    raise exception 'هذه البصمة مخصصة للموظف الحضوري فقط';
  end if;
  if p_lat is null or p_lon is null or p_lat not between -90 and 90 or p_lon not between -180 and 180 then
    raise exception 'إحداثيات الموقع غير صحيحة';
  end if;
  if exists (select 1 from public.attendance_records where company_id=p_company_id and user_id=auth.uid() and check_out_at is null) then
    raise exception 'لديك بصمة دخول مفتوحة، سجل الخروج أولاً';
  end if;
  select * into s from public.attendance_sites where id=p_site_id and company_id=p_company_id and is_active;
  if not found then raise exception 'موقع العمل غير متاح'; end if;
  d := public.attendance_distance_m(p_lat,p_lon,s.latitude,s.longitude);
  if d > s.radius_meters then raise exception 'أنت خارج نطاق موقع العمل. المسافة % متر والنطاق المسموح % متر',d,s.radius_meters; end if;
  insert into public.attendance_records(company_id,user_id,site_id,check_in_lat,check_in_lon,check_in_distance_m,currency_code)
  select p_company_id,auth.uid(),p_site_id,p_lat,p_lon,d,coalesce(ec.currency_code,'IQD')
  from (select 1) x left join public.employee_compensation ec on ec.company_id=p_company_id and ec.user_id=auth.uid()
  returning * into r;
  return r;
exception when unique_violation then raise exception 'تم تسجيل حضورك لهذا اليوم مسبقاً';
end $$;

create or replace function public.attendance_punch_out(
  p_company_id uuid, p_lat double precision, p_lon double precision
) returns public.attendance_records
language plpgsql security definer
set search_path = public, private, pg_temp
as $$
declare r public.attendance_records%rowtype; s public.attendance_sites%rowtype; d integer; mins integer; wage numeric; scheduled integer; curr text;
begin
  if auth.uid() is null then raise exception 'يجب تسجيل الدخول'; end if;
  if not exists (select 1 from public.company_members where company_id=p_company_id and user_id=auth.uid() and employee_type='onsite') then
    raise exception 'هذه البصمة مخصصة للموظف الحضوري فقط';
  end if;
  if p_lat is null or p_lon is null or p_lat not between -90 and 90 or p_lon not between -180 and 180 then raise exception 'إحداثيات الموقع غير صحيحة'; end if;
  select * into r from public.attendance_records where company_id=p_company_id and user_id=auth.uid() and check_out_at is null order by check_in_at desc limit 1 for update;
  if not found then raise exception 'لا يوجد تسجيل دخول مفتوح'; end if;
  if r.site_id is null then raise exception 'سجل الخروج من مسار بصمة الموظف الإلكتروني'; end if;
  select * into s from public.attendance_sites where id=r.site_id and company_id=p_company_id;
  if not found then raise exception 'تعذر العثور على موقع البصمة الأصلي'; end if;
  d := public.attendance_distance_m(p_lat,p_lon,s.latitude,s.longitude);
  if d > s.radius_meters then raise exception 'أنت خارج نطاق موقع العمل. المسافة % متر والنطاق المسموح % متر',d,s.radius_meters; end if;
  mins := greatest(0,floor(extract(epoch from (now()-r.check_in_at))/60)::integer);
  select coalesce(daily_wage,20000),coalesce(scheduled_minutes,480),coalesce(currency_code,'IQD') into wage,scheduled,curr
    from public.employee_compensation where company_id=p_company_id and user_id=auth.uid();
  if not found then wage:=20000; scheduled:=480; curr:='IQD'; end if;
  update public.attendance_records set check_out_at=now(),check_out_lat=p_lat,check_out_lon=p_lon,check_out_distance_m=d,
    worked_minutes=mins,earned_amount=round(wage*least(mins,scheduled)::numeric/scheduled,2),currency_code=curr
    where id=r.id returning * into r;
  return r;
end $$;

create or replace function public.attendance_electronic_punch_in(p_company_id uuid)
returns public.attendance_records
language plpgsql security definer
set search_path = public, private, pg_temp
as $$
declare r public.attendance_records%rowtype; curr text;
begin
  if auth.uid() is null then raise exception 'يجب تسجيل الدخول'; end if;
  if not exists (select 1 from public.company_members where company_id=p_company_id and user_id=auth.uid() and employee_type='electronic') then
    raise exception 'هذه البصمة مخصصة للموظف الإلكتروني فقط';
  end if;
  if exists (select 1 from public.attendance_records where company_id=p_company_id and user_id=auth.uid() and check_out_at is null) then
    raise exception 'لديك بصمة دخول مفتوحة، سجل الخروج أولاً';
  end if;
  select coalesce(currency_code,'IQD') into curr from public.employee_compensation where company_id=p_company_id and user_id=auth.uid();
  if not found then curr:='IQD'; end if;
  insert into public.attendance_records(company_id,user_id,site_id,check_in_lat,check_in_lon,check_in_distance_m,currency_code)
  values(p_company_id,auth.uid(),null,null,null,null,curr) returning * into r;
  return r;
exception when unique_violation then raise exception 'تم تسجيل حضورك لهذا اليوم مسبقاً';
end $$;

create or replace function public.attendance_electronic_punch_out(p_company_id uuid)
returns public.attendance_records
language plpgsql security definer
set search_path = public, private, pg_temp
as $$
declare r public.attendance_records%rowtype; mins integer; wage numeric; scheduled integer; curr text;
begin
  if auth.uid() is null then raise exception 'يجب تسجيل الدخول'; end if;
  if not exists (select 1 from public.company_members where company_id=p_company_id and user_id=auth.uid() and employee_type='electronic') then
    raise exception 'هذه البصمة مخصصة للموظف الإلكتروني فقط';
  end if;
  select * into r from public.attendance_records where company_id=p_company_id and user_id=auth.uid()
    and check_out_at is null and site_id is null order by check_in_at desc limit 1 for update;
  if not found then raise exception 'لا يوجد تسجيل حضور إلكتروني مفتوح'; end if;
  mins := greatest(0,floor(extract(epoch from (now()-r.check_in_at))/60)::integer);
  select coalesce(daily_wage,20000),coalesce(scheduled_minutes,480),coalesce(currency_code,'IQD')
    into wage,scheduled,curr from public.employee_compensation where company_id=p_company_id and user_id=auth.uid();
  if not found then wage:=20000; scheduled:=480; curr:='IQD'; end if;
  update public.attendance_records set check_out_at=now(),worked_minutes=mins,
    earned_amount=round(wage*least(mins,scheduled)::numeric/scheduled,2),currency_code=curr
    where id=r.id returning * into r;
  return r;
end $$;

revoke all on function public.attendance_punch_in(uuid,uuid,double precision,double precision) from public, anon;
revoke all on function public.attendance_punch_out(uuid,double precision,double precision) from public, anon;
revoke all on function public.attendance_electronic_punch_in(uuid) from public, anon;
revoke all on function public.attendance_electronic_punch_out(uuid) from public, anon;
grant execute on function public.attendance_punch_in(uuid,uuid,double precision,double precision) to authenticated;
grant execute on function public.attendance_punch_out(uuid,double precision,double precision) to authenticated;
grant execute on function public.attendance_electronic_punch_in(uuid) to authenticated;
grant execute on function public.attendance_electronic_punch_out(uuid) to authenticated;

-- Attendance-based payroll deductions and shift-aware employee reminders.
alter table public.employee_compensation
  add column if not exists late_grace_minutes integer not null default 0,
  add column if not exists late_deduction_amount numeric(12,2) not null default 0;
alter table public.employee_compensation
  drop constraint if exists employee_compensation_late_grace_minutes_check,
  drop constraint if exists employee_compensation_late_deduction_amount_check;
alter table public.employee_compensation
  add constraint employee_compensation_late_grace_minutes_check check (late_grace_minutes between 0 and 240),
  add constraint employee_compensation_late_deduction_amount_check check (late_deduction_amount >= 0);

alter table public.attendance_records
  add column if not exists late_minutes integer not null default 0,
  add column if not exists late_deduction_amount numeric(12,2) not null default 0;

create or replace function public.apply_attendance_late_deduction()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_local_checkin timestamp;
  v_day integer;
  v_start time;
  v_is_working boolean;
  v_grace integer := 0;
  v_deduction numeric := 0;
  v_late integer := 0;
begin
  if old.check_out_at is null and new.check_out_at is not null then
    v_local_checkin := old.check_in_at at time zone 'Asia/Baghdad';
    v_day := extract(dow from v_local_checkin)::integer;
    select s.start_time, s.is_working_day
      into v_start, v_is_working
    from public.employee_shift_schedules s
    where s.company_id = old.company_id
      and s.user_id = old.user_id
      and s.day_of_week = v_day
      and s.branch_id is not distinct from old.branch_id
    limit 1;

    select coalesce(c.late_grace_minutes, 0), coalesce(c.late_deduction_amount, 0)
      into v_grace, v_deduction
    from public.employee_compensation c
    where c.company_id = old.company_id and c.user_id = old.user_id
      and c.branch_id is not distinct from old.branch_id
    limit 1;

    if found and coalesce(v_is_working, false) and v_start is not null then
      v_late := greatest(0, floor(extract(epoch from (v_local_checkin::time - v_start)) / 60)::integer - coalesce(v_grace,0));
    end if;

    new.late_minutes := v_late;
    new.late_deduction_amount := case when v_late > 0 then coalesce(v_deduction,0) else 0 end;
    new.earned_amount := greatest(0, coalesce(new.earned_amount,0) - new.late_deduction_amount);
  end if;
  return new;
end;
$$;

drop trigger if exists attendance_late_deduction_before_checkout on public.attendance_records;
create trigger attendance_late_deduction_before_checkout
before update of check_out_at on public.attendance_records
for each row execute function public.apply_attendance_late_deduction();

create table if not exists public.attendance_reminder_deliveries (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  user_id uuid not null,
  work_date date not null,
  reminder_slot text not null check (reminder_slot in ('before_shift','shift_start','after_shift_start','return_before_shift','return_shift_start','return_after_shift_start')),
  created_at timestamptz not null default now(),
  unique(company_id,user_id,work_date,reminder_slot),
  foreign key(company_id,user_id) references public.company_members(company_id,user_id) on delete cascade
);
alter table public.attendance_reminder_deliveries enable row level security;
drop policy if exists attendance_reminder_deliveries_manager_read on public.attendance_reminder_deliveries;
create policy attendance_reminder_deliveries_manager_read on public.attendance_reminder_deliveries
for select to authenticated using (private.has_company_role(company_id, array['manager']::text[]));

create or replace function public.notify_attendance_work_tasks()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.notifications(company_id,recipient_user_id,notification_type,title,body,entity_id)
  select t.company_id, t.assigned_to, 'task', 'تم إسناد مهمة جديدة إليك', t.title, t.id
  from public.company_tasks t
  where t.company_id = new.company_id
    and t.assigned_to = new.user_id
    and t.status <> 'done'
    and t.created_by is distinct from new.user_id
    and not exists (
      select 1 from public.notifications n
      where n.company_id=t.company_id and n.recipient_user_id=t.assigned_to
        and n.notification_type='task' and n.entity_id=t.id
    );
  return new;
end;
$$;
drop trigger if exists attendance_notify_pending_tasks on public.attendance_records;
create trigger attendance_notify_pending_tasks
after insert on public.attendance_records
for each row execute function public.notify_attendance_work_tasks();

create or replace function public.notify_task_events()
returns trigger
language plpgsql
security definer
set search_path = 'public'
as $$
begin
  if tg_op='INSERT' then
    if new.assigned_to is not null and new.assigned_to <> new.created_by
      and exists (
        select 1 from public.attendance_records a
        where a.company_id=new.company_id and a.user_id=new.assigned_to
          and a.work_date=(now() at time zone 'Asia/Baghdad')::date
      )
      and not exists (
        select 1 from public.notifications n
        where n.company_id=new.company_id and n.recipient_user_id=new.assigned_to
          and n.notification_type='task' and n.entity_id=new.id
      ) then
      insert into public.notifications(company_id,recipient_user_id,notification_type,title,body,entity_id)
      values(new.company_id,new.assigned_to,'task','تم إسناد مهمة جديدة إليك',new.title,new.id);
    end if;
  elsif tg_op='UPDATE' then
    if new.status='done' and old.status is distinct from new.status and new.created_by <> auth.uid() then
      insert into public.notifications(company_id,recipient_user_id,notification_type,title,body,entity_id)
      values(new.company_id,new.created_by,'task','اكتمل تنفيذ المهمة',new.title,new.id);
    end if;
  end if;
  return new;
end;
$$;

create or replace function public.process_attendance_reminders()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_now timestamp := now() at time zone 'Asia/Baghdad';
  v_today date := (now() at time zone 'Asia/Baghdad')::date;
  v_minute time := date_trunc('minute', now() at time zone 'Asia/Baghdad')::time;
  v_count integer := 0;
  r record;
  v_slot text;
  v_is_return boolean;
  v_inserted uuid;
begin
  for r in
    select cm.company_id, cm.user_id, ss.start_time,
      exists (
        select 1 from public.leave_requests lr
        where lr.company_id=cm.company_id and lr.user_id=cm.user_id
          and lr.status='approved' and lr.end_date=v_today - 1
      ) as returning_from_leave,
      exists (
        select 1 from public.leave_requests lr
        where lr.company_id=cm.company_id and lr.user_id=cm.user_id
          and lr.status='approved' and lr.start_date <= v_today and lr.end_date >= v_today
      ) as on_leave
    from public.company_members cm
    join public.employee_shift_schedules ss
      on ss.company_id=cm.company_id and ss.user_id=cm.user_id
      and ss.branch_id is not distinct from cm.branch_id
    where cm.role in ('agent','supervisor')
      and ss.is_working_day
      and ss.day_of_week=extract(dow from v_today)::integer
      and ss.start_time is not null
      and v_minute in (
        (ss.start_time - interval '15 minutes')::time,
        ss.start_time,
        (ss.start_time + interval '15 minutes')::time
      )
      and not exists (
        select 1 from public.attendance_records a
        where a.company_id=cm.company_id and a.user_id=cm.user_id and a.work_date=v_today
      )
  loop
    if r.on_leave then continue; end if;
    v_is_return := r.returning_from_leave;
    if v_minute = (r.start_time - interval '15 minutes')::time then
      v_slot := case when v_is_return then 'return_before_shift' else 'before_shift' end;
    elsif v_minute = r.start_time then
      v_slot := case when v_is_return then 'return_shift_start' else 'shift_start' end;
    else
      v_slot := case when v_is_return then 'return_after_shift_start' else 'after_shift_start' end;
    end if;

    insert into public.attendance_reminder_deliveries(company_id,user_id,work_date,reminder_slot)
    values(r.company_id,r.user_id,v_today,v_slot)
    on conflict(company_id,user_id,work_date,reminder_slot) do nothing
    returning id into v_inserted;

    if v_inserted is not null then
      insert into public.notifications(company_id,recipient_user_id,notification_type,title,body,entity_id)
      values(
        r.company_id,r.user_id,'attendance_reminder',
        case when v_is_return then 'تذكير بالعودة من الإجازة' else 'تذكير ببصمة الدوام' end,
        case
          when v_is_return and v_slot like '%before_shift' then 'موعد عودتك للعمل اليوم. لا تنسَ تسجيل بصمة الحضور عند وصولك.'
          when v_is_return then 'أهلاً بعودتك من الإجازة. سجّل بصمة الحضور ضمن موقع العمل.'
          when v_slot='before_shift' then 'دوامك يبدأ بعد 15 دقيقة. لا تنسَ تسجيل بصمة الحضور.'
          when v_slot='shift_start' then 'بدأ وقت دوامك. سجّل بصمة الحضور الآن.'
          else 'لم نسجل بصمة حضورك بعد. إذا وصلت إلى العمل، سجّل البصمة.'
        end,
        v_inserted
      );
      v_count := v_count + 1;
    end if;
    v_inserted := null;
  end loop;
  return v_count;
end;
$$;

revoke all on function public.process_attendance_reminders() from public, anon, authenticated;
grant execute on function public.process_attendance_reminders() to postgres, service_role;

do $$
declare v_job bigint;
begin
  select jobid into v_job from cron.job where jobname='madarik-attendance-reminders';
  if v_job is not null then perform cron.unschedule(v_job); end if;
  perform cron.schedule('madarik-attendance-reminders','* * * * *','select public.process_attendance_reminders();');
end;
$$;

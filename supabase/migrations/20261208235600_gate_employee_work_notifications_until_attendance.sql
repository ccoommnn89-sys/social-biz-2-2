-- Gate employee work alerts until their first attendance punch of the day.
create or replace function public.notify_attendance_work_tasks()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- Release pending tasks assigned before the employee punched in.
  insert into public.notifications(company_id,recipient_user_id,notification_type,title,body,entity_id)
  select t.company_id,t.assigned_to,'task','تم إسناد مهمة جديدة إليك',t.title,t.id
  from public.company_tasks t
  where t.company_id=new.company_id and t.assigned_to=new.user_id
    and t.status <> 'done' and t.created_by is distinct from new.user_id
    and t.branch_id is not distinct from new.branch_id
    and not exists (select 1 from public.notifications n where n.company_id=t.company_id
      and n.recipient_user_id=t.assigned_to and n.notification_type='task' and n.entity_id=t.id);

  -- Release pending orders assigned before the employee punched in.
  insert into public.notifications(company_id,recipient_user_id,notification_type,title,body,entity_id)
  select o.company_id,o.assigned_to,'order','تم إسناد طلب جديد إليك','طلب رقم #'||o.order_number::text,o.id
  from public.orders o
  where o.company_id=new.company_id and o.assigned_to=new.user_id
    and o.status not in ('completed','cancelled')
    and o.created_by is distinct from new.user_id
    and o.branch_id is not distinct from new.branch_id
    and not exists (select 1 from public.notifications n where n.company_id=o.company_id
      and n.recipient_user_id=o.assigned_to and n.notification_type='order' and n.entity_id=o.id);

  -- Release pending support tickets assigned before the employee punched in.
  insert into public.notifications(company_id,recipient_user_id,notification_type,title,body,entity_id)
  select t.company_id,t.assigned_to,'system','تم إسناد تذكرة دعم إليك','تذكرة #'||t.ticket_number::text||' · '||t.subject,t.id
  from public.support_tickets t
  where t.company_id=new.company_id and t.assigned_to=new.user_id
    and t.status not in ('resolved','closed')
    and t.created_by is distinct from new.user_id
    and t.branch_id is not distinct from new.branch_id
    and not exists (select 1 from public.notifications n where n.company_id=t.company_id
      and n.recipient_user_id=t.assigned_to and n.notification_type='system' and n.entity_id=t.id);

  -- One catch-up alert for each conversation with a customer message received today.
  insert into public.notifications(company_id,recipient_user_id,notification_type,title,body,entity_id)
  select c.company_id,c.assigned_to,'message','رسالة زبون جديدة',
    coalesce(c.customer_name,'زبون')||': '||left(m.body,140),c.id
  from public.conversations c
  join lateral (
    select msg.body from public.messages msg
    where msg.company_id=c.company_id and msg.conversation_id=c.id
      and msg.sender_type='customer'
      and (msg.created_at at time zone 'Asia/Baghdad')::date=(now() at time zone 'Asia/Baghdad')::date
    order by msg.created_at desc limit 1
  ) m on true
  where c.company_id=new.company_id and c.assigned_to=new.user_id
    and c.branch_id is not distinct from new.branch_id
    and not exists (select 1 from public.notifications n where n.company_id=c.company_id
      and n.recipient_user_id=c.assigned_to and n.notification_type='message' and n.entity_id=c.id);
  return new;
end;
$$;

create or replace function public.notify_order_events()
returns trigger
language plpgsql
security definer
set search_path = 'public'
as $$
begin
  if tg_op='INSERT' then
    if new.assigned_to is not null and new.assigned_to <> new.created_by
      and (
        not exists(select 1 from public.company_members cm where cm.company_id=new.company_id and cm.user_id=new.assigned_to and cm.role='agent')
        or exists(select 1 from public.attendance_records a where a.company_id=new.company_id and a.user_id=new.assigned_to and a.work_date=(now() at time zone 'Asia/Baghdad')::date)
      ) then
      insert into public.notifications(company_id,recipient_user_id,notification_type,title,body,entity_id)
      values(new.company_id,new.assigned_to,'order','تم إسناد طلب جديد إليك','طلب رقم #'||new.order_number::text,new.id);
    end if;
  elsif tg_op='UPDATE' then
    if new.status='completed' and old.status is distinct from new.status and new.created_by <> auth.uid() then
      insert into public.notifications(company_id,recipient_user_id,notification_type,title,body,entity_id)
      values(new.company_id,new.created_by,'order','اكتمل الطلب','طلب رقم #'||new.order_number::text,new.id);
    end if;
  end if;
  return new;
end;
$$;

create or replace function public.notify_ticket_events()
returns trigger
language plpgsql
security definer
set search_path = 'public'
as $$
begin
  if tg_op='INSERT' then
    if new.assigned_to is not null and new.assigned_to <> new.created_by
      and (
        not exists(select 1 from public.company_members cm where cm.company_id=new.company_id and cm.user_id=new.assigned_to and cm.role='agent')
        or exists(select 1 from public.attendance_records a where a.company_id=new.company_id and a.user_id=new.assigned_to and a.work_date=(now() at time zone 'Asia/Baghdad')::date)
      ) then
      insert into public.notifications(company_id,recipient_user_id,notification_type,title,body,entity_id)
      values(new.company_id,new.assigned_to,'system','تم إسناد تذكرة دعم إليك','تذكرة #'||new.ticket_number::text||' · '||new.subject,new.id);
    end if;
  elsif tg_op='UPDATE' then
    if new.status in ('resolved','closed') and old.status is distinct from new.status and new.created_by <> auth.uid() then
      insert into public.notifications(company_id,recipient_user_id,notification_type,title,body,entity_id)
      values(new.company_id,new.created_by,'system','تم إغلاق تذكرة الدعم','تذكرة #'||new.ticket_number::text||' · '||new.subject,new.id);
    end if;
  end if;
  return new;
end;
$$;

create or replace function public.notify_inbound_messages()
returns trigger
language plpgsql
security definer
set search_path = 'public'
as $$
declare v_assigned uuid; v_customer text; v_member record;
begin
  if exists(select 1 from private.platform_company_restrictions where company_id=new.company_id and is_disabled) then return new; end if;
  if new.sender_type <> 'customer' then return new; end if;
  select c.assigned_to,c.customer_name into v_assigned,v_customer
  from public.conversations c where c.id=new.conversation_id and c.company_id=new.company_id;
  if v_assigned is not null then
    if exists(select 1 from public.company_members cm where cm.company_id=new.company_id and cm.user_id=v_assigned and cm.role='agent')
      and not exists(select 1 from public.attendance_records a where a.company_id=new.company_id and a.user_id=v_assigned and a.work_date=(now() at time zone 'Asia/Baghdad')::date) then
      return new;
    end if;
    insert into public.notifications(company_id,recipient_user_id,notification_type,title,body,entity_id)
    values(new.company_id,v_assigned,'message','رسالة زبون جديدة',coalesce(v_customer,'زبون')||': '||left(new.body,140),new.conversation_id);
  else
    for v_member in select user_id from public.company_members where company_id=new.company_id and role in ('manager','supervisor')
    loop
      insert into public.notifications(company_id,recipient_user_id,notification_type,title,body,entity_id)
      values(new.company_id,v_member.user_id,'message','رسالة جديدة بانتظار التوزيع',coalesce(v_customer,'زبون')||': '||left(new.body,140),new.conversation_id);
    end loop;
  end if;
  return new;
end;
$$;

create or replace function public.notify_internal_chat_message()
returns trigger
language plpgsql
security definer
set search_path = 'public', 'pg_temp'
as $$
declare sender_name text;
begin
  if exists(select 1 from public.company_members cm where cm.company_id=new.company_id and cm.user_id=new.recipient_id and cm.role='agent')
    and not exists(select 1 from public.attendance_records a where a.company_id=new.company_id and a.user_id=new.recipient_id and a.work_date=(now() at time zone 'Asia/Baghdad')::date) then
    return new;
  end if;
  select coalesce(nullif(btrim(display_name), ''), 'عضو الفريق')
    into sender_name from public.profiles where id = new.sender_id;
  insert into public.notifications(company_id, recipient_user_id, notification_type, title, body, entity_id)
  values (new.company_id,new.recipient_id,'message','رسالة جديدة من '||coalesce(sender_name,'عضو الفريق'),left(new.body,180),new.id);
  return new;
end;
$$;


-- Assign social channels, conversations, messages and content drafts to one company branch.
-- Existing records are preserved and attached to their current/default branch.
alter table public.channels add column if not exists branch_id uuid;
alter table public.conversations add column if not exists branch_id uuid;
alter table public.messages add column if not exists branch_id uuid;
alter table public.content_drafts add column if not exists branch_id uuid;

update public.channels ch set branch_id=coalesce(ch.branch_id,(select b.id from public.company_branches b where b.company_id=ch.company_id and b.is_default limit 1));
update public.conversations c set branch_id=coalesce(c.branch_id,(select ch.branch_id from public.channels ch where ch.id=c.channel_id and ch.company_id=c.company_id),(select cm.branch_id from public.company_members cm where cm.company_id=c.company_id and cm.user_id=c.assigned_to),(select cu.branch_id from public.customers cu where cu.id=c.customer_id and cu.company_id=c.company_id),(select b.id from public.company_branches b where b.company_id=c.company_id and b.is_default limit 1));
update public.messages m set branch_id=c.branch_id from public.conversations c where c.id=m.conversation_id and c.company_id=m.company_id and m.branch_id is null;
update public.content_drafts d set branch_id=coalesce(d.branch_id,(select cm.branch_id from public.company_members cm where cm.company_id=d.company_id and cm.user_id=d.created_by),(select b.id from public.company_branches b where b.company_id=d.company_id and b.is_default limit 1));

alter table public.channels alter column branch_id set not null;
alter table public.conversations alter column branch_id set not null;
alter table public.messages alter column branch_id set not null;
alter table public.content_drafts alter column branch_id set not null;

create index if not exists channels_company_branch_idx on public.channels(company_id,branch_id);
create index if not exists conversations_company_branch_last_message_idx on public.conversations(company_id,branch_id,last_message_at desc);
create index if not exists messages_company_branch_conversation_created_idx on public.messages(company_id,branch_id,conversation_id,created_at);
create index if not exists content_drafts_company_branch_created_idx on public.content_drafts(company_id,branch_id,created_at desc);
create unique index if not exists channels_id_company_branch_uidx on public.channels(id,company_id,branch_id);
create unique index if not exists conversations_id_company_branch_uidx on public.conversations(id,company_id,branch_id);

do $$ begin
 if not exists(select 1 from pg_constraint where conname='channels_company_branch_fk') then
  alter table public.channels add constraint channels_company_branch_fk foreign key(company_id,branch_id) references public.company_branches(company_id,id);
 end if;
 if not exists(select 1 from pg_constraint where conname='conversations_company_branch_fk') then
  alter table public.conversations add constraint conversations_company_branch_fk foreign key(company_id,branch_id) references public.company_branches(company_id,id);
 end if;
 if not exists(select 1 from pg_constraint where conname='messages_company_branch_fk') then
  alter table public.messages add constraint messages_company_branch_fk foreign key(company_id,branch_id) references public.company_branches(company_id,id);
 end if;
 if not exists(select 1 from pg_constraint where conname='content_drafts_company_branch_fk') then
  alter table public.content_drafts add constraint content_drafts_company_branch_fk foreign key(company_id,branch_id) references public.company_branches(company_id,id);
 end if;
 if not exists(select 1 from pg_constraint where conname='conversations_channel_branch_fk') then
  alter table public.conversations add constraint conversations_channel_branch_fk foreign key(channel_id,company_id,branch_id) references public.channels(id,company_id,branch_id);
 end if;
 if not exists(select 1 from pg_constraint where conname='messages_conversation_branch_fk') then
  alter table public.messages add constraint messages_conversation_branch_fk foreign key(conversation_id,company_id,branch_id) references public.conversations(id,company_id,branch_id);
 end if;
end $$;

create or replace function private.assign_social_branch()
returns trigger language plpgsql security definer set search_path to ''
as $function$
declare v_branch uuid;
begin
 if tg_table_name='channels' then
  if new.branch_id is null then
   select cm.branch_id into v_branch from public.company_members cm where cm.company_id=new.company_id and cm.user_id=(select auth.uid()) limit 1;
   if v_branch is null then select b.id into v_branch from public.company_branches b where b.company_id=new.company_id and b.is_default limit 1; end if;
   new.branch_id:=v_branch;
  end if;
 elsif tg_table_name='conversations' then
  if new.branch_id is null and new.channel_id is not null then select ch.branch_id into v_branch from public.channels ch where ch.id=new.channel_id and ch.company_id=new.company_id; end if;
  if v_branch is null and new.branch_id is null and new.assigned_to is not null then select cm.branch_id into v_branch from public.company_members cm where cm.company_id=new.company_id and cm.user_id=new.assigned_to; end if;
  if v_branch is null and new.branch_id is null and new.customer_id is not null then select cu.branch_id into v_branch from public.customers cu where cu.company_id=new.company_id and cu.id=new.customer_id; end if;
  if v_branch is null and new.branch_id is null then select cm.branch_id into v_branch from public.company_members cm where cm.company_id=new.company_id and cm.user_id=(select auth.uid()); end if;
  if v_branch is null and new.branch_id is null then select b.id into v_branch from public.company_branches b where b.company_id=new.company_id and b.is_default limit 1; end if;
  new.branch_id:=coalesce(new.branch_id,v_branch);
 elsif tg_table_name='messages' then
  if new.branch_id is null then select c.branch_id into v_branch from public.conversations c where c.id=new.conversation_id and c.company_id=new.company_id; new.branch_id:=v_branch; end if;
 elsif tg_table_name='content_drafts' then
  if new.branch_id is null then
   select cm.branch_id into v_branch from public.company_members cm where cm.company_id=new.company_id and cm.user_id=new.created_by;
   if v_branch is null then select b.id into v_branch from public.company_branches b where b.company_id=new.company_id and b.is_default limit 1; end if;
   new.branch_id:=v_branch;
  end if;
 end if;
 if new.branch_id is null then raise exception 'لم يتم تحديد فرع لهذا السجل'; end if;
 return new;
end;
$function$;

create or replace function private.enforce_social_branch_scope()
returns trigger language plpgsql security definer set search_path to ''
as $function$
declare v_branch uuid; v_role text; v_service boolean:=false;
begin
 if auth.uid() is null and (session_user='postgres' or coalesce(current_setting('request.jwt.claim.role',true),'')='service_role') then v_service:=true; end if;
 if not v_service and not private.can_access_company_branch(new.company_id,new.branch_id) then raise exception 'لا تملك صلاحية الوصول إلى بيانات هذا الفرع'; end if;
 if tg_table_name='conversations' then
  if new.channel_id is not null then
   select ch.branch_id into v_branch from public.channels ch where ch.id=new.channel_id and ch.company_id=new.company_id;
   if v_branch is distinct from new.branch_id then raise exception 'قناة التواصل لا تتبع الفرع المحدد'; end if;
  end if;
  if new.assigned_to is not null then
   select cm.branch_id into v_branch from public.company_members cm where cm.company_id=new.company_id and cm.user_id=new.assigned_to;
   if v_branch is distinct from new.branch_id then raise exception 'الموظف المسند إليه لا يتبع فرع المحادثة'; end if;
  end if;
  if new.customer_id is not null then
   select cu.branch_id into v_branch from public.customers cu where cu.company_id=new.company_id and cu.id=new.customer_id;
   if v_branch is distinct from new.branch_id then raise exception 'ملف الزبون لا يتبع فرع المحادثة'; end if;
  end if;
 elsif tg_table_name='messages' then
  select c.branch_id into v_branch from public.conversations c where c.id=new.conversation_id and c.company_id=new.company_id;
  if v_branch is distinct from new.branch_id then raise exception 'الرسالة يجب أن تتبع فرع المحادثة'; end if;
  if new.sender_user_id is not null then
   select cm.branch_id,cm.role into v_branch,v_role from public.company_members cm where cm.company_id=new.company_id and cm.user_id=new.sender_user_id;
   if v_role is distinct from 'manager' and v_branch is distinct from new.branch_id then raise exception 'مرسل الرسالة لا يتبع فرع المحادثة'; end if;
  end if;
 elsif tg_table_name='content_drafts' then
  select cm.branch_id,cm.role into v_branch,v_role from public.company_members cm where cm.company_id=new.company_id and cm.user_id=new.created_by;
  if v_role is distinct from 'manager' and v_branch is distinct from new.branch_id then raise exception 'كاتب المحتوى لا يتبع الفرع المحدد'; end if;
  if new.reviewer_id is not null then
   select cm.role into v_role from public.company_members cm where cm.company_id=new.company_id and cm.user_id=new.reviewer_id;
   if v_role is distinct from 'manager' then raise exception 'مراجعة المحتوى متاحة للمدير الرئيسي فقط'; end if;
  end if;
 end if;
 return new;
end;
$function$;

drop trigger if exists social_branch_10_assign on public.channels;
drop trigger if exists social_branch_20_guard on public.channels;
drop trigger if exists social_branch_10_assign on public.conversations;
drop trigger if exists social_branch_20_guard on public.conversations;
drop trigger if exists social_branch_10_assign on public.messages;
drop trigger if exists social_branch_20_guard on public.messages;
drop trigger if exists social_branch_10_assign on public.content_drafts;
drop trigger if exists social_branch_20_guard on public.content_drafts;
create trigger social_branch_10_assign before insert or update of company_id,branch_id on public.channels for each row execute function private.assign_social_branch();
create trigger social_branch_20_guard before insert or update on public.channels for each row execute function private.enforce_social_branch_scope();
create trigger social_branch_10_assign before insert or update of company_id,branch_id,channel_id,assigned_to,customer_id on public.conversations for each row execute function private.assign_social_branch();
create trigger social_branch_20_guard before insert or update on public.conversations for each row execute function private.enforce_social_branch_scope();
create trigger social_branch_10_assign before insert or update of company_id,branch_id,conversation_id on public.messages for each row execute function private.assign_social_branch();
create trigger social_branch_20_guard before insert or update on public.messages for each row execute function private.enforce_social_branch_scope();
create trigger social_branch_10_assign before insert or update of company_id,branch_id,created_by on public.content_drafts for each row execute function private.assign_social_branch();
create trigger social_branch_20_guard before insert or update on public.content_drafts for each row execute function private.enforce_social_branch_scope();

drop policy if exists channels_delete_manager on public.channels;
drop policy if exists channels_insert_manager on public.channels;
drop policy if exists channels_select_manager on public.channels;
drop policy if exists channels_update_manager on public.channels;
create policy channels_select_branch_scope on public.channels for select to authenticated using(private.can_access_company_branch(company_id,branch_id));
create policy channels_insert_manager on public.channels for insert to authenticated with check(private.has_company_role(company_id,array['manager']::text[]) and private.can_access_company_branch(company_id,branch_id));
create policy channels_update_manager on public.channels for update to authenticated using(private.has_company_role(company_id,array['manager']::text[])) with check(private.has_company_role(company_id,array['manager']::text[]) and private.can_access_company_branch(company_id,branch_id));
create policy channels_delete_manager on public.channels for delete to authenticated using(private.has_company_role(company_id,array['manager']::text[]));

drop policy if exists conversations_insert on public.conversations;
drop policy if exists conversations_select on public.conversations;
drop policy if exists conversations_update on public.conversations;
create policy conversations_insert_branch_scope on public.conversations for insert to authenticated with check(private.has_company_role(company_id,array['manager','supervisor']::text[]) and private.can_access_company_branch(company_id,branch_id));
create policy conversations_select_branch_scope on public.conversations for select to authenticated using(private.has_company_role(company_id,array['manager']::text[]) or (branch_id=private.current_company_branch_id(company_id) and private.has_company_role(company_id,array['supervisor']::text[])) or (branch_id=private.current_company_branch_id(company_id) and assigned_to=(select auth.uid()) and private.has_company_role(company_id,array['agent']::text[])));
create policy conversations_update_branch_scope on public.conversations for update to authenticated
using(private.has_company_role(company_id,array['manager']::text[]) or (branch_id=private.current_company_branch_id(company_id) and private.has_company_role(company_id,array['supervisor']::text[])) or (branch_id=private.current_company_branch_id(company_id) and assigned_to=(select auth.uid()) and private.has_company_role(company_id,array['agent']::text[])))
with check(private.can_access_company_branch(company_id,branch_id) and (private.has_company_role(company_id,array['manager','supervisor']::text[]) or (assigned_to=(select auth.uid()) and private.has_company_role(company_id,array['agent']::text[]))));

drop policy if exists messages_insert on public.messages;
drop policy if exists messages_select on public.messages;
create policy messages_select_branch_scope on public.messages for select to authenticated using(private.has_company_role(company_id,array['manager']::text[]) or (branch_id=private.current_company_branch_id(company_id) and private.has_company_role(company_id,array['supervisor']::text[])) or (branch_id=private.current_company_branch_id(company_id) and private.is_assigned_conversation(conversation_id) and private.has_company_role(company_id,array['agent']::text[])));
create policy messages_insert_branch_scope on public.messages for insert to authenticated with check(sender_user_id=(select auth.uid()) and sender_type='agent' and (private.has_company_role(company_id,array['manager']::text[]) or (branch_id=private.current_company_branch_id(company_id) and private.has_company_role(company_id,array['supervisor']::text[])) or (branch_id=private.current_company_branch_id(company_id) and private.is_assigned_conversation(conversation_id) and private.has_company_role(company_id,array['agent']::text[]))));

drop policy if exists content_delete_manager on public.content_drafts;
drop policy if exists content_insert_editor on public.content_drafts;
drop policy if exists content_select_editor on public.content_drafts;
drop policy if exists content_update_scope on public.content_drafts;
create policy content_delete_manager on public.content_drafts for delete to authenticated using(private.has_company_role(company_id,array['manager']::text[]));
create policy content_select_branch_scope on public.content_drafts for select to authenticated using(private.has_company_role(company_id,array['manager']::text[]) or (branch_id=private.current_company_branch_id(company_id) and private.has_company_role(company_id,array['supervisor']::text[])));
create policy content_insert_branch_scope on public.content_drafts for insert to authenticated with check(created_by=(select auth.uid()) and status='draft' and (private.has_company_role(company_id,array['manager']::text[]) or (branch_id=private.current_company_branch_id(company_id) and private.has_company_role(company_id,array['supervisor']::text[]))));
create policy content_update_branch_scope on public.content_drafts for update to authenticated
using(private.has_company_role(company_id,array['manager']::text[]) or (created_by=(select auth.uid()) and branch_id=private.current_company_branch_id(company_id) and status='draft' and private.has_company_role(company_id,array['supervisor']::text[])))
with check(private.has_company_role(company_id,array['manager']::text[]) or (created_by=(select auth.uid()) and branch_id=private.current_company_branch_id(company_id) and status in ('draft','pending_review') and private.has_company_role(company_id,array['supervisor']::text[])));

create or replace function private.claim_conversation(target_conversation uuid)
returns boolean language plpgsql security definer set search_path to ''
as $function$
declare affected integer;
begin
 update public.conversations c set assigned_to=(select auth.uid()),status='human',updated_at=now()
 where c.id=target_conversation and c.assigned_to is null and c.status in ('waiting','ai')
 and exists(select 1 from public.company_members cm where cm.company_id=c.company_id and cm.user_id=(select auth.uid()) and cm.role='agent' and cm.branch_id=c.branch_id);
 get diagnostics affected=row_count;
 return affected>0;
end;
$function$;

create or replace function private.assign_new_conversation_to_on_duty_agent()
returns trigger language plpgsql security definer set search_path to ''
as $function$
declare local_now timestamp:=timezone('Asia/Baghdad',now()); chosen_user uuid;
begin
 if new.assigned_to is not null or new.status<>'waiting' then return new; end if;
 select cm.user_id into chosen_user from public.company_members cm
 join public.shifts s on s.company_id=cm.company_id and s.user_id=cm.user_id
 where cm.company_id=new.company_id and cm.branch_id=new.branch_id and cm.role='agent'
 and s.is_active=true and s.weekday=extract(dow from local_now)::int
 and local_now::time>=s.starts_at and local_now::time<s.ends_at
 order by (select count(*) from public.conversations c where c.company_id=new.company_id and c.branch_id=new.branch_id and c.assigned_to=cm.user_id and c.status in ('human','waiting')),s.starts_at limit 1;
 if chosen_user is not null then update public.conversations set assigned_to=chosen_user,status='human',updated_at=now() where id=new.id; end if;
 return new;
end;
$function$;

create or replace function private.reassign_off_shift_conversations()
returns integer language plpgsql security definer set search_path to ''
as $function$
declare local_now timestamp:=timezone('Asia/Baghdad',now()); item record; chosen_user uuid; changed integer:=0;
begin
 for item in select c.id,c.company_id,c.branch_id,c.assigned_to from public.conversations c
 where c.status in ('human','waiting') and (c.assigned_to is null or not exists(
  select 1 from public.shifts s where s.company_id=c.company_id and s.user_id=c.assigned_to and s.is_active=true
  and s.weekday=extract(dow from local_now)::int and local_now::time>=s.starts_at and local_now::time<s.ends_at
 )) for update skip locked
 loop
  select cm.user_id into chosen_user from public.company_members cm
  join public.shifts s on s.company_id=cm.company_id and s.user_id=cm.user_id
  where cm.company_id=item.company_id and cm.branch_id=item.branch_id and cm.role='agent'
  and (item.assigned_to is null or cm.user_id<>item.assigned_to) and s.is_active=true
  and s.weekday=extract(dow from local_now)::int and local_now::time>=s.starts_at and local_now::time<s.ends_at
  order by (select count(*) from public.conversations c2 where c2.company_id=item.company_id and c2.branch_id=item.branch_id and c2.assigned_to=cm.user_id and c2.status in ('human','waiting')),s.starts_at limit 1;
  if chosen_user is null then
   if item.assigned_to is not null or (select status from public.conversations where id=item.id)<>'waiting' then update public.conversations set assigned_to=null,status='waiting',updated_at=now() where id=item.id; changed:=changed+1; end if;
  else update public.conversations set assigned_to=chosen_user,status='human',updated_at=now() where id=item.id; changed:=changed+1;
  end if;
 end loop;
 return changed;
end;
$function$;

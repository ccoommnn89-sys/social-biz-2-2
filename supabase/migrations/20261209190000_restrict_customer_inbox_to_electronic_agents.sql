-- Restrict customer inbox access to managers, supervisors and electronic agents.
-- Onsite agents are excluded from UI, row access, assignment, claiming and attachments.
-- Managers and supervisors retain their existing access regardless of employee_type.

-- Conversations: only electronic agents may see assigned conversations.
drop policy if exists conversations_select_branch_scope on public.conversations;
create policy conversations_select_branch_scope on public.conversations
for select to authenticated
using (
  private.has_company_role(company_id, array['manager']::text[])
  or (
    branch_id = private.current_company_branch_id(company_id)
    and private.has_company_role(company_id, array['supervisor']::text[])
  )
  or (
    branch_id = private.current_company_branch_id(company_id)
    and assigned_to = (select auth.uid())
    and private.has_company_role(company_id, array['agent']::text[])
    and exists (
      select 1 from public.company_members cm
      where cm.company_id = conversations.company_id
        and cm.user_id = (select auth.uid())
        and cm.employee_type = 'electronic'
    )
  )
);

-- Conversation updates also gate the agent path; UPDATE needs a matching SELECT path.
drop policy if exists conversations_update_branch_scope on public.conversations;
create policy conversations_update_branch_scope on public.conversations
for update to authenticated
using (
  private.has_company_role(company_id, array['manager']::text[])
  or (
    branch_id = private.current_company_branch_id(company_id)
    and private.has_company_role(company_id, array['supervisor']::text[])
  )
  or (
    branch_id = private.current_company_branch_id(company_id)
    and assigned_to = (select auth.uid())
    and private.has_company_role(company_id, array['agent']::text[])
    and exists (
      select 1 from public.company_members cm
      where cm.company_id = conversations.company_id
        and cm.user_id = (select auth.uid())
        and cm.employee_type = 'electronic'
    )
  )
)
with check (
  private.can_access_company_branch(company_id, branch_id)
  and (
    private.has_company_role(company_id, array['manager','supervisor']::text[])
    or (
      assigned_to = (select auth.uid())
      and private.has_company_role(company_id, array['agent']::text[])
      and exists (
        select 1 from public.company_members cm
        where cm.company_id = conversations.company_id
          and cm.user_id = (select auth.uid())
          and cm.employee_type = 'electronic'
      )
    )
  )
);

-- Messages: manager and supervisor access unchanged; agents must be electronic and assigned.
drop policy if exists messages_select_branch_scope on public.messages;
create policy messages_select_branch_scope on public.messages
for select to authenticated
using (
  private.has_company_role(company_id, array['manager']::text[])
  or (
    branch_id = private.current_company_branch_id(company_id)
    and private.has_company_role(company_id, array['supervisor']::text[])
  )
  or (
    branch_id = private.current_company_branch_id(company_id)
    and private.is_assigned_conversation(conversation_id)
    and private.has_company_role(company_id, array['agent']::text[])
    and exists (
      select 1 from public.company_members cm
      where cm.company_id = messages.company_id
        and cm.user_id = (select auth.uid())
        and cm.employee_type = 'electronic'
    )
  )
);

drop policy if exists messages_insert_branch_scope on public.messages;
create policy messages_insert_branch_scope on public.messages
for insert to authenticated
with check (
  sender_user_id = (select auth.uid())
  and sender_type = 'agent'
  and (
    private.has_company_role(company_id, array['manager']::text[])
    or (
      branch_id = private.current_company_branch_id(company_id)
      and private.has_company_role(company_id, array['supervisor']::text[])
    )
    or (
      branch_id = private.current_company_branch_id(company_id)
      and private.is_assigned_conversation(conversation_id)
      and private.has_company_role(company_id, array['agent']::text[])
      and exists (
        select 1 from public.company_members cm
        where cm.company_id = messages.company_id
          and cm.user_id = (select auth.uid())
          and cm.employee_type = 'electronic'
      )
    )
  )
);

-- Private attachment read/upload policies use the same role + assignment boundary.
drop policy if exists inbox_attachments_member_select on storage.objects;
create policy inbox_attachments_member_select on storage.objects
for select to authenticated
using (
  bucket_id = 'inbox-attachments'
  and exists (
    select 1 from public.conversations c
    where c.id = (storage.foldername(objects.name))[2]::uuid
      and c.company_id = (storage.foldername(objects.name))[1]::uuid
      and (
        private.has_company_role(c.company_id, array['manager']::text[])
        or (
          c.branch_id = private.current_company_branch_id(c.company_id)
          and private.has_company_role(c.company_id, array['supervisor']::text[])
        )
        or (
          c.branch_id = private.current_company_branch_id(c.company_id)
          and c.assigned_to = (select auth.uid())
          and private.has_company_role(c.company_id, array['agent']::text[])
          and exists (
            select 1 from public.company_members cm
            where cm.company_id = c.company_id
              and cm.user_id = (select auth.uid())
              and cm.employee_type = 'electronic'
          )
        )
      )
  )
);

drop policy if exists inbox_attachments_member_insert on storage.objects;
create policy inbox_attachments_member_insert on storage.objects
for insert to authenticated
with check (
  bucket_id = 'inbox-attachments'
  and exists (
    select 1 from public.conversations c
    where c.id = (storage.foldername(objects.name))[2]::uuid
      and c.company_id = (storage.foldername(objects.name))[1]::uuid
      and (
        private.has_company_role(c.company_id, array['manager']::text[])
        or (
          c.branch_id = private.current_company_branch_id(c.company_id)
          and private.has_company_role(c.company_id, array['supervisor']::text[])
        )
        or (
          c.branch_id = private.current_company_branch_id(c.company_id)
          and c.assigned_to = (select auth.uid())
          and private.has_company_role(c.company_id, array['agent']::text[])
          and exists (
            select 1 from public.company_members cm
            where cm.company_id = c.company_id
              and cm.user_id = (select auth.uid())
              and cm.employee_type = 'electronic'
          )
        )
      )
  )
);

-- Claiming an unassigned customer conversation is exclusive to electronic agents.
create or replace function private.claim_conversation(target_conversation uuid)
returns boolean
language plpgsql
security definer
set search_path to ''
as $function$
declare affected integer;
begin
  update public.conversations c
  set assigned_to = (select auth.uid()), status = 'human', updated_at = now()
  where c.id = target_conversation
    and c.assigned_to is null
    and c.status in ('waiting','ai')
    and exists (
      select 1 from public.company_members cm
      where cm.company_id = c.company_id
        and cm.user_id = (select auth.uid())
        and cm.role = 'agent'
        and cm.employee_type = 'electronic'
        and cm.branch_id = c.branch_id
    );
  get diagnostics affected = row_count;
  return affected > 0;
end;
$function$;

-- New conversations are never auto-assigned to onsite agents.
create or replace function private.assign_new_conversation_to_on_duty_agent()
returns trigger
language plpgsql
security definer
set search_path to ''
as $function$
declare
  local_now timestamp := timezone('Asia/Baghdad', now());
  chosen_user uuid;
begin
  if new.assigned_to is not null or new.status <> 'waiting' then
    return new;
  end if;

  select cm.user_id into chosen_user
  from public.company_members cm
  join public.shifts s
    on s.company_id = cm.company_id and s.user_id = cm.user_id
  where cm.company_id = new.company_id
    and cm.branch_id = new.branch_id
    and cm.role = 'agent'
    and cm.employee_type = 'electronic'
    and s.is_active = true
    and s.weekday = extract(dow from local_now)::int
    and local_now::time >= s.starts_at
    and local_now::time < s.ends_at
  order by (
    select count(*) from public.conversations c
    where c.company_id = new.company_id
      and c.branch_id = new.branch_id
      and c.assigned_to = cm.user_id
      and c.status in ('human','waiting')
  ), s.starts_at
  limit 1;

  if chosen_user is not null then
    update public.conversations
    set assigned_to = chosen_user, status = 'human', updated_at = now()
    where id = new.id;
  end if;
  return new;
end;
$function$;

-- Reassign existing onsite-agent conversations safely. If no electronic agent is
-- currently on duty, leave the conversation unassigned and waiting (never delete it).
create or replace function private.reassign_off_shift_conversations()
returns integer
language plpgsql
security definer
set search_path to ''
as $function$
declare
  local_now timestamp := timezone('Asia/Baghdad', now());
  item record;
  chosen_user uuid;
  changed integer := 0;
begin
  for item in
    select c.id, c.company_id, c.branch_id, c.assigned_to
    from public.conversations c
    where c.status in ('human','waiting')
      and (
        c.assigned_to is null
        or not exists (
          select 1 from public.company_members cm
          where cm.company_id = c.company_id
            and cm.user_id = c.assigned_to
            and cm.role = 'agent'
            and cm.employee_type = 'electronic'
        )
        or not exists (
          select 1 from public.shifts s
          where s.company_id = c.company_id
            and s.user_id = c.assigned_to
            and s.is_active = true
            and s.weekday = extract(dow from local_now)::int
            and local_now::time >= s.starts_at
            and local_now::time < s.ends_at
        )
      )
    for update skip locked
  loop
    select cm.user_id into chosen_user
    from public.company_members cm
    join public.shifts s
      on s.company_id = cm.company_id and s.user_id = cm.user_id
    where cm.company_id = item.company_id
      and cm.branch_id = item.branch_id
      and cm.role = 'agent'
      and cm.employee_type = 'electronic'
      and (item.assigned_to is null or cm.user_id <> item.assigned_to)
      and s.is_active = true
      and s.weekday = extract(dow from local_now)::int
      and local_now::time >= s.starts_at
      and local_now::time < s.ends_at
    order by (
      select count(*) from public.conversations c2
      where c2.company_id = item.company_id
        and c2.branch_id = item.branch_id
        and c2.assigned_to = cm.user_id
        and c2.status in ('human','waiting')
    ), s.starts_at
    limit 1;

    if chosen_user is null then
      if item.assigned_to is not null
        or (select c.status from public.conversations c where c.id = item.id) <> 'waiting'
      then
        update public.conversations
        set assigned_to = null, status = 'waiting', updated_at = now()
        where id = item.id;
        changed := changed + 1;
      end if;
    else
      update public.conversations
      set assigned_to = chosen_user, status = 'human', updated_at = now()
      where id = item.id;
      changed := changed + 1;
    end if;
  end loop;
  return changed;
end;
$function$;

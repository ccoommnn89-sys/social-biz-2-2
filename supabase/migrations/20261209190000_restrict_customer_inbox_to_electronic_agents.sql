-- Restrict customer inbox access to managers, supervisors and electronic agents.
-- Onsite agents are excluded at the database layer, including private attachments.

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

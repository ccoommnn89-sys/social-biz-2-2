-- Route remaining company-scoped direct-membership policies through the central access guard.
alter policy "members read own surprise checks" on public.attendance_surprise_checks
using ((recipient_id=(select auth.uid()) and private.has_company_role(company_id))
  or private.has_company_role(company_id,array['manager']::text[]));
alter policy company_group_messages_read_members on public.company_group_messages using (private.has_company_role(company_id));
alter policy company_group_messages_send_members on public.company_group_messages
with check (sender_id=(select auth.uid()) and private.has_company_role(company_id));
alter policy internal_chat_mark_received on public.internal_chat_messages
using (recipient_id=(select auth.uid()) and private.has_company_role(company_id))
with check (recipient_id=(select auth.uid()) and private.has_company_role(company_id));
alter policy internal_chat_read_participant on public.internal_chat_messages
using ((sender_id=(select auth.uid()) or recipient_id=(select auth.uid())) and private.has_company_role(company_id));
alter policy internal_chat_send_manager_pair on public.internal_chat_messages
with check (
 sender_id=(select auth.uid()) and private.has_company_role(company_id)
 and exists(select 1 from public.company_members sender
   join public.company_members recipient on recipient.company_id=sender.company_id
   where sender.company_id=internal_chat_messages.company_id
     and sender.user_id=(select auth.uid()) and recipient.user_id=internal_chat_messages.recipient_id
     and (sender.role='manager' or recipient.role='manager'))
);
alter policy leave_requests_insert_own on public.leave_requests
with check (user_id=(select auth.uid()) and private.has_company_role(company_id)
  and status='pending' and reviewed_by is null and reviewed_at is null);
alter policy profiles_select_scope on public.profiles
using (id=(select auth.uid()) or exists(
 select 1 from public.company_members mine
 join public.company_members teammate on teammate.company_id=mine.company_id
 where mine.user_id=(select auth.uid()) and mine.role=any(array['manager','supervisor']::text[])
   and teammate.user_id=profiles.id
   and private.has_company_role(mine.company_id,array['manager','supervisor']::text[])
));

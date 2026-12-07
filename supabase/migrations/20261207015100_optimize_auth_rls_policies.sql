-- Evaluate auth.uid() once per statement in frequently used RLS predicates.
drop policy if exists attendance_records_read on public.attendance_records;
create policy attendance_records_read on public.attendance_records
for select to authenticated
using (
  user_id = (select auth.uid())
  or private.has_company_role(company_id, array['manager','supervisor']::text[])
);

drop policy if exists "members read own surprise checks" on public.attendance_surprise_checks;
create policy "members read own surprise checks" on public.attendance_surprise_checks
for select to authenticated
using (
  recipient_id = (select auth.uid())
  or exists (
    select 1 from public.company_members cm
    where cm.company_id = attendance_surprise_checks.company_id
      and cm.user_id = (select auth.uid())
      and cm.role = 'manager'
  )
);

drop policy if exists restaurant_order_quotes_company_read on public.restaurant_order_quotes;
create policy restaurant_order_quotes_company_read on public.restaurant_order_quotes
for select to authenticated
using (
  private.has_company_role(company_id, array['manager','supervisor']::text[])
  or exists (
    select 1 from public.conversations c
    where c.id = restaurant_order_quotes.conversation_id
      and c.company_id = restaurant_order_quotes.company_id
      and c.assigned_to = (select auth.uid())
      and private.has_company_role(c.company_id, array['agent']::text[])
  )
);

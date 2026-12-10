-- Keep the database guard aligned with the two-step leave workflow.
-- Supervisors recommend first; only managers can make the final decision.
create or replace function private.guard_leave_request_review()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.company_id is distinct from old.company_id
    or new.user_id is distinct from old.user_id
    or new.branch_id is distinct from old.branch_id
    or new.start_date is distinct from old.start_date
    or new.end_date is distinct from old.end_date
    or new.leave_type is distinct from old.leave_type
    or new.reason is distinct from old.reason
    or new.created_at is distinct from old.created_at then
    raise exception 'لا يمكن تعديل تفاصيل طلب الإجازة بعد إرساله';
  end if;

  if old.status = 'pending' and new.status = 'pending_manager' then
    if not private.has_company_role(old.company_id, array['supervisor']::text[])
      or new.supervisor_reviewed_by is distinct from auth.uid()
      or new.supervisor_reviewed_at is null
      or new.supervisor_recommendation is null
      or new.manager_decision_by is distinct from old.manager_decision_by
      or new.manager_decision_at is distinct from old.manager_decision_at
      or new.reviewed_by is distinct from old.reviewed_by
      or new.reviewed_at is distinct from old.reviewed_at then
      raise exception 'غير مخول لرفع توصية المشرف على طلب الإجازة';
    end if;
    return new;
  end if;

  if old.status = 'pending_manager' and new.status in ('approved', 'rejected') then
    if not private.has_company_role(old.company_id, array['manager']::text[])
      or new.manager_decision_by is distinct from auth.uid()
      or new.manager_decision_at is null
      or new.supervisor_recommendation is distinct from old.supervisor_recommendation
      or new.supervisor_reviewed_by is distinct from old.supervisor_reviewed_by
      or new.supervisor_reviewed_at is distinct from old.supervisor_reviewed_at
      or new.reviewed_by is distinct from old.reviewed_by
      or new.reviewed_at is distinct from old.reviewed_at then
      raise exception 'غير مخول لاتخاذ القرار النهائي بشأن طلب الإجازة';
    end if;
    return new;
  end if;

  raise exception 'انتقال حالة طلب الإجازة غير مسموح';
end;
$$;

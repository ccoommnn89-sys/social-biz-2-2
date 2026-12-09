-- Notify the affected employee whenever management records a deduction or penalty.
-- The trigger creates the notification atomically with the financial record.
create or replace function private.notify_employee_financial_record()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_kind text;
  v_body text;
begin
  if new.record_type not in ('deduction', 'penalty') then
    return new;
  end if;

  v_kind := case when new.record_type = 'deduction' then 'خصم' else 'عقوبة' end;
  v_body := 'تم تسجيل ' || v_kind || ' بمبلغ ' ||
    to_char(new.amount, 'FM999,999,999,990.00') || ' ' || coalesce(new.currency_code, 'IQD') ||
    E'\nالسبب: ' || coalesce(nullif(btrim(new.title), ''), 'غير محدد') ||
    case when new.notes is not null and btrim(new.notes) <> '' then E'\nملاحظات: ' || btrim(new.notes) else '' end ||
    case when new.period_month is not null then E'\nالشهر: ' || to_char(new.period_month, 'YYYY-MM') else '' end ||
    E'\nهذا السجل للتوثيق ولا يخصم تلقائياً من راتبك.';

  insert into public.notifications (company_id, recipient_user_id, notification_type, title, body, entity_id)
  values (new.company_id, new.employee_user_id, 'financial', 'تم تسجيل ' || v_kind || ' عليك', v_body, new.id);
  return new;
end;
$$;

drop trigger if exists employee_financial_record_notify_employee on public.employee_financial_records;
create trigger employee_financial_record_notify_employee
after insert on public.employee_financial_records
for each row
when (new.record_type in ('deduction', 'penalty'))
execute function private.notify_employee_financial_record();

revoke all on function private.notify_employee_financial_record() from public, anon, authenticated;

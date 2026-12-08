create or replace function private.enforce_company_branch_pricing()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'UPDATE' and new.is_default is distinct from old.is_default then
    raise exception 'لا يمكن تغيير هوية الفرع الرئيسي بعد إنشاء الشركة';
  end if;
  if new.is_default then
    if exists (
      select 1 from public.company_branches b
      where b.company_id = new.company_id
        and b.is_default = true
        and b.id is distinct from new.id
    ) then
      raise exception 'يوجد فرع رئيسي واحد فقط لكل شركة';
    end if;
    new.monthly_fee_iqd := 0;
  else
    new.monthly_fee_iqd := 5000;
  end if;
  return new;
end;
$$;
revoke all on function private.enforce_company_branch_pricing() from public, anon, authenticated;
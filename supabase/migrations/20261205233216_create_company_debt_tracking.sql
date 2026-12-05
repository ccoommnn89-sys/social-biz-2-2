create table public.company_debts (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  party_name text not null check (char_length(trim(party_name)) between 2 and 140),
  party_phone text,
  direction text not null check (direction in ('receivable','payable')),
  total_amount numeric(14,2) not null check (total_amount > 0),
  paid_amount numeric(14,2) not null default 0 check (paid_amount >= 0 and paid_amount <= total_amount),
  currency_code text not null check (currency_code in ('IQD','USD')),
  due_date date,
  notes text,
  created_by uuid not null references auth.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, company_id)
);
create index company_debts_company_created_idx on public.company_debts(company_id, created_at desc);
create index company_debts_company_party_idx on public.company_debts(company_id, party_name);

create table public.company_debt_payments (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  debt_id uuid not null,
  amount numeric(14,2) not null check (amount > 0),
  payment_date date not null default (now() at time zone 'Asia/Baghdad')::date,
  note text,
  created_by uuid not null references auth.users(id),
  created_at timestamptz not null default now(),
  constraint company_debt_payments_debt_company_fk
    foreign key (debt_id, company_id) references public.company_debts(id, company_id) on delete restrict
);
create index company_debt_payments_company_debt_date_idx on public.company_debt_payments(company_id, debt_id, payment_date desc);

alter table public.company_debts enable row level security;
alter table public.company_debt_payments enable row level security;

create policy company_debts_read_team on public.company_debts
for select to authenticated
using (private.has_company_role(company_id, array['manager','supervisor']));
create policy company_debt_payments_read_team on public.company_debt_payments
for select to authenticated
using (private.has_company_role(company_id, array['manager','supervisor']));

revoke all on public.company_debts, public.company_debt_payments from anon, public;
grant select on public.company_debts, public.company_debt_payments to authenticated;

create or replace function public.create_company_debt(
  p_company_id uuid, p_party_name text, p_party_phone text, p_direction text,
  p_total_amount numeric, p_currency_code text, p_due_date date default null, p_notes text default null
) returns uuid
language plpgsql security definer set search_path = ''
as $$
declare v_id uuid;
begin
  if auth.uid() is null or not private.has_company_role(p_company_id, array['manager','supervisor']) then
    raise exception 'غير مخول لإضافة ذمم لهذه الشركة';
  end if;
  if p_party_name is null or char_length(trim(p_party_name)) < 2 or char_length(trim(p_party_name)) > 140 then
    raise exception 'اسم الطرف غير صحيح';
  end if;
  if p_direction not in ('receivable','payable') or p_currency_code not in ('IQD','USD')
     or p_total_amount is null or p_total_amount <= 0 or p_total_amount > 1000000000000 then
    raise exception 'بيانات الذمة غير صحيحة';
  end if;
  if char_length(coalesce(p_party_phone,'')) > 40 or char_length(coalesce(p_notes,'')) > 1000 then
    raise exception 'بيانات الاتصال أو الملاحظات طويلة جداً';
  end if;
  insert into public.company_debts(company_id, party_name, party_phone, direction, total_amount, currency_code, due_date, notes, created_by)
  values(p_company_id, trim(p_party_name), nullif(trim(coalesce(p_party_phone,'')),''), p_direction,
    p_total_amount, p_currency_code, p_due_date, nullif(trim(coalesce(p_notes,'')),''), auth.uid())
  returning id into v_id;
  return v_id;
end;
$$;

create or replace function public.record_company_debt_payment(
  p_company_id uuid, p_debt_id uuid, p_amount numeric, p_payment_date date default null, p_note text default null
) returns numeric
language plpgsql security definer set search_path = ''
as $$
declare v_debt public.company_debts%rowtype;
begin
  if auth.uid() is null or not private.has_company_role(p_company_id, array['manager','supervisor']) then
    raise exception 'غير مخول لتسجيل تسديد الذمم';
  end if;
  if p_amount is null or p_amount <= 0 or p_amount > 1000000000000 or char_length(coalesce(p_note,'')) > 500 then
    raise exception 'بيانات التسديد غير صحيحة';
  end if;
  select * into v_debt from public.company_debts
  where id = p_debt_id and company_id = p_company_id
  for update;
  if not found then raise exception 'الذمة غير موجودة'; end if;
  if v_debt.paid_amount + p_amount > v_debt.total_amount then
    raise exception 'مبلغ التسديد أكبر من المبلغ المتبقي';
  end if;
  insert into public.company_debt_payments(company_id, debt_id, amount, payment_date, note, created_by)
  values(p_company_id, p_debt_id, p_amount,
    coalesce(p_payment_date, (now() at time zone 'Asia/Baghdad')::date),
    nullif(trim(coalesce(p_note,'')),''), auth.uid());
  update public.company_debts
  set paid_amount = paid_amount + p_amount, updated_at = now()
  where id = p_debt_id and company_id = p_company_id;
  return v_debt.paid_amount + p_amount;
end;
$$;

revoke all on function public.create_company_debt(uuid,text,text,text,numeric,text,date,text) from public, anon;
revoke all on function public.record_company_debt_payment(uuid,uuid,numeric,date,text) from public, anon;
grant execute on function public.create_company_debt(uuid,text,text,text,numeric,text,date,text) to authenticated;
grant execute on function public.record_company_debt_payment(uuid,uuid,numeric,date,text) to authenticated;

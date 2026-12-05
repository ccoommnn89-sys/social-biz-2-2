-- SOCIAL BIZ IQ 2: loyalty and finance foundation for the command center
create table if not exists public.customer_loyalty_accounts (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  customer_id uuid not null references public.customers(id) on delete restrict,
  points_balance integer not null default 0 check (points_balance >= 0),
  lifetime_points integer not null default 0 check (lifetime_points >= 0),
  tier text not null default 'standard' check (tier in ('standard','silver','gold','platinum')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(company_id, customer_id)
);
create index if not exists customer_loyalty_accounts_company_idx on public.customer_loyalty_accounts(company_id, updated_at desc);

create table if not exists public.customer_loyalty_transactions (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  customer_id uuid not null references public.customers(id) on delete restrict,
  points_delta integer not null check (points_delta <> 0),
  transaction_type text not null check (transaction_type in ('earned','redeemed','adjustment')),
  note text,
  created_by uuid not null references auth.users(id),
  created_at timestamptz not null default now()
);
create index if not exists customer_loyalty_transactions_customer_idx on public.customer_loyalty_transactions(company_id, customer_id, created_at desc);

create table if not exists public.company_financial_transactions (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  kind text not null check (kind in ('income','expense')),
  amount numeric(14,2) not null check (amount > 0),
  currency_code text not null check (currency_code in ('IQD','USD')),
  category text not null check (char_length(trim(category)) between 2 and 80),
  description text,
  transaction_date date not null default (now() at time zone 'Asia/Baghdad')::date,
  created_by uuid not null references auth.users(id),
  created_at timestamptz not null default now()
);
create index if not exists company_financial_transactions_date_idx on public.company_financial_transactions(company_id, transaction_date desc);

alter table public.customer_loyalty_accounts enable row level security;
alter table public.customer_loyalty_transactions enable row level security;
alter table public.company_financial_transactions enable row level security;

drop policy if exists loyalty_accounts_read_team on public.customer_loyalty_accounts;
create policy loyalty_accounts_read_team on public.customer_loyalty_accounts
for select to authenticated
using (private.has_company_role(company_id, array['manager','supervisor']));

drop policy if exists loyalty_transactions_read_team on public.customer_loyalty_transactions;
create policy loyalty_transactions_read_team on public.customer_loyalty_transactions
for select to authenticated
using (private.has_company_role(company_id, array['manager','supervisor']));

drop policy if exists finance_read_manager on public.company_financial_transactions;
create policy finance_read_manager on public.company_financial_transactions
for select to authenticated
using (private.has_company_role(company_id, array['manager']));

revoke all on public.customer_loyalty_accounts from anon, public;
revoke all on public.customer_loyalty_transactions from anon, public;
revoke all on public.company_financial_transactions from anon, public;
grant select on public.customer_loyalty_accounts, public.customer_loyalty_transactions, public.company_financial_transactions to authenticated;

create or replace function public.manage_customer_loyalty(
  p_company_id uuid, p_customer_id uuid, p_points_delta integer, p_note text default null
) returns integer
language plpgsql security definer set search_path = ''
as $$
declare v_balance integer; v_lifetime integer; v_type text;
begin
  if auth.uid() is null or not private.has_company_role(p_company_id, array['manager','supervisor']) then
    raise exception 'غير مخول لإدارة نقاط الولاء';
  end if;
  if p_points_delta is null or p_points_delta = 0 or abs(p_points_delta) > 100000 then
    raise exception 'عدد النقاط غير صحيح';
  end if;
  if not exists(select 1 from public.customers c where c.id=p_customer_id and c.company_id=p_company_id) then
    raise exception 'الزبون غير موجود ضمن هذه الشركة';
  end if;
  insert into public.customer_loyalty_accounts(company_id, customer_id)
  values(p_company_id, p_customer_id) on conflict(company_id, customer_id) do nothing;
  select points_balance, lifetime_points into v_balance, v_lifetime
  from public.customer_loyalty_accounts
  where company_id=p_company_id and customer_id=p_customer_id for update;
  if v_balance + p_points_delta < 0 then raise exception 'رصيد النقاط غير كافٍ'; end if;
  v_type := case when p_points_delta > 0 then 'earned' else 'redeemed' end;
  v_balance := v_balance + p_points_delta;
  v_lifetime := v_lifetime + greatest(p_points_delta, 0);
  update public.customer_loyalty_accounts
  set points_balance=v_balance, lifetime_points=v_lifetime,
      tier=case when v_lifetime >= 5000 then 'platinum' when v_lifetime >= 2000 then 'gold'
                when v_lifetime >= 500 then 'silver' else 'standard' end,
      updated_at=now()
  where company_id=p_company_id and customer_id=p_customer_id;
  insert into public.customer_loyalty_transactions(company_id, customer_id, points_delta, transaction_type, note, created_by)
  values(p_company_id, p_customer_id, p_points_delta, v_type, nullif(left(trim(coalesce(p_note,'')),300),''), auth.uid());
  return v_balance;
end;
$$;

create or replace function public.create_company_financial_transaction(
  p_company_id uuid, p_kind text, p_amount numeric, p_currency_code text,
  p_category text, p_description text default null, p_transaction_date date default null
) returns uuid
language plpgsql security definer set search_path = ''
as $$
declare v_id uuid;
begin
  if auth.uid() is null or not private.has_company_role(p_company_id, array['manager']) then
    raise exception 'إدارة الحسابات المالية متاحة للمدير فقط';
  end if;
  if p_kind not in ('income','expense') or p_currency_code not in ('IQD','USD')
     or p_amount is null or p_amount <= 0 or p_amount > 1000000000000 then
    raise exception 'بيانات الحركة المالية غير صحيحة';
  end if;
  if p_category is null or char_length(trim(p_category)) < 2 or char_length(trim(p_category)) > 80 then
    raise exception 'اكتب تصنيفاً صحيحاً للحركة';
  end if;
  if char_length(coalesce(p_description,'')) > 500 then raise exception 'الوصف طويل جداً'; end if;
  insert into public.company_financial_transactions(company_id,kind,amount,currency_code,category,description,transaction_date,created_by)
  values(p_company_id,p_kind,p_amount,p_currency_code,trim(p_category),nullif(trim(coalesce(p_description,'')),''),coalesce(p_transaction_date,(now() at time zone 'Asia/Baghdad')::date),auth.uid())
  returning id into v_id;
  return v_id;
end;
$$;

revoke all on function public.manage_customer_loyalty(uuid,uuid,integer,text) from public, anon;
revoke all on function public.create_company_financial_transaction(uuid,text,numeric,text,text,text,date) from public, anon;
grant execute on function public.manage_customer_loyalty(uuid,uuid,integer,text) to authenticated;
grant execute on function public.create_company_financial_transaction(uuid,text,numeric,text,text,text,date) to authenticated;

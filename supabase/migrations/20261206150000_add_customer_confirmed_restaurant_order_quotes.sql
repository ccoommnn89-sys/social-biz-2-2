-- Customer-reviewed restaurant order quotes with idempotent kitchen dispatch.
create table if not exists public.restaurant_order_quotes (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  conversation_id uuid not null references public.conversations(id) on delete cascade,
  token_hash text not null unique,
  customer_name text not null,
  customer_phone text,
  currency_code text not null default 'IQD' check (currency_code in ('IQD','USD')),
  items_snapshot jsonb not null check (jsonb_typeof(items_snapshot) = 'array' and jsonb_array_length(items_snapshot) between 1 and 50),
  total_amount numeric(14,2) not null check (total_amount >= 0),
  status text not null default 'pending_customer' check (status in ('pending_customer','confirmed','sent_to_kitchen','cancelled','expired')),
  expires_at timestamptz not null default (now() + interval '24 hours'),
  confirmed_at timestamptz,
  order_id uuid unique references public.orders(id) on delete set null,
  created_by uuid not null references auth.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists restaurant_order_quotes_company_conversation_idx
on public.restaurant_order_quotes(company_id,conversation_id,created_at desc);
alter table public.restaurant_order_quotes enable row level security;
revoke all on public.restaurant_order_quotes from anon,authenticated;
grant select on public.restaurant_order_quotes to authenticated;
drop policy if exists restaurant_order_quotes_company_read on public.restaurant_order_quotes;
create policy restaurant_order_quotes_company_read on public.restaurant_order_quotes for select to authenticated
using (
 private.has_company_role(company_id,array['manager','supervisor']::text[])
 or exists(select 1 from public.conversations c where c.id=restaurant_order_quotes.conversation_id
   and c.company_id=restaurant_order_quotes.company_id and c.assigned_to=auth.uid()
   and private.has_company_role(company_id,array['agent']::text[]))
);

create or replace function public.create_restaurant_order_quote(p_company_id uuid,p_conversation_id uuid,p_items jsonb)
returns jsonb language plpgsql security definer set search_path=''
as $$
declare
 v_item jsonb; v_menu public.restaurant_menu_items%rowtype; v_snapshot jsonb:='[]'::jsonb;
 v_total numeric(14,2):=0; v_currency text:=null; v_name text; v_phone text;
 v_token text; v_quote_id uuid; v_assigned uuid;
begin
 if auth.uid() is null or not private.has_company_role(p_company_id,array['manager','supervisor','agent']::text[]) then raise exception 'غير مخول لإنشاء عرض طلب لهذه الشركة'; end if;
 if not exists(select 1 from public.company_business_units where company_id=p_company_id and category_code='food_restaurants') then raise exception 'ميزة قائمة الطعام مخصصة لنشاط المطاعم'; end if;
 select c.assigned_to,c.customer_name,cu.phone into v_assigned,v_name,v_phone
 from public.conversations c left join public.customers cu on cu.id=c.customer_id and cu.company_id=p_company_id
 where c.id=p_conversation_id and c.company_id=p_company_id for update of c;
 if not found then raise exception 'المحادثة غير موجودة ضمن هذه الشركة'; end if;
 if private.has_company_role(p_company_id,array['agent']::text[]) and not private.has_company_role(p_company_id,array['manager','supervisor']::text[]) and v_assigned is distinct from auth.uid() then raise exception 'يمكن للموظف إنشاء عرض للمحادثات المسندة إليه فقط'; end if;
 if p_items is null or jsonb_typeof(p_items)<>'array' or jsonb_array_length(p_items)<1 or jsonb_array_length(p_items)>50 then raise exception 'أضف وجبة واحدة على الأقل'; end if;
 for v_item in select value from jsonb_array_elements(p_items) loop
  if coalesce(v_item->>'item_id','')='' then raise exception 'إحدى الوجبات غير محددة'; end if;
  if coalesce((v_item->>'quantity')::numeric,0)<=0 or (v_item->>'quantity')::numeric>1000 then raise exception 'كمية الوجبة غير صحيحة'; end if;
  select * into v_menu from public.restaurant_menu_items where id=(v_item->>'item_id')::uuid and company_id=p_company_id and is_available=true for share;
  if not found then raise exception 'إحدى الوجبات غير متاحة حالياً'; end if;
  if v_currency is null then v_currency:=v_menu.currency_code; elsif v_currency<>v_menu.currency_code then raise exception 'لا يمكن جمع عملتين مختلفتين في عرض واحد'; end if;
  v_snapshot:=v_snapshot||jsonb_build_array(jsonb_build_object('item_id',v_menu.id,'name',v_menu.name,'unit_price',v_menu.price,'quantity',(v_item->>'quantity')::numeric,'line_total',v_menu.price*(v_item->>'quantity')::numeric));
  v_total:=v_total+v_menu.price*(v_item->>'quantity')::numeric;
 end loop;
 update public.restaurant_order_quotes set status='cancelled',updated_at=now()
 where company_id=p_company_id and conversation_id=p_conversation_id and status in ('pending_customer','confirmed');
 v_token:=replace(gen_random_uuid()::text,'-','')||replace(gen_random_uuid()::text,'-','');
 insert into public.restaurant_order_quotes(company_id,conversation_id,token_hash,customer_name,customer_phone,currency_code,items_snapshot,total_amount,created_by)
 values(p_company_id,p_conversation_id,encode(extensions.digest(convert_to(v_token,'UTF8'),'sha256'),'hex'),coalesce(nullif(trim(v_name),''),'زبون'),v_phone,coalesce(v_currency,'IQD'),v_snapshot,v_total,auth.uid())
 returning id into v_quote_id;
 return jsonb_build_object('quote_id',v_quote_id,'token',v_token,'total_amount',v_total,'currency_code',coalesce(v_currency,'IQD'),'customer_phone',v_phone);
end; $$;

create or replace function public.dispatch_confirmed_restaurant_quote(p_quote_id uuid)
returns uuid language plpgsql security definer set search_path=''
as $$
declare
 v_quote public.restaurant_order_quotes%rowtype; v_order_id uuid; v_item jsonb;
 v_assigned uuid; v_customer_id uuid;
begin
 select * into v_quote from public.restaurant_order_quotes where id=p_quote_id for update;
 if not found or auth.uid() is null or not private.has_company_role(v_quote.company_id,array['manager','supervisor','agent']::text[]) then
  raise exception 'عرض الطلب غير موجود أو لا تملك الصلاحية';
 end if;
 select assigned_to,customer_id into v_assigned,v_customer_id
 from public.conversations where id=v_quote.conversation_id and company_id=v_quote.company_id;
 if private.has_company_role(v_quote.company_id,array['agent']::text[])
   and not private.has_company_role(v_quote.company_id,array['manager','supervisor']::text[])
   and v_assigned is distinct from auth.uid() then
  raise exception 'يمكن للموظف إرسال طلب المحادثة المسندة إليه فقط';
 end if;
 if v_quote.order_id is not null then return v_quote.order_id; end if;
 if v_quote.status<>'confirmed' then raise exception 'لا يمكن إرسال الطلب للمطبخ قبل تأكيد الزبون'; end if;
 insert into public.orders(company_id,customer_id,customer_name,customer_phone,currency_code,total_amount,notes,created_by,status,kitchen_status)
 values(v_quote.company_id,v_customer_id,v_quote.customer_name,v_quote.customer_phone,v_quote.currency_code,v_quote.total_amount,
  'طلب مؤكد من محادثة رقم '||left(v_quote.conversation_id::text,8),auth.uid(),'processing','preparing')
 returning id into v_order_id;
 for v_item in select value from jsonb_array_elements(v_quote.items_snapshot) loop
  -- line_total is generated by Postgres from unit_price * quantity.
  insert into public.order_items(company_id,order_id,product_name,unit_price,quantity)
  values(v_quote.company_id,v_order_id,v_item->>'name',(v_item->>'unit_price')::numeric,
   (v_item->>'quantity')::numeric);
 end loop;
 update public.restaurant_order_quotes set order_id=v_order_id,status='sent_to_kitchen',updated_at=now() where id=v_quote.id;
 return v_order_id;
end; $$;
revoke all on function public.create_restaurant_order_quote(uuid,uuid,jsonb) from public,anon;
grant execute on function public.create_restaurant_order_quote(uuid,uuid,jsonb) to authenticated;
revoke all on function public.dispatch_confirmed_restaurant_quote(uuid) from public,anon;
grant execute on function public.dispatch_confirmed_restaurant_quote(uuid) to authenticated;

create or replace function public.cancel_restaurant_order_quote(p_quote_id uuid)
returns boolean language plpgsql security definer set search_path=''
as $$
declare v_quote public.restaurant_order_quotes%rowtype; v_assigned uuid;
begin
 select * into v_quote from public.restaurant_order_quotes where id=p_quote_id for update;
 if not found or auth.uid() is null or not private.has_company_role(v_quote.company_id,array['manager','supervisor','agent']::text[]) then
  raise exception 'عرض الطلب غير موجود أو لا تملك الصلاحية';
 end if;
 select assigned_to into v_assigned from public.conversations where id=v_quote.conversation_id and company_id=v_quote.company_id;
 if private.has_company_role(v_quote.company_id,array['agent']::text[])
  and not private.has_company_role(v_quote.company_id,array['manager','supervisor']::text[])
  and v_assigned is distinct from auth.uid() then
  raise exception 'يمكن للموظف إلغاء عروض المحادثات المسندة إليه فقط';
 end if;
 if v_quote.status='cancelled' then return true; end if;
 if v_quote.status not in ('pending_customer','confirmed') then
  raise exception 'لا يمكن إلغاء عرض وصل للمطبخ؛ استخدم إلغاء الطلب من قسم الطلبات';
 end if;
 update public.restaurant_order_quotes set status='cancelled',updated_at=now() where id=v_quote.id;
 return true;
end; $$;
revoke all on function public.cancel_restaurant_order_quote(uuid) from public,anon;
grant execute on function public.cancel_restaurant_order_quote(uuid) to authenticated;

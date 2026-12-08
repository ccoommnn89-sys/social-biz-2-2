-- MADARIK purchase receipts and moving-average inventory cost foundation.
alter table public.products add column if not exists average_cost numeric(14,4) check (average_cost is null or average_cost >= 0);
alter table public.product_variants add column if not exists average_cost numeric(14,4) check (average_cost is null or average_cost >= 0);
alter table public.order_items add column if not exists unit_cost numeric(14,4) check (unit_cost is null or unit_cost >= 0);
alter table public.inventory_movements add column if not exists unit_cost numeric(14,4), add column if not exists purchase_item_id uuid;
create table if not exists public.company_purchase_receipts (
 id uuid primary key default gen_random_uuid(), company_id uuid not null references public.companies(id) on delete cascade,
 supplier_name text not null check(char_length(btrim(supplier_name)) between 2 and 160), invoice_number text,
 currency_code text not null check(currency_code in ('IQD','USD')),
 purchase_date date not null default (now() at time zone 'Asia/Baghdad')::date,
 total_amount numeric(14,2) not null default 0 check(total_amount>=0), notes text,
 created_by uuid not null references auth.users(id), created_at timestamptz not null default now(),
 unique(id,company_id), check(invoice_number is null or char_length(invoice_number)<=100),
 check(notes is null or char_length(notes)<=1000)
);
create table if not exists public.company_purchase_items (
 id uuid primary key default gen_random_uuid(), company_id uuid not null references public.companies(id) on delete cascade,
 receipt_id uuid not null, product_id uuid not null, variant_id uuid,
 quantity numeric(14,3) not null check(quantity>0 and quantity<=1000000),
 unit_cost numeric(14,4) not null check(unit_cost>=0 and unit_cost<=1000000000),
 line_total numeric(14,2) generated always as (round(quantity*unit_cost,2)) stored,
 created_at timestamptz not null default now(),
 constraint company_purchase_items_receipt_company_fk foreign key(receipt_id,company_id) references public.company_purchase_receipts(id,company_id) on delete restrict,
 constraint company_purchase_items_product_company_fk foreign key(product_id,company_id) references public.products(id,company_id) on delete restrict,
 constraint company_purchase_items_variant_company_fk foreign key(variant_id,company_id) references public.product_variants(id,company_id) on delete restrict
);
create index if not exists company_purchase_receipts_company_date_idx on public.company_purchase_receipts(company_id,purchase_date desc,created_at desc);
create index if not exists company_purchase_items_receipt_idx on public.company_purchase_items(company_id,receipt_id);
create index if not exists company_purchase_items_product_idx on public.company_purchase_items(company_id,product_id,created_at desc);
alter table public.inventory_movements add constraint inventory_movements_purchase_item_id_fkey foreign key(purchase_item_id) references public.company_purchase_items(id) on delete restrict;
alter table public.company_purchase_receipts enable row level security;
alter table public.company_purchase_items enable row level security;
revoke all on public.company_purchase_receipts,public.company_purchase_items from public,anon,authenticated;
grant select on public.company_purchase_receipts,public.company_purchase_items to authenticated;
create policy company_purchase_receipts_read_manager on public.company_purchase_receipts for select to authenticated using(private.has_company_role(company_id,array['manager']::text[]));
create policy company_purchase_items_read_manager on public.company_purchase_items for select to authenticated using(private.has_company_role(company_id,array['manager']::text[]));
create or replace function public.capture_order_item_cost() returns trigger language plpgsql set search_path='' as $$
begin
 if new.product_id is null then new.unit_cost:=null; return new; end if;
 if new.variant_id is not null then
  select pv.average_cost into new.unit_cost from public.product_variants pv where pv.id=new.variant_id and pv.product_id=new.product_id and pv.company_id=new.company_id;
 else
  select p.average_cost into new.unit_cost from public.products p where p.id=new.product_id and p.company_id=new.company_id;
 end if;
 return new;
end; $$;
drop trigger if exists order_items_capture_cost on public.order_items;
create trigger order_items_capture_cost before insert on public.order_items for each row execute function public.capture_order_item_cost();
create or replace function public.record_company_purchase(
 p_company_id uuid,p_supplier_name text,p_invoice_number text,p_currency_code text,p_purchase_date date,p_notes text,p_items jsonb
) returns uuid language plpgsql security definer set search_path='' as $$
declare
 v_receipt_id uuid; v_item jsonb; v_product_id uuid; v_variant_id uuid; v_quantity numeric(14,3); v_unit_cost numeric(14,4);
 v_old_stock numeric; v_old_cost numeric; v_new_stock numeric; v_new_cost numeric(14,4); v_product_currency text;
 v_purchase_item_id uuid; v_total numeric(14,2):=0;
begin
 if auth.uid() is null or not private.has_company_role(p_company_id,array['manager']::text[]) then raise exception 'تسجيل المشتريات متاح لمدير الشركة فقط'; end if;
 if p_supplier_name is null or char_length(btrim(p_supplier_name))<2 or char_length(btrim(p_supplier_name))>160 then raise exception 'اسم المجهز يجب أن يكون بين حرفين و160 حرفاً'; end if;
 if p_invoice_number is not null and char_length(p_invoice_number)>100 then raise exception 'رقم الفاتورة أطول من المسموح'; end if;
 if p_currency_code is null or p_currency_code not in ('IQD','USD') then raise exception 'عملة الشراء غير مدعومة'; end if;
 if p_notes is not null and char_length(p_notes)>1000 then raise exception 'ملاحظات الشراء أطول من المسموح'; end if;
 if p_items is null or jsonb_typeof(p_items)<>'array' or jsonb_array_length(p_items)<1 or jsonb_array_length(p_items)>50 then raise exception 'أضف منتجاً واحداً على الأقل وبحد أقصى 50 صنفاً'; end if;
 insert into public.company_purchase_receipts(company_id,supplier_name,invoice_number,currency_code,purchase_date,notes,created_by)
 values(p_company_id,btrim(p_supplier_name),nullif(btrim(coalesce(p_invoice_number,'')),''),p_currency_code,coalesce(p_purchase_date,(now() at time zone 'Asia/Baghdad')::date),nullif(btrim(coalesce(p_notes,'')),''),auth.uid()) returning id into v_receipt_id;
 for v_item in select value from jsonb_array_elements(p_items) loop
  begin
   v_product_id:=nullif(v_item->>'product_id','')::uuid; v_variant_id:=nullif(v_item->>'variant_id','')::uuid;
   v_quantity:=(v_item->>'quantity')::numeric; v_unit_cost:=(v_item->>'unit_cost')::numeric;
  exception when others then raise exception 'بيانات أحد أصناف الشراء غير صحيحة'; end;
  if v_product_id is null or v_quantity is null or v_quantity<=0 or v_quantity>1000000 or v_unit_cost is null or v_unit_cost<0 or v_unit_cost>1000000000 then raise exception 'تحقق من المنتج والكمية وتكلفة الوحدة'; end if;
  select p.currency_code into v_product_currency from public.products p where p.id=v_product_id and p.company_id=p_company_id for update;
  if not found then raise exception 'أحد المنتجات غير موجود ضمن هذه الشركة'; end if;
  if v_product_currency<>p_currency_code then raise exception 'عملة الشراء يجب أن تطابق عملة المنتج'; end if;
  if v_variant_id is not null then
   select pv.stock_quantity,pv.average_cost into v_old_stock,v_old_cost from public.product_variants pv where pv.id=v_variant_id and pv.product_id=v_product_id and pv.company_id=p_company_id for update;
   if not found then raise exception 'أحد متغيرات المنتج غير موجود'; end if;
   v_new_stock:=coalesce(v_old_stock,0)+v_quantity;
   v_new_cost:=case when v_old_cost is null or coalesce(v_old_stock,0)=0 then v_unit_cost else round(((coalesce(v_old_stock,0)*v_old_cost)+(v_quantity*v_unit_cost))/v_new_stock,4) end;
   update public.product_variants set stock_quantity=v_new_stock,average_cost=v_new_cost,updated_at=now() where id=v_variant_id and company_id=p_company_id;
  else
   select p.stock_quantity,p.average_cost into v_old_stock,v_old_cost from public.products p where p.id=v_product_id and p.company_id=p_company_id for update;
   v_new_stock:=coalesce(v_old_stock,0)+v_quantity;
   v_new_cost:=case when v_old_cost is null or coalesce(v_old_stock,0)=0 then v_unit_cost else round(((coalesce(v_old_stock,0)*v_old_cost)+(v_quantity*v_unit_cost))/v_new_stock,4) end;
   update public.products set stock_quantity=v_new_stock,average_cost=v_new_cost,updated_at=now() where id=v_product_id and company_id=p_company_id;
  end if;
  insert into public.company_purchase_items(company_id,receipt_id,product_id,variant_id,quantity,unit_cost) values(p_company_id,v_receipt_id,v_product_id,v_variant_id,v_quantity,v_unit_cost) returning id into v_purchase_item_id;
  insert into public.inventory_movements(company_id,product_id,variant_id,purchase_item_id,quantity_delta,unit_cost,reason,created_by) values(p_company_id,v_product_id,v_variant_id,v_purchase_item_id,v_quantity,v_unit_cost,'purchase_receipt',auth.uid());
  v_total:=v_total+round(v_quantity*v_unit_cost,2);
 end loop;
 update public.company_purchase_receipts set total_amount=v_total where id=v_receipt_id and company_id=p_company_id;
 return v_receipt_id;
end; $$;
revoke all on function public.record_company_purchase(uuid,text,text,text,date,text,jsonb) from public,anon;
grant execute on function public.record_company_purchase(uuid,text,text,text,date,text,jsonb) to authenticated;

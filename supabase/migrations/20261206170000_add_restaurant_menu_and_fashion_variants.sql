-- Restaurant menu catalog and fashion product variants.
create unique index if not exists products_id_company_id_uidx on public.products(id,company_id);

create table if not exists public.restaurant_menu_categories (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 2 and 80),
  sort_order integer not null default 0,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  unique(id,company_id)
);
create index if not exists restaurant_menu_categories_company_idx on public.restaurant_menu_categories(company_id,sort_order);

create table if not exists public.restaurant_menu_items (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  category_id uuid,
  name text not null check (char_length(btrim(name)) between 2 and 140),
  description text not null default '',
  price numeric(12,2) not null default 0 check (price>=0),
  currency_code text not null default 'IQD' check(currency_code in ('IQD','USD')),
  is_available boolean not null default true,
  prep_minutes integer check(prep_minutes is null or prep_minutes between 0 and 600),
  service_modes text[] not null default array['takeaway','delivery']::text[],
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key(category_id,company_id) references public.restaurant_menu_categories(id,company_id) on delete set null (category_id)
);
create index if not exists restaurant_menu_items_company_idx on public.restaurant_menu_items(company_id,is_available,sort_order);

create table if not exists public.product_variants (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  product_id uuid not null,
  sku text,
  barcode text,
  size_label text,
  color_label text,
  price numeric(12,2) not null default 0 check(price>=0),
  stock_quantity numeric(12,2) not null default 0 check(stock_quantity>=0),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key(product_id,company_id) references public.products(id,company_id) on delete cascade,
  check (nullif(btrim(coalesce(size_label,'')),'') is not null or nullif(btrim(coalesce(color_label,'')),'') is not null or nullif(btrim(coalesce(sku,'')),'') is not null)
);
create index if not exists product_variants_product_idx on public.product_variants(company_id,product_id);
create unique index if not exists product_variants_company_sku_uidx on public.product_variants(company_id,sku) where sku is not null and btrim(sku)<>'';
create unique index if not exists product_variants_company_barcode_uidx on public.product_variants(company_id,barcode) where barcode is not null and btrim(barcode)<>'';

alter table public.restaurant_menu_categories enable row level security;
alter table public.restaurant_menu_items enable row level security;
alter table public.product_variants enable row level security;
drop policy if exists restaurant_menu_categories_read on public.restaurant_menu_categories;
create policy restaurant_menu_categories_read on public.restaurant_menu_categories for select to authenticated using (private.has_company_role(company_id));
drop policy if exists restaurant_menu_categories_manage on public.restaurant_menu_categories;
create policy restaurant_menu_categories_manage on public.restaurant_menu_categories for all to authenticated using (private.has_company_role(company_id,array['manager','supervisor']::text[])) with check (private.has_company_role(company_id,array['manager','supervisor']::text[]));
drop policy if exists restaurant_menu_items_read on public.restaurant_menu_items;
create policy restaurant_menu_items_read on public.restaurant_menu_items for select to authenticated using (private.has_company_role(company_id));
drop policy if exists restaurant_menu_items_manage on public.restaurant_menu_items;
create policy restaurant_menu_items_manage on public.restaurant_menu_items for all to authenticated using (private.has_company_role(company_id,array['manager','supervisor']::text[])) with check (private.has_company_role(company_id,array['manager','supervisor']::text[]));
drop policy if exists product_variants_read on public.product_variants;
create policy product_variants_read on public.product_variants for select to authenticated using (private.has_company_role(company_id));
drop policy if exists product_variants_manage on public.product_variants;
create policy product_variants_manage on public.product_variants for all to authenticated using (private.has_company_role(company_id,array['manager','supervisor']::text[])) with check (private.has_company_role(company_id,array['manager','supervisor']::text[]));
grant select,insert,update,delete on public.restaurant_menu_categories,public.restaurant_menu_items,public.product_variants to authenticated;

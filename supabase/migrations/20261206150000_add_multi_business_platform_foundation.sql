-- BIZORA multi-business foundation: activity taxonomy, company business units,
-- branch registry, module configuration, and category-aware workspace creation.

create table if not exists public.business_category_catalog (
  code text primary key,
  label_ar text not null,
  label_en text not null,
  subtypes text[] not null default '{}',
  default_modules text[] not null default '{}',
  sort_order integer not null default 0,
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

insert into public.business_category_catalog (code,label_ar,label_en,subtypes,default_modules,sort_order) values
('food_restaurants','المطاعم والأغذية','Restaurants & Food',array['مطعم','وجبات سريعة','كافيه','مقهى','مخبز','حلويات','عصائر ومثلجات','مطبخ سحابي','تموين وتجهيز مناسبات'],array['dashboard','customers','orders','menu','kitchen','inventory','sales','finance','employees','attendance','team_chat','reports','debts','inbox','branches'],1),
('grocery_retail','الأغذية والتجزئة','Grocery & Retail',array['بقالة','سوبر ماركت','ميني ماركت','مواد غذائية','مياه ومشروبات'],array['dashboard','customers','products','inventory','orders','sales','finance','employees','attendance','team_chat','reports','debts','inbox','branches'],2),
('fashion','الأزياء والموضة','Fashion & Apparel',array['ملابس','أحذية','حقائب','أقمشة','إكسسوارات','ملابس أطفال','خياطة وتفصيل'],array['dashboard','customers','products','inventory','orders','sales','finance','employees','attendance','team_chat','reports','debts','inbox','branches'],3),
('beauty','الجمال والعناية الشخصية','Beauty & Personal Care',array['مستحضرات تجميل','عطور','صالون','حلاقة','عناية بالبشرة','مركز تجميل'],array['dashboard','customers','products','inventory','appointments','bookings','sales','finance','employees','attendance','team_chat','reports','debts','inbox','branches'],4),
('electronics','الإلكترونيات والاتصالات','Electronics & Telecom',array['موبايلات','حاسبات','أجهزة كهربائية','إكسسوارات تقنية','اتصالات','صيانة أجهزة'],array['dashboard','customers','products','inventory','orders','repairs','sales','finance','employees','attendance','team_chat','reports','debts','inbox','branches'],5),
('home_furniture','المنزل والأثاث','Home & Furniture',array['أثاث','مفروشات','أدوات منزلية','ديكور','إنارة','مطابخ وتجهيزات'],array['dashboard','customers','products','inventory','orders','sales','finance','employees','attendance','team_chat','reports','debts','inbox','branches'],6),
('healthcare','الصحة والرعاية','Healthcare',array['صيدلية','عيادة','مختبر','مركز أسنان','بصريات','علاج وتأهيل','خدمات بيطرية'],array['dashboard','customers','appointments','bookings','products','inventory','sales','finance','employees','attendance','team_chat','reports','debts','branches'],7),
('automotive','السيارات والنقل','Automotive & Transport',array['معرض سيارات','قطع غيار','زيوت','إطارات','ورشة صيانة','غسيل سيارات','تأجير سيارات'],array['dashboard','customers','products','inventory','orders','repairs','bookings','sales','finance','employees','attendance','team_chat','reports','debts','inbox','branches'],8),
('construction','البناء والمقاولات','Construction',array['مواد بناء','أدوات صحية','أدوات كهربائية','مقاولات','تشطيبات','صيانة منزلية'],array['dashboard','customers','products','inventory','projects','tasks','orders','sales','finance','employees','attendance','team_chat','reports','debts','branches'],9),
('education','التعليم والتدريب','Education & Training',array['مدرسة','معهد','مركز تدريب','دورات'],array['dashboard','customers','students','courses','appointments','payments','finance','employees','attendance','team_chat','reports','debts','branches'],10),
('sports_entertainment','الرياضة والترفيه','Sports & Entertainment',array['نادي رياضي','جيم','ملعب','مركز ترفيه','ألعاب'],array['dashboard','customers','memberships','bookings','appointments','payments','finance','employees','attendance','team_chat','reports','debts','branches'],11),
('hospitality_tourism','السياحة والضيافة','Hospitality & Tourism',array['فندق','شقق فندقية','مكتب سفر وسياحة','حجوزات'],array['dashboard','customers','bookings','reservations','rooms','payments','finance','employees','attendance','team_chat','reports','debts','inbox','branches'],12),
('daily_services','الخدمات اليومية','Everyday Services',array['مغسلة ملابس','تنظيف','تصوير','طباعة','دعاية وإعلان','تنظيم مناسبات','توصيل'],array['dashboard','customers','service_requests','bookings','appointments','tasks','sales','finance','employees','attendance','team_chat','reports','debts','inbox','branches'],13),
('ecommerce_wholesale','التجارة الإلكترونية والبيع بالجملة','E-commerce & Wholesale',array['متجر إلكتروني','بيع عبر السوشيال','موزع','وكيل','تجارة جملة'],array['dashboard','customers','products','inventory','orders','sales','finance','employees','attendance','team_chat','reports','debts','inbox','content','branches'],14),
('real_estate','العقارات','Real Estate',array['مكتب عقاري','تسويق عقاري','بيع عقارات','تأجير عقارات','إدارة عقارات'],array['dashboard','customers','properties','listings','appointments','deals','finance','employees','tasks','team_chat','reports','debts','inbox','branches'],15),
('professional_services','الخدمات المهنية والشركات','Professional Services',array['مكتب محاسبة','استشارات','وكالة تسويق','شركة تقنية','خدمات أعمال'],array['dashboard','customers','leads','projects','tasks','invoices','finance','employees','attendance','team_chat','reports','debts','inbox','branches'],16),
('other','نشاط آخر','Other Business',array['نشاط عام'],array['dashboard','customers','orders','sales','finance','employees','attendance','tasks','team_chat','reports','debts','inbox','branches'],17)
on conflict (code) do update set label_ar=excluded.label_ar,label_en=excluded.label_en,
subtypes=excluded.subtypes,default_modules=excluded.default_modules,sort_order=excluded.sort_order,is_active=true;

create table if not exists public.company_business_units (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  category_code text not null references public.business_category_catalog(code),
  subtype text,
  custom_activity_name text,
  is_primary boolean not null default false,
  settings jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint company_business_units_custom_name_check check (
    category_code <> 'other' or custom_activity_name is null or char_length(btrim(custom_activity_name)) between 2 and 120
  )
);
create index if not exists company_business_units_company_idx on public.company_business_units(company_id);
create unique index if not exists company_business_units_one_primary_idx on public.company_business_units(company_id) where is_primary;

create table if not exists public.company_branches (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 2 and 120),
  branch_code text,
  address text,
  phone text,
  is_default boolean not null default false,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists company_branches_company_idx on public.company_branches(company_id);
create unique index if not exists company_branches_one_default_idx on public.company_branches(company_id) where is_default;
create unique index if not exists company_branches_code_idx on public.company_branches(company_id,branch_code) where branch_code is not null;

create table if not exists public.company_module_settings (
  company_id uuid not null references public.companies(id) on delete cascade,
  module_key text not null check (module_key ~ '^[a-z][a-z0-9_]{1,47}$'),
  enabled boolean not null default true,
  config jsonb not null default '{}'::jsonb,
  updated_by uuid references auth.users(id),
  updated_at timestamptz not null default now(),
  primary key(company_id,module_key)
);

alter table public.business_category_catalog enable row level security;
alter table public.company_business_units enable row level security;
alter table public.company_branches enable row level security;
alter table public.company_module_settings enable row level security;

create policy business_category_catalog_read on public.business_category_catalog for select to authenticated using (is_active);
create policy company_business_units_read on public.company_business_units for select to authenticated using (private.has_company_role(company_id));
create policy company_business_units_insert on public.company_business_units for insert to authenticated with check (private.has_company_role(company_id,array['manager']::text[]));
create policy company_business_units_update on public.company_business_units for update to authenticated using (private.has_company_role(company_id,array['manager']::text[])) with check (private.has_company_role(company_id,array['manager']::text[]));
create policy company_business_units_delete on public.company_business_units for delete to authenticated using (private.has_company_role(company_id,array['manager']::text[]));
create policy company_branches_read on public.company_branches for select to authenticated using (private.has_company_role(company_id));
create policy company_branches_insert on public.company_branches for insert to authenticated with check (private.has_company_role(company_id,array['manager']::text[]));
create policy company_branches_update on public.company_branches for update to authenticated using (private.has_company_role(company_id,array['manager']::text[])) with check (private.has_company_role(company_id,array['manager']::text[]));
create policy company_branches_delete on public.company_branches for delete to authenticated using (private.has_company_role(company_id,array['manager']::text[]));
create policy company_module_settings_read on public.company_module_settings for select to authenticated using (private.has_company_role(company_id));
create policy company_module_settings_insert on public.company_module_settings for insert to authenticated with check (private.has_company_role(company_id,array['manager']::text[]));
create policy company_module_settings_update on public.company_module_settings for update to authenticated using (private.has_company_role(company_id,array['manager']::text[])) with check (private.has_company_role(company_id,array['manager']::text[]));
create policy company_module_settings_delete on public.company_module_settings for delete to authenticated using (private.has_company_role(company_id,array['manager']::text[]));

revoke all on public.business_category_catalog,public.company_business_units,public.company_branches,public.company_module_settings from anon;
grant select on public.business_category_catalog to authenticated;
grant select,insert,update,delete on public.company_business_units,public.company_branches,public.company_module_settings to authenticated;

insert into public.company_business_units(company_id,category_code,custom_activity_name,is_primary)
select c.id,case when exists(select 1 from public.business_category_catalog b where b.code=c.business_type) then c.business_type else 'other' end,
case when c.business_type is not null and c.business_type not in (select code from public.business_category_catalog) and c.business_type <> 'general' then c.business_type else null end,true
from public.companies c where not exists(select 1 from public.company_business_units u where u.company_id=c.id and u.is_primary);

insert into public.company_branches(company_id,name,is_default)
select c.id,'الفرع الرئيسي',true from public.companies c
where not exists(select 1 from public.company_branches b where b.company_id=c.id and b.is_default);

insert into public.company_module_settings(company_id,module_key,enabled)
select u.company_id,unnest(cat.default_modules),true from public.company_business_units u
join public.business_category_catalog cat on cat.code=u.category_code where u.is_primary
on conflict(company_id,module_key) do nothing;

create or replace function public.create_company_workspace(
  p_company_name text,p_business_category text,p_subtype text default null,p_custom_activity_name text default null
) returns table(company_id uuid,company_name text)
language plpgsql security definer set search_path to ''
as $function$
declare
  current_user_id uuid := (select auth.uid());
  created_company_id uuid;
  clean_name text := btrim(p_company_name);
  category_row public.business_category_catalog%rowtype;
  clean_subtype text := nullif(btrim(coalesce(p_subtype,'')),'');
  clean_custom_name text := nullif(btrim(coalesce(p_custom_activity_name,'')),'');
begin
  if current_user_id is null then raise exception 'يجب تسجيل الدخول أولاً'; end if;
  if clean_name is null or char_length(clean_name)<2 or char_length(clean_name)>120 then raise exception 'اسم الشركة يجب أن يكون بين حرفين و120 حرفاً'; end if;
  select * into category_row from public.business_category_catalog where code=p_business_category and is_active;
  if not found then raise exception 'فئة النشاط غير صحيحة'; end if;
  if clean_subtype is not null and not (clean_subtype=any(category_row.subtypes)) then raise exception 'نوع النشاط الفرعي غير مطابق للفئة المختارة'; end if;
  if p_business_category='other' and (clean_custom_name is null or char_length(clean_custom_name)<2 or char_length(clean_custom_name)>120) then raise exception 'اكتب اسم النشاط التجاري الآخر'; end if;
  insert into public.companies(name,business_type,created_by) values(clean_name,p_business_category,current_user_id) returning id into created_company_id;
  insert into public.company_business_units(company_id,category_code,subtype,custom_activity_name,is_primary) values(created_company_id,p_business_category,clean_subtype,clean_custom_name,true);
  insert into public.company_branches(company_id,name,is_default) values(created_company_id,'الفرع الرئيسي',true);
  insert into public.company_module_settings(company_id,module_key,enabled,updated_by)
  select created_company_id,unnest(category_row.default_modules),true,current_user_id on conflict(company_id,module_key) do nothing;
  return query select created_company_id,clean_name;
end;
$function$;

create or replace function public.create_company_workspace(p_company_name text)
returns table(company_id uuid,company_name text)
language sql security definer set search_path to ''
as $function$
  select * from public.create_company_workspace(p_company_name,'other',null,'نشاط تجاري عام');
$function$;

revoke all on function public.create_company_workspace(text,text,text,text) from public,anon;
revoke all on function public.create_company_workspace(text) from public,anon;
grant execute on function public.create_company_workspace(text,text,text,text) to authenticated;
grant execute on function public.create_company_workspace(text) to authenticated;

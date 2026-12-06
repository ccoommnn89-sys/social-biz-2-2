-- Real-estate listing inventory and education course/enrollment records.
create table if not exists public.company_properties (
 id uuid primary key default gen_random_uuid(), company_id uuid not null references public.companies(id) on delete cascade,
 listing_number bigint generated always as identity,
 title text not null check(char_length(btrim(title)) between 2 and 160),
 property_type text not null default 'other' check(property_type in ('apartment','house','land','shop','office','commercial','other')),
 listing_type text not null check(listing_type in ('sale','rent')), address text not null,
 area_m2 numeric(12,2) check(area_m2 is null or area_m2>0), bedrooms integer check(bedrooms is null or bedrooms between 0 and 100),
 price numeric(14,2) not null check(price>=0), currency_code text not null default 'IQD' check(currency_code in ('IQD','USD')),
 status text not null default 'available' check(status in ('available','reserved','sold','rented','inactive')),
 details text not null default '', assigned_to uuid, created_by uuid not null references auth.users(id),
 created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
 foreign key(company_id,assigned_to) references public.company_members(company_id,user_id) on delete set null (assigned_to)
);
create index if not exists company_properties_company_status_idx on public.company_properties(company_id,status,created_at desc);
alter table public.company_properties enable row level security;
drop policy if exists company_properties_read on public.company_properties;
create policy company_properties_read on public.company_properties for select to authenticated using(private.has_company_role(company_id,array['manager','supervisor']::text[]) or (private.has_company_role(company_id,array['agent']::text[]) and assigned_to=(select auth.uid())));
drop policy if exists company_properties_insert on public.company_properties;
create policy company_properties_insert on public.company_properties for insert to authenticated with check(private.has_company_role(company_id,array['manager','supervisor']::text[]) and created_by=(select auth.uid()));
drop policy if exists company_properties_update on public.company_properties;
create policy company_properties_update on public.company_properties for update to authenticated using(private.has_company_role(company_id,array['manager','supervisor']::text[])) with check(private.has_company_role(company_id,array['manager','supervisor']::text[]));
drop policy if exists company_properties_delete on public.company_properties;
create policy company_properties_delete on public.company_properties for delete to authenticated using(private.has_company_role(company_id,array['manager']::text[]));
grant select,insert,update,delete on public.company_properties to authenticated;

create table if not exists public.company_courses (
 id uuid primary key default gen_random_uuid(), company_id uuid not null references public.companies(id) on delete cascade,
 title text not null check(char_length(btrim(title)) between 2 and 160), description text not null default '', trainer_name text,
 starts_on date, ends_on date, fee numeric(12,2) not null default 0 check(fee>=0),
 currency_code text not null default 'IQD' check(currency_code in ('IQD','USD')), capacity integer check(capacity is null or capacity>0),
 status text not null default 'open' check(status in ('draft','open','full','completed','cancelled')),
 created_by uuid not null references auth.users(id), created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
 check(ends_on is null or starts_on is null or ends_on>=starts_on), unique(id,company_id)
);
create index if not exists company_courses_company_status_idx on public.company_courses(company_id,status,starts_on);
create table if not exists public.company_course_enrollments (
 id uuid primary key default gen_random_uuid(), company_id uuid not null references public.companies(id) on delete cascade,
 course_id uuid not null, student_name text not null check(char_length(btrim(student_name)) between 2 and 140),
 phone text, status text not null default 'registered' check(status in ('registered','paid','attended','cancelled')),
 paid_amount numeric(12,2) not null default 0 check(paid_amount>=0), created_at timestamptz not null default now(),
 foreign key(course_id,company_id) references public.company_courses(id,company_id) on delete cascade
);
create index if not exists company_course_enrollments_course_idx on public.company_course_enrollments(company_id,course_id,created_at desc);
alter table public.company_courses enable row level security;
alter table public.company_course_enrollments enable row level security;
drop policy if exists company_courses_read on public.company_courses;
create policy company_courses_read on public.company_courses for select to authenticated using(private.has_company_role(company_id,array['manager','supervisor']::text[]));
drop policy if exists company_courses_manage on public.company_courses;
drop policy if exists company_courses_insert on public.company_courses;
create policy company_courses_insert on public.company_courses for insert to authenticated with check(private.has_company_role(company_id,array['manager','supervisor']::text[]) and created_by=(select auth.uid()));
drop policy if exists company_courses_update on public.company_courses;
create policy company_courses_update on public.company_courses for update to authenticated using(private.has_company_role(company_id,array['manager','supervisor']::text[])) with check(private.has_company_role(company_id,array['manager','supervisor']::text[]));
drop policy if exists company_courses_delete on public.company_courses;
create policy company_courses_delete on public.company_courses for delete to authenticated using(private.has_company_role(company_id,array['manager']::text[]));
drop policy if exists company_course_enrollments_read on public.company_course_enrollments;
create policy company_course_enrollments_read on public.company_course_enrollments for select to authenticated using(private.has_company_role(company_id,array['manager','supervisor']::text[]));
drop policy if exists company_course_enrollments_manage on public.company_course_enrollments;
create policy company_course_enrollments_manage on public.company_course_enrollments for all to authenticated using(private.has_company_role(company_id,array['manager','supervisor']::text[])) with check(private.has_company_role(company_id,array['manager','supervisor']::text[]));
grant select,insert,update,delete on public.company_courses,public.company_course_enrollments to authenticated;

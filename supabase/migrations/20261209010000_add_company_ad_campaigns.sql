create table if not exists public.company_ad_campaigns (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  branch_id uuid not null,
  campaign_name text not null check (char_length(btrim(campaign_name)) between 2 and 140),
  platform text not null check (platform in ('facebook','instagram','tiktok','snapchat','google','other')),
  objective text not null default 'messages' check (objective in ('messages','sales','leads','traffic','awareness','app_installs','other')),
  status text not null default 'draft' check (status in ('draft','active','paused','completed')),
  budget_amount numeric(14,2) not null default 0 check (budget_amount >= 0),
  spend_amount numeric(14,2) not null default 0 check (spend_amount >= 0),
  currency_code text not null default 'IQD' check (currency_code in ('IQD','USD')),
  start_date date,
  end_date date,
  messages integer not null default 0 check (messages >= 0),
  leads integer not null default 0 check (leads >= 0),
  attributed_orders integer not null default 0 check (attributed_orders >= 0),
  attributed_revenue numeric(14,2) not null default 0 check (attributed_revenue >= 0),
  attribution_method text not null default 'manual' check (attribution_method in ('manual','platform_api')),
  notes text not null default '',
  created_by uuid not null references auth.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint company_ad_campaigns_date_order check (start_date is null or end_date is null or end_date >= start_date),
  constraint company_ad_campaigns_branch_fk foreign key (company_id,branch_id) references public.company_branches(company_id,id)
);

create index if not exists company_ad_campaigns_company_branch_created_idx
  on public.company_ad_campaigns(company_id,branch_id,created_at desc);
create index if not exists company_ad_campaigns_company_status_idx
  on public.company_ad_campaigns(company_id,status);

alter table public.company_ad_campaigns enable row level security;
revoke all on public.company_ad_campaigns from anon;
grant select,insert,update,delete on public.company_ad_campaigns to authenticated;

drop policy if exists ad_campaigns_select_branch_scope on public.company_ad_campaigns;
drop policy if exists ad_campaigns_insert_branch_scope on public.company_ad_campaigns;
drop policy if exists ad_campaigns_update_branch_scope on public.company_ad_campaigns;
drop policy if exists ad_campaigns_delete_manager on public.company_ad_campaigns;

create policy ad_campaigns_select_branch_scope
on public.company_ad_campaigns for select to authenticated
using (
  private.has_company_role(company_id,array['manager','supervisor']::text[])
  and private.can_access_company_branch(company_id,branch_id)
);

create policy ad_campaigns_insert_branch_scope
on public.company_ad_campaigns for insert to authenticated
with check (
  created_by=(select auth.uid())
  and private.has_company_role(company_id,array['manager','supervisor']::text[])
  and private.can_access_company_branch(company_id,branch_id)
);

create policy ad_campaigns_update_branch_scope
on public.company_ad_campaigns for update to authenticated
using (
  private.has_company_role(company_id,array['manager','supervisor']::text[])
  and private.can_access_company_branch(company_id,branch_id)
)
with check (
  private.has_company_role(company_id,array['manager','supervisor']::text[])
  and private.can_access_company_branch(company_id,branch_id)
);

create policy ad_campaigns_delete_manager
on public.company_ad_campaigns for delete to authenticated
using (
  private.has_company_role(company_id,array['manager']::text[])
  and private.can_access_company_branch(company_id,branch_id)
);

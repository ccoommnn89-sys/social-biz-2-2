create table if not exists public.company_group_messages (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  sender_id uuid not null references auth.users(id) on delete cascade,
  body text not null check (char_length(trim(body)) between 1 and 4000),
  created_at timestamptz not null default now()
);

create index if not exists company_group_messages_company_created_idx
  on public.company_group_messages(company_id, created_at desc);

alter table public.company_group_messages enable row level security;

create policy company_group_messages_read_members
  on public.company_group_messages for select to authenticated
  using (exists (
    select 1 from public.company_members cm
    where cm.company_id = company_group_messages.company_id
      and cm.user_id = (select auth.uid())
  ));

create policy company_group_messages_send_members
  on public.company_group_messages for insert to authenticated
  with check (
    sender_id = (select auth.uid())
    and exists (
      select 1 from public.company_members cm
      where cm.company_id = company_group_messages.company_id
        and cm.user_id = (select auth.uid())
    )
  );

revoke all on public.company_group_messages from anon, public;
grant select, insert on public.company_group_messages to authenticated;

do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'company_group_messages'
  ) then
    alter publication supabase_realtime add table public.company_group_messages;
  end if;
end;
$$;

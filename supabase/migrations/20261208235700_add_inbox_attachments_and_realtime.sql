alter table public.messages
  add column if not exists attachment_path text,
  add column if not exists attachment_name text,
  add column if not exists attachment_mime_type text,
  add column if not exists attachment_size_bytes bigint,
  add column if not exists attachment_kind text;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.messages'::regclass
      and conname = 'messages_attachment_kind_check'
  ) then
    alter table public.messages
      add constraint messages_attachment_kind_check
      check (attachment_kind is null or attachment_kind in ('image','video','audio','file'));
  end if;
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.messages'::regclass
      and conname = 'messages_attachment_metadata_check'
  ) then
    alter table public.messages
      add constraint messages_attachment_metadata_check
      check (
        (attachment_path is null and attachment_name is null and attachment_mime_type is null and attachment_size_bytes is null and attachment_kind is null)
        or
        (attachment_path is not null and attachment_name is not null and attachment_mime_type is not null and attachment_size_bytes is not null and attachment_kind is not null and attachment_size_bytes > 0)
      );
  end if;
end $$;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'inbox-attachments',
  'inbox-attachments',
  false,
  26214400,
  array[
    'image/jpeg','image/png','image/webp','image/gif','image/heic',
    'video/mp4','video/quicktime','video/webm',
    'audio/mpeg','audio/mp4','audio/webm','audio/ogg','audio/wav','audio/aac','audio/3gpp',
    'application/pdf','application/msword',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/vnd.ms-excel',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'text/plain','application/zip'
  ]
)
on conflict (id) do update
set public = false,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists inbox_attachments_member_select on storage.objects;
create policy inbox_attachments_member_select
on storage.objects for select to authenticated
using (
  bucket_id = 'inbox-attachments'
  and exists (
    select 1 from public.conversations c
    where c.id = ((storage.foldername(name))[2])::uuid
      and c.company_id = ((storage.foldername(name))[1])::uuid
      and (
        private.has_company_role(c.company_id, array['manager']::text[])
        or (
          c.branch_id = private.current_company_branch_id(c.company_id)
          and private.has_company_role(c.company_id, array['supervisor']::text[])
        )
        or (
          c.branch_id = private.current_company_branch_id(c.company_id)
          and c.assigned_to = (select auth.uid())
          and private.has_company_role(c.company_id, array['agent']::text[])
        )
      )
  )
);

drop policy if exists inbox_attachments_member_insert on storage.objects;
create policy inbox_attachments_member_insert
on storage.objects for insert to authenticated
with check (
  bucket_id = 'inbox-attachments'
  and exists (
    select 1 from public.conversations c
    where c.id = ((storage.foldername(name))[2])::uuid
      and c.company_id = ((storage.foldername(name))[1])::uuid
      and (
        private.has_company_role(c.company_id, array['manager']::text[])
        or (
          c.branch_id = private.current_company_branch_id(c.company_id)
          and private.has_company_role(c.company_id, array['supervisor']::text[])
        )
        or (
          c.branch_id = private.current_company_branch_id(c.company_id)
          and c.assigned_to = (select auth.uid())
          and private.has_company_role(c.company_id, array['agent']::text[])
        )
      )
  )
);

do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'messages'
  ) then
    alter publication supabase_realtime add table public.messages;
  end if;
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'conversations'
  ) then
    alter publication supabase_realtime add table public.conversations;
  end if;
end $$;

-- Allow employee payroll notifications in the existing notifications stream.
alter table public.notifications
  drop constraint if exists notifications_notification_type_check;

alter table public.notifications
  add constraint notifications_notification_type_check
  check (notification_type = any (array['task'::text, 'order'::text, 'message'::text, 'system'::text, 'financial'::text]));

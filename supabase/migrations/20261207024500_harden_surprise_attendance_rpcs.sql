-- These attendance RPCs require a signed-in user; remove inherited PUBLIC/anon execution.
alter function public.respond_surprise_attendance(uuid) set search_path = '';
alter function public.send_company_surprise_attendance(uuid) set search_path = '';

revoke all on function public.respond_surprise_attendance(uuid) from public, anon;
grant execute on function public.respond_surprise_attendance(uuid) to authenticated;

revoke all on function public.send_company_surprise_attendance(uuid) from public, anon;
grant execute on function public.send_company_surprise_attendance(uuid) to authenticated;

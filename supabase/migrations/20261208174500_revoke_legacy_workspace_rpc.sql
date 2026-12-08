-- Retire the legacy one-argument workspace RPC. Current clients use the validated four-argument function.
revoke all on function public.create_company_workspace(text) from public, anon, authenticated;

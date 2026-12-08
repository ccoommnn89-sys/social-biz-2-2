drop policy if exists company_branches_read on public.company_branches;
create policy company_branches_read on public.company_branches
for select to authenticated
using (
  private.has_company_role(company_id, array['manager']::text[])
  or (
    id = private.current_company_branch_id(company_id)
    and private.has_company_role(company_id, array['supervisor','agent']::text[])
  )
);
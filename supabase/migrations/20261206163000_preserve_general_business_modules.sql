-- Keep the original social-media management capabilities available in the general template.
update public.business_category_catalog
set default_modules = array(
  select distinct module_key from unnest(default_modules || array['content','social','products']) as module_key
  order by module_key
)
where code='other';
insert into public.company_module_settings(company_id,module_key,enabled)
select u.company_id,unnest(c.default_modules),true
from public.company_business_units u
join public.business_category_catalog c on c.code=u.category_code
where u.category_code='other'
on conflict(company_id,module_key) do nothing;

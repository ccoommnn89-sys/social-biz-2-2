-- The restaurant menu manager lives in the shared product/catalog workspace.
update public.business_category_catalog
set default_modules=array(select distinct m from unnest(default_modules || array['products']) m order by m)
where code='food_restaurants';
insert into public.company_module_settings(company_id,module_key,enabled)
select u.company_id,'products',true from public.company_business_units u where u.category_code='food_restaurants'
on conflict(company_id,module_key) do nothing;

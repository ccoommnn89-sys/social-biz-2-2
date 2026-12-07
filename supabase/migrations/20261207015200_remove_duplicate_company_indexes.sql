-- Remove duplicate unique indexes; the *_unique indexes remain as FK targets.
drop index if exists public.customers_id_company_id_uidx;
drop index if exists public.products_id_company_id_uidx;

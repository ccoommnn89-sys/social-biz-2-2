-- Harden every exposed SECURITY DEFINER RPC against search_path object-shadowing.
-- Application objects in these functions are explicitly schema-qualified.
ALTER FUNCTION public.attendance_electronic_punch_in(uuid) SET search_path = '';
ALTER FUNCTION public.attendance_electronic_punch_out(uuid) SET search_path = '';
ALTER FUNCTION public.attendance_punch_in(uuid, uuid, double precision, double precision) SET search_path = '';
ALTER FUNCTION public.attendance_punch_out(uuid, double precision, double precision) SET search_path = '';
ALTER FUNCTION public.create_business_tool_record(text, uuid, jsonb) SET search_path = '';
ALTER FUNCTION public.create_company_financial_transaction(uuid, text, numeric, text, text, text, date) SET search_path = '';
ALTER FUNCTION public.create_company_order(uuid, uuid, text, text, jsonb, uuid) SET search_path = '';
ALTER FUNCTION public.create_company_task(uuid, text, text, text, timestamptz, uuid) SET search_path = '';
ALTER FUNCTION public.create_company_ticket(uuid, uuid, text, text, text, text, text, uuid) SET search_path = '';
ALTER FUNCTION public.create_company_workspace(text) SET search_path = '';
ALTER FUNCTION public.create_employee_commission(uuid, uuid, numeric, text, text) SET search_path = '';
ALTER FUNCTION public.decide_business_item(uuid, text, text) SET search_path = '';
ALTER FUNCTION public.get_internal_chat_contacts(uuid) SET search_path = '';
ALTER FUNCTION public.manage_customer_loyalty(uuid, uuid, integer, text) SET search_path = '';
ALTER FUNCTION public.mark_notification_read(uuid) SET search_path = '';
ALTER FUNCTION public.record_inventory_movement(uuid, uuid, numeric, text) SET search_path = '';
ALTER FUNCTION public.set_employee_commission_rule(uuid, uuid, numeric) SET search_path = '';
ALTER FUNCTION public.update_company_order_status(uuid, text, text) SET search_path = '';
ALTER FUNCTION public.update_company_task_status(uuid, text) SET search_path = '';
ALTER FUNCTION public.update_company_ticket_status(uuid, text) SET search_path = '';

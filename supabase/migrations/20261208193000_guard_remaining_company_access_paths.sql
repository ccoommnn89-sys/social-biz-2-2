-- Guard SECURITY DEFINER RPCs and remaining notification reads against disabled or restricted accounts.
do $$
declare fn regprocedure; def text; old_text text; new_text text;
begin
 foreach fn in array array[
  'public.attendance_electronic_punch_in(uuid)'::regprocedure,
  'public.attendance_electronic_punch_out(uuid)'::regprocedure,
  'public.attendance_punch_in(uuid,uuid,double precision,double precision)'::regprocedure,
  'public.attendance_punch_out(uuid,double precision,double precision)'::regprocedure
 ] loop
  select pg_get_functiondef(fn) into def;
  old_text := 'if auth.uid() is null then raise exception ''يجب تسجيل الدخول''; end if;';
  new_text := old_text || E'\n  if not private.has_company_role(p_company_id) then raise exception ''لا يمكنك الوصول إلى مساحة الشركة''; end if;';
  if position('private.has_company_role(p_company_id)' in def)=0 then
   if position(old_text in def)=0 then raise exception 'Could not locate attendance guard in %',fn; end if;
   execute replace(def,old_text,new_text);
  end if;
 end loop;
 fn := 'public.create_handoff_order(uuid,uuid,text,text,text,text,text,jsonb)'::regprocedure;
 select pg_get_functiondef(fn) into def;
 old_text := $old$if auth.uid() is null or not exists(select 1 from public.company_members cm where cm.company_id=p_company_id
   and cm.user_id=auth.uid() and cm.role='agent' and cm.employee_type='electronic') then$old$;
 new_text := $new$if auth.uid() is null or not private.has_company_role(p_company_id) or not exists(select 1 from public.company_members cm where cm.company_id=p_company_id
   and cm.user_id=auth.uid() and cm.role='agent' and cm.employee_type='electronic') then$new$;
 if position('private.has_company_role(p_company_id)' in def)=0 then
  if position(old_text in def)=0 then raise exception 'Could not locate handoff guard'; end if;
  execute replace(def,old_text,new_text);
 end if;
 fn := 'public.get_internal_chat_contacts(uuid)'::regprocedure;
 select pg_get_functiondef(fn) into def;
 old_text := 'if auth.uid() is null then raise exception ''يجب تسجيل الدخول''; end if;';
 new_text := old_text || E'\n  if not private.has_company_role(p_company_id) then raise exception ''لا يمكنك الوصول إلى مساحة الشركة''; end if;';
 if position('private.has_company_role(p_company_id)' in def)=0 then
  if position(old_text in def)=0 then raise exception 'Could not locate chat contacts guard'; end if;
  execute replace(def,old_text,new_text);
 end if;
 fn := 'public.send_company_surprise_attendance(uuid)'::regprocedure;
 select pg_get_functiondef(fn) into def;
 old_text := $old$if not exists (select 1 from public.company_members where company_id=p_company_id and user_id=auth.uid() and role='manager') then$old$;
 new_text := $new$if not private.has_company_role(p_company_id,array['manager']::text[]) then$new$;
 if position('private.has_company_role(p_company_id' in def)=0 then
  if position(old_text in def)=0 then raise exception 'Could not locate surprise attendance guard'; end if;
  execute replace(def,old_text,new_text);
 end if;
 fn := 'public.notify_inbound_messages()'::regprocedure;
 select pg_get_functiondef(fn) into def;
 old_text := E'begin\n  if new.sender_type';
 new_text := E'begin\n  if exists(select 1 from private.platform_company_restrictions where company_id=new.company_id and is_disabled) then return new; end if;\n  if new.sender_type';
 if position('private.platform_company_restrictions' in def)=0 then
  if position(old_text in def)=0 then raise exception 'Could not locate inbound notification trigger guard'; end if;
  execute replace(def,old_text,new_text);
 end if;
end $$;
alter policy notifications_select_own on public.notifications
using (recipient_user_id=(select auth.uid()) and (company_id is null or private.has_company_role(company_id)));

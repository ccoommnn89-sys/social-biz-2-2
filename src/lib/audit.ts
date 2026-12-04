import { supabase } from "@/lib/supabase";

export async function recordAudit(companyId:string,action:string,entityType:string,entityId?:string,details:Record<string,unknown>={}){
 const {data}=await supabase.auth.getUser();
 if(!data.user)return;
 await supabase.from("audit_logs").insert({company_id:companyId,actor_user_id:data.user.id,action,entity_type:entityType,entity_id:entityId??null,details});
}

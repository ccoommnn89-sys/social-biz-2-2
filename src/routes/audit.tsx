import { createFileRoute } from "@tanstack/react-router";
import { getArabicErrorMessage } from "@/lib/error-messages";
import { useCallback,useEffect,useState } from "react";
import { Card,Page,PageHeader,Pill } from "@/components/app/ui";
import { useAuth } from "@/lib/auth";
import { useRole } from "@/lib/role";
import { supabase } from "@/lib/supabase";
import { pageHead } from "@/lib/seo";

export const Route=createFileRoute("/audit")({head:()=>pageHead("سجل المراقبة","سجل الإجراءات الفعلية في مساحة الشركة."),component:AuditPage});
type Log={id:string;actor_user_id:string|null;action:string;entity_type:string;entity_id:string|null;details:Record<string,unknown>;created_at:string};
function AuditPage(){
 const {membership}=useAuth();const {role}=useRole();const [logs,setLogs]=useState<Log[]>([]);const [names,setNames]=useState<Record<string,string>>({});const [error,setError]=useState("");const [loading,setLoading]=useState(true);
 const load=useCallback(async()=>{
  if(!membership)return;
  const {data,error:err}=await supabase.from("audit_logs").select("id,actor_user_id,action,entity_type,entity_id,details,created_at").eq("company_id",membership.companyId).order("created_at",{ascending:false}).limit(200);
  if(err){setError(getArabicErrorMessage(err));setLoading(false);return;}
  const rows=(data??[]) as Log[];setLogs(rows);
  const ids=[...new Set(rows.map(x=>x.actor_user_id).filter((x):x is string=>Boolean(x)))];
  if(ids.length){const {data:profiles}=await supabase.from("profiles").select("id,display_name").in("id",ids);setNames(Object.fromEntries((profiles??[]).map(p=>[p.id,p.display_name||"عضو فريق"])));}
  setLoading(false);
 },[membership]);
 useEffect(()=>{void load()},[load]);
 if(role!=="manager")return <Page><PageHeader title="سجل المراقبة" subtitle="متاح للمدير فقط"/><Card><p className="text-sm text-muted-foreground">هذه الصفحة مخصصة لمدير الشركة.</p></Card></Page>;
 return <Page><PageHeader title="سجل المراقبة" subtitle="سجل الإجراءات المحفوظة في قاعدة بيانات الشركة."/>
 {error&&<p role="alert" className="rounded-xl bg-destructive/10 p-3 text-xs text-destructive">{error}</p>}
 <Card className="p-0 sm:p-0">{loading?<p className="p-5 text-sm text-muted-foreground">جارٍ التحميل...</p>:logs.length?<ul className="divide-y">{logs.map(l=><li key={l.id} className="grid grid-cols-[minmax(0,1fr)_auto] gap-3 px-4 py-3.5"><div className="min-w-0"><p className="text-sm"><span className="font-semibold">{l.actor_user_id?names[l.actor_user_id]??"عضو فريق":"النظام"}</span><span className="text-muted-foreground"> — {l.action}</span></p><p className="mt-1 text-xs text-muted-foreground">{l.entity_type}{l.entity_id?" · "+l.entity_id:""}</p></div><div className="flex flex-col items-end gap-1"><Pill tone="primary">مسجل</Pill><span className="text-[10px] text-muted-foreground">{new Date(l.created_at).toLocaleString("ar-IQ")}</span></div></li>)}</ul>:<p className="p-6 text-center text-sm text-muted-foreground">لا توجد أحداث مسجلة بعد. ستظهر هنا الإجراءات التي يضيف النظام سجلاتها.</p>}</Card>
 </Page>;
}

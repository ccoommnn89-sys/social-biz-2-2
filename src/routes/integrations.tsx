import { createFileRoute } from "@tanstack/react-router";
import { getArabicErrorMessage } from "@/lib/error-messages";
import { useCallback,useEffect,useState } from "react";
import { Card,Page,PageHeader,PlatformBadge,Pill } from "@/components/app/ui";
import { useAuth } from "@/lib/auth";
import { useRole } from "@/lib/role";
import { supabase } from "@/lib/supabase";
import { pageHead } from "@/lib/seo";
import type { Platform } from "@/lib/demo-data";

export const Route=createFileRoute("/integrations")({head:()=>pageHead("الربط مع المنصات","حالة قنوات التواصل المسجلة في مساحة الشركة."),component:IntegrationsPage});
const items:[Platform,string][]=[["instagram","رسائل مباشرة وتعليقات المنشورات"],["facebook","رسائل Messenger وتعليقات الصفحة"],["whatsapp","محادثات WhatsApp Business"],["tiktok","تعليقات الفيديوهات والرسائل"]];
type Channel={id:string;platform:Platform;account_name:string;connection_status:string};
function IntegrationsPage(){
 const {membership}=useAuth();const {role}=useRole();const [channels,setChannels]=useState<Channel[]>([]);const [loading,setLoading]=useState(true);const [error,setError]=useState("");
 const load=useCallback(async()=>{
  if(!membership)return;
  const {data,error:err}=await supabase.from("channels").select("id,platform,account_name,connection_status").eq("company_id",membership.companyId).order("created_at",{ascending:false});
  if(err)setError(getArabicErrorMessage(err));else setChannels((data??[]) as Channel[]);
  setLoading(false);
 },[membership]);
 useEffect(()=>{if(role==="manager")void load()},[load,role]);
 const statusLabel=(s:string)=>s==="connected"?"متصل":s==="pending"?"بانتظار الإكمال":s==="error"?"خطأ في الربط":"غير مرتبط";
 const tone=(s:string)=>s==="connected"?"success":s==="pending"?"warning":s==="error"?"danger":"muted";
 if(role!=="manager")return <Page><PageHeader title="الربط مع المنصات" subtitle="هذه الصفحة متاحة لمدير الشركة فقط."/><Card><p className="text-sm text-muted-foreground">لا تملك صلاحية إدارة قنوات التواصل.</p></Card></Page>;
 return <Page>
  <PageHeader title="الربط مع المنصات" subtitle={"القنوات المسجلة لشركة "+(membership?.companyName??"")}/>
  {error&&<p role="alert" className="rounded-xl bg-destructive/10 p-3 text-xs text-destructive">{error}</p>}
  <div className="grid gap-4 sm:grid-cols-2">{items.map(([platform,desc])=>{
   const linked=channels.filter(c=>c.platform===platform);
   const connected=linked.some(c=>c.connection_status==="connected");
   return <Card key={platform} className="group border-border/70 transition-all duration-200 hover:-translate-y-0.5 hover:border-primary/30 hover:shadow-lg hover:shadow-primary/5">
    <div className="flex items-center justify-between gap-2"><PlatformBadge p={platform}/><Pill tone={connected?"success":linked.some(c=>c.connection_status==="error")?"danger":linked.some(c=>c.connection_status==="pending")?"warning":"muted"}>{connected?"متصل":loading?"جارٍ الفحص":linked.some(c=>c.connection_status==="error")?"يحتاج مراجعة":linked.some(c=>c.connection_status==="pending")?"بانتظار الإكمال":"غير مربوط"}</Pill></div>
    <p className="mt-3 text-sm text-muted-foreground">{desc}</p>
    {linked.length>0&&<ul className="mt-3 space-y-2 border-t border-border/70 pt-3">{linked.map(c=><li key={c.id} className="flex items-center justify-between gap-2 text-xs"><span className="truncate">{c.account_name||"حساب "+platform}</span><Pill tone={tone(c.connection_status)}>{statusLabel(c.connection_status)}</Pill></li>)}</ul>}
    <p className="mt-4 rounded-xl bg-secondary/60 p-3 text-xs leading-6 text-muted-foreground">الربط الرسمي عبر OAuth وصلاحيات المنصة لم يُنفّذ بعد. لا تدخل كلمة مرور حسابك هنا.</p>
   </Card>;
  })}</div>
  <Card className="border-primary/15 bg-primary/[0.03]">
   <p className="font-semibold">متطلبات تفعيل الربط الحقيقي</p>
   <ul className="mt-2 list-disc space-y-1 ps-5 text-xs leading-6 text-muted-foreground"><li>تطبيق مطوّر معتمد لكل منصة وصلاحيات API المطلوبة.</li><li>تسجيل OAuth رسمي من صاحب الحساب التجاري.</li><li>Webhooks آمنة لاستقبال الرسائل والتعليقات.</li><li>اختبار استقبال وإرسال الردود من حساب تجاري تجريبي قبل التفعيل.</li></ul>
   <p className="mt-3 text-xs font-semibold text-warning">حالياً لا يتم استقبال أو إرسال أي رسالة خارجية؛ البطاقات تعرض حالة السجلات فقط.</p>
  </Card>
 </Page>;
}

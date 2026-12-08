import { createFileRoute } from "@tanstack/react-router";
import { getArabicErrorMessage } from "@/lib/error-messages";
import { useCallback,useEffect,useState } from "react";
import { Card,Page,PageHeader,PlatformBadge,Pill } from "@/components/app/ui";
import { useAuth } from "@/lib/auth";
import { useRole } from "@/lib/role";
import { supabase } from "@/lib/supabase";
import { pageHead } from "@/lib/seo";
import type { Platform } from "@/lib/demo-data";

export const Route=createFileRoute("/integrations")({head:()=>pageHead("الربط مع المنصات","قنوات التواصل وحسابات كل فرع."),component:IntegrationsPage});
const items:[Platform,string][]=[["instagram","رسائل مباشرة وتعليقات المنشورات"],["facebook","رسائل Messenger وتعليقات الصفحة"],["whatsapp","محادثات WhatsApp Business"],["tiktok","تعليقات الفيديوهات والرسائل"]];
type Branch={id:string;name:string;is_default:boolean};
type Channel={id:string;platform:Platform;account_name:string;connection_status:string;branch_id:string;branch_name:string};
function IntegrationsPage(){
 const {membership}=useAuth();const {role}=useRole();const [channels,setChannels]=useState<Channel[]>([]);const [branches,setBranches]=useState<Branch[]>([]);const [loading,setLoading]=useState(true);const [error,setError]=useState("");const [saving,setSaving]=useState<string|null>(null);
 const canView=role==="manager"||role==="supervisor";
 const load=useCallback(async()=>{
  if(!membership||!canView){setLoading(false);return;}
  setLoading(true);setError("");
  const [{data:channelRows,error:channelError},{data:branchRows,error:branchError}]=await Promise.all([
   supabase.from("channels").select("id,platform,account_name,connection_status,branch_id").eq("company_id",membership.companyId).order("created_at",{ascending:false}),
   supabase.from("company_branches").select("id,name,is_default").eq("company_id",membership.companyId).eq("is_active",true).order("is_default",{ascending:false}).order("name"),
  ]);
  if(channelError)setError(getArabicErrorMessage(channelError));
  if(branchError)setError(getArabicErrorMessage(branchError));
  const branchList=(branchRows??[]) as Branch[];setBranches(branchList);
  const names=new Map(branchList.map(b=>[b.id,b.name]));
  setChannels(((channelRows??[]) as Omit<Channel,"branch_name">[]).map(c=>({...c,branch_name:names.get(c.branch_id)||"فرع غير محدد"})));
  setLoading(false);
 },[membership,canView]);
 useEffect(()=>{void load()},[load]);
 async function moveChannel(channel:Channel,branchId:string){
  if(role!=="manager"||!membership||!branchId||branchId===channel.branch_id)return;
  setSaving(channel.id);setError("");
  const {error:err}=await supabase.from("channels").update({branch_id:branchId}).eq("id",channel.id).eq("company_id",membership.companyId);
  if(err)setError(getArabicErrorMessage(err));else await load();
  setSaving(null);
 }
 const statusLabel=(s:string)=>s==="connected"?"متصل":s==="pending"?"بانتظار الإكمال":s==="error"?"خطأ في الربط":"غير مرتبط";
 const tone=(s:string)=>s==="connected"?"success":s==="pending"?"warning":s==="error"?"danger":"muted";
 if(!canView)return <Page><PageHeader title="الربط مع المنصات" subtitle="هذه الصفحة متاحة للمدير والمشرف فقط."/><Card><p className="text-sm text-muted-foreground">لا تملك صلاحية عرض قنوات التواصل.</p></Card></Page>;
 return <Page>
  <div className="flex items-center justify-between gap-3"><PageHeader title="الربط مع المنصات" subtitle={role==="manager"?"إدارة حسابات التواصل وتوزيعها على الفروع.":"حسابات التواصل التابعة لفرعك فقط."}/><button onClick={()=>void load()} className="rounded-xl border px-3 py-2 text-xs font-semibold">تحديث</button></div>
  {error&&<p role="alert" className="rounded-xl bg-destructive/10 p-3 text-xs text-destructive">{error}</p>}
  <div className="grid gap-4 sm:grid-cols-2">{items.map(([platform,desc])=>{
   const linked=channels.filter(c=>c.platform===platform);const connected=linked.some(c=>c.connection_status==="connected");
   return <Card key={platform} className="group border-border/70 transition-all duration-200 hover:-translate-y-0.5 hover:border-primary/30 hover:shadow-lg hover:shadow-primary/5">
    <div className="flex items-center justify-between gap-2"><PlatformBadge p={platform}/><Pill tone={connected?"success":loading?"warning":linked.some(c=>c.connection_status==="error")?"danger":linked.some(c=>c.connection_status==="pending")?"warning":"muted"}>{connected?"متصل":loading?"جارٍ الفحص":linked.some(c=>c.connection_status==="error")?"يحتاج مراجعة":linked.some(c=>c.connection_status==="pending")?"بانتظار الإكمال":"غير مربوط"}</Pill></div>
    <p className="mt-3 text-sm text-muted-foreground">{desc}</p>
    {linked.length>0&&<ul className="mt-3 space-y-3 border-t border-border/70 pt-3">{linked.map(c=><li key={c.id} className="space-y-2 text-xs"><div className="flex items-center justify-between gap-2"><span className="truncate font-semibold">{c.account_name||"حساب "+platform}</span><Pill tone={tone(c.connection_status)}>{statusLabel(c.connection_status)}</Pill></div><div className="flex items-center justify-between gap-2"><span className="text-muted-foreground">الفرع: {c.branch_name}</span>{role==="manager"&&<select aria-label={"فرع الحساب "+c.account_name} disabled={saving===c.id} value={c.branch_id} onChange={e=>void moveChannel(c,e.target.value)} className="max-w-36 rounded-lg border bg-background px-2 py-1.5 text-xs">{branches.map(b=><option key={b.id} value={b.id}>{b.name}</option>)}</select>}</div></li>)}</ul>}
    {!linked.length&&<p className="mt-3 rounded-xl bg-muted/50 p-3 text-xs text-muted-foreground">لا يوجد حساب مسجل لهذه المنصة حالياً.</p>}
    <p className="mt-4 rounded-xl bg-secondary/60 p-3 text-xs leading-6 text-muted-foreground">الربط الرسمي عبر OAuth وصلاحيات المنصة لم يُنفّذ بعد. لا تدخل كلمة مرور حسابك هنا.</p>
   </Card>;
  })}</div>
  <Card className="border-primary/15 bg-primary/[0.03]">
   <p className="font-semibold">سياسة الفروع</p>
   <ul className="mt-2 list-disc space-y-1 ps-5 text-xs leading-6 text-muted-foreground"><li>كل حساب تواصل يرتبط بفرع واحد فقط.</li><li>المشرف يشاهد حسابات ومحادثات فرعه فقط.</li><li>المدير الرئيسي يرى كل الفروع ويستطيع نقل الحساب بين الفروع.</li><li>المحادثات والرسائل تتبع فرع الحساب المرتبط بها تلقائياً.</li></ul>
   <p className="mt-3 text-xs leading-6 text-muted-foreground">متطلبات الربط الحقيقي: تطبيق مطوّر معتمد، OAuth رسمي، Webhooks آمنة، واختبار الاستقبال والإرسال قبل التفعيل.</p>
   <p className="mt-2 text-xs font-semibold text-warning">حالياً لا يتم استقبال أو إرسال أي رسالة خارجية؛ البطاقات تعرض حالة السجلات فقط.</p>
  </Card>
 </Page>;
}

import { createFileRoute } from "@tanstack/react-router";
import { getArabicErrorMessage } from "@/lib/error-messages";
import { useCallback,useEffect,useState } from "react";
import { Card,Page,PageHeader,PlatformBadge,Pill } from "@/components/app/ui";
import { useAuth } from "@/lib/auth";
import { useRole } from "@/lib/role";
import { supabase } from "@/lib/supabase";
import { recordAudit } from "@/lib/audit";
import { pageHead } from "@/lib/seo";
import type { Platform } from "@/lib/demo-data";

export const Route=createFileRoute("/moderation")({head:()=>pageHead("مراجعة التعليقات","قائمة مراجعة التعليقات المحفوظة."),component:ModerationPage});
type Item={id:string;platform:Platform;author_name:string;body:string;classification:string;status:string;created_at:string};
const labels:Record<string,string>={positive:"إيجابي",negative:"سلبي",spam:"سبام",abusive:"مسيء",adult:"+18",review:"مراجعة"};
const tones:Record<string,"success"|"warning"|"danger"|"muted"|"primary">={positive:"success",negative:"warning",spam:"muted",abusive:"danger",adult:"danger",review:"primary"};
function ModerationPage(){
 const {membership}=useAuth();const {role}=useRole();const canReview=role==="manager"||role==="supervisor";const [items,setItems]=useState<Item[]>([]);const [loading,setLoading]=useState(true);const [error,setError]=useState("");const [notice,setNotice]=useState("");
 const load=useCallback(async()=>{
  if(!membership)return;
  const {data,error:err}=await supabase.from("moderation_items").select("id,platform,author_name,body,classification,status,created_at").eq("company_id",membership.companyId).order("created_at",{ascending:false}).limit(100);
  if(err)setError(getArabicErrorMessage(err));else setItems((data??[]) as Item[]);
  setLoading(false);
 },[membership]);
 useEffect(()=>{if(canReview)void load()},[load,canReview]);
 async function update(item:Item,status:"approved"|"hidden"|"escalated"){
  const {error:err}=await supabase.from("moderation_items").update({status,reviewed_by:(await supabase.auth.getUser()).data.user?.id,reviewed_at:new Date().toISOString()}).eq("id",item.id);
  if(err)setError(getArabicErrorMessage(err));else{await recordAudit(membership!.companyId,"تحديث حالة تعليق: "+status,"moderation_item",item.id);setNotice(status==="approved"?"تمت الموافقة على التعليق.":status==="hidden"?"تم إخفاء التعليق داخل سجل المراجعة.":"تم تصعيد التعليق للمراجعة.");await load();}
 }
 if(!canReview)return <Page><PageHeader title="مراجعة التعليقات" subtitle="هذه الصفحة متاحة للمدير والمشرف فقط."/><Card><p className="text-sm text-muted-foreground">لا تملك صلاحية مراجعة التعليقات.</p></Card></Page>;
 return <Page>
  <PageHeader title="مراجعة التعليقات" subtitle="التعليقات التي تصل من القنوات المرتبطة ستظهر هنا بعد ربط واجهات المنصات."/>
  {error&&<p role="alert" className="rounded-xl bg-destructive/10 p-3 text-xs text-destructive">{error}</p>}
  {notice&&<p role="status" className="rounded-xl bg-success-soft p-3 text-xs text-success">{notice}</p>}
  {loading?<Card><p className="text-sm text-muted-foreground">جارٍ التحميل...</p></Card>:items.length?<div className="grid gap-3 md:grid-cols-2">{items.map(item=><Card key={item.id}>
   <div className="flex items-center justify-between gap-2"><div className="flex min-w-0 items-center gap-2"><span className="truncate text-sm font-semibold">{item.author_name||"مستخدم"}</span><PlatformBadge p={item.platform}/></div><Pill tone={tones[item.classification]??"primary"}>{labels[item.classification]??item.classification}</Pill></div>
   <p className="mt-3 text-sm leading-6">{item.body}</p><div className="mt-2 flex items-center justify-between text-[11px] text-muted-foreground"><span>{new Date(item.created_at).toLocaleString("ar-IQ")}</span><Pill tone={item.status==="pending"?"warning":item.status==="hidden"?"muted":"success"}>{item.status==="pending"?"بانتظار المراجعة":item.status==="hidden"?"مخفي":item.status==="escalated"?"مُصعّد":"تمت الموافقة"}</Pill></div>
   {canReview&&item.status==="pending"&&<div className="mt-4 flex flex-wrap gap-2"><button onClick={()=>void update(item,"approved")} className="rounded-xl bg-primary px-3 py-2 text-xs font-semibold text-primary-foreground">موافقة</button><button onClick={()=>void update(item,"hidden")} className="rounded-xl border px-3 py-2 text-xs font-semibold">إخفاء من لوحة المراجعة</button><button onClick={()=>void update(item,"escalated")} className="rounded-xl border px-3 py-2 text-xs font-semibold">تصعيد</button></div>}
  </Card>)}</div>:<Card><p className="text-center font-semibold">لا توجد تعليقات بانتظار المراجعة</p><p className="mt-2 text-center text-xs leading-6 text-muted-foreground">لن تظهر تعليقات حقيقية حتى يتم ربط حسابات التواصل عبر واجهاتها الرسمية.</p></Card>}
  {!canReview&&<p className="text-xs text-muted-foreground">هذه الصفحة للمدير والمشرف فقط.</p>}
 </Page>;
}

import { createFileRoute } from "@tanstack/react-router";
import { getArabicErrorMessage } from "@/lib/error-messages";
import { useCallback,useEffect,useState } from "react";
import { Bot,User,RefreshCw } from "lucide-react";
import { Card,Page,PageHeader,PlatformBadge,Pill,SectionTitle,Stat } from "@/components/app/ui";
import { useAuth } from "@/lib/auth";
import { useRole } from "@/lib/role";
import { supabase } from "@/lib/supabase";
import { recordAudit } from "@/lib/audit";
import { pageHead } from "@/lib/seo";
import type { Platform } from "@/lib/demo-data";

export const Route=createFileRoute("/handoff")({head:()=>pageHead("تحويل المساعد الذكي","قائمة المحادثات التي تحتاج متابعة بشرية."),component:HandoffPage});
type Item={id:string;customer_name:string;platform:Platform;status:"ai"|"waiting";assigned_to:string|null;last_message_at:string};
const rules=[["شكوى أو كلمة غضب","تحويل فوري للمشرف"],["طلب حجز أو دفع","تحويل لموظف الوردية"],["سؤال غير موجود في قاعدة المعرفة","تحويل بعد محاولة واحدة"],["العميل طلب التحدث مع إنسان","تحويل فوري"]];
function HandoffPage(){
 const {membership,user}=useAuth();const {role}=useRole();const [items,setItems]=useState<Item[]>([]);const [loading,setLoading]=useState(true);const [error,setError]=useState("");const [notice,setNotice]=useState("");
 const load=useCallback(async()=>{
  if(!membership)return;
  let q=supabase.from("conversations").select("id,customer_name,platform,status,assigned_to,last_message_at").eq("company_id",membership.companyId).in("status",["waiting","ai"]).order("last_message_at",{ascending:false});
  if(role==="agent"&&user)q=q.eq("assigned_to",user.id);
  const {data,error:err}=await q;
  if(err)setError(getArabicErrorMessage(err));else setItems((data??[]) as Item[]);
  setLoading(false);
 },[membership,role,user]);
 useEffect(()=>{void load()},[load]);
 async function take(item:Item){
  if(!user)return;setError("");setNotice("");
  if(role==="agent"){
   const {data,error:err}=await supabase.rpc("claim_conversation",{target_conversation:item.id});
   if(err)setError(getArabicErrorMessage(err));else if(!data)setError("المحادثة لم تعد متاحة للاستلام.");else setNotice("تم استلام المحادثة.");
  }else{
   if(item.status==="waiting" && item.assigned_to && item.assigned_to!==user.id){
    setError("المحادثة مسندة إلى موظف آخر؛ لا يمكن استلامها.");
    return;
   }
   if(item.status==="ai" && item.assigned_to && item.assigned_to!==user.id){
    setError("المحادثة مرتبطة بمستخدم آخر؛ راجع التوزيع قبل الاستلام.");
    return;
   }
   const {data,error:err}=await supabase.from("conversations")
    .update({assigned_to:user.id,status:"human"})
    .eq("id",item.id).eq("company_id",membership!.companyId)
    .is("assigned_to",null).select("id").maybeSingle();
   if(err)setError(getArabicErrorMessage(err));
   else if(!data)setError("تعذر الاستلام؛ ربما استلمها شخص آخر. حدّث القائمة.");
   else{
    await recordAudit(membership!.companyId,"استلام محادثة من قائمة تحويل المساعد","conversation",item.id);
    setNotice("تم استلام المحادثة وإيقاف وضع المساعد لهذه المحادثة. الردود تبقى داخلية إلى حين ربط القنوات الرسمية.");
   }
  }
  await load();
 }
 return <Page>
  <div className="flex items-center justify-between gap-3"><PageHeader title="تحويل المساعد الذكي" subtitle="قائمة متابعة المحادثات التي تحتاج تدخلاً بشرياً أو ما زالت في وضع المساعد."/><button onClick={()=>void load()} aria-label="تحديث" className="rounded-xl border p-2"><RefreshCw className="size-4"/></button></div>
  {error&&<p role="alert" className="rounded-xl bg-destructive/10 p-3 text-xs text-destructive">{error}</p>}{notice&&<p role="status" className="rounded-xl bg-success-soft p-3 text-xs text-success">{notice}</p>}
  <div className="grid grid-cols-2 gap-3 sm:grid-cols-3"><Stat label="قائمة التحويل" value={loading?"—":items.filter(x=>x.status==="waiting").length} note="بانتظار موظف"/><Stat label="حالة المساعد" value={loading?"—":items.filter(x=>x.status==="ai").length} note="تحت المساعدة الآلية"/><Stat label="المعالجة" value="يدوية" note="قواعد التحويل محفوظة كمرجع"/></div>
  <div className="grid gap-6 lg:grid-cols-2"><section><SectionTitle title="طلبات متابعة المساعد الآلي" hint="محادثات محفوظة بحالة انتظار أو مساعدة آلية؛ ليست طلبات بيع أو مطاعم."/><Card className="p-0 sm:p-0">{loading?<p className="p-5 text-sm text-muted-foreground">جارٍ التحميل...</p>:items.length?<ul className="divide-y">{items.map(c=><li key={c.id} className="flex items-center justify-between gap-3 px-4 py-3"><div className="min-w-0"><div className="flex items-center gap-2"><p className="truncate text-sm font-semibold">{c.customer_name}</p><PlatformBadge p={c.platform}/></div><p className="mt-1 flex items-center gap-1 text-xs text-muted-foreground">{c.status==="waiting"?<User className="size-3"/>:<Bot className="size-3"/>}{c.status==="waiting"?"بانتظار موظف":"حالة مساعد آلي"}</p></div><button onClick={()=>void take(c)} className="shrink-0 rounded-xl bg-primary px-3 py-2 text-xs font-semibold text-primary-foreground">استلام</button></li>)}</ul>:<p className="p-6 text-center text-sm text-muted-foreground">لا توجد محادثات ضمن قائمة التحويل.</p>}</Card></section>
  <section><SectionTitle title="قواعد التحويل"/><Card className="p-0 sm:p-0"><ul className="divide-y">{rules.map(([when,then])=><li key={when} className="px-4 py-3"><p className="text-sm font-semibold">{when}</p><p className="mt-1 text-xs text-muted-foreground">← {then}</p></li>)}</ul></Card><p className="mt-3 text-xs leading-6 text-muted-foreground">القواعد هنا توجيهية. الكشف التلقائي عن الشكاوى وتشغيل الذكاء الاصطناعي ينتظر ربط مزود AI واختباره.</p></section></div>
 </Page>;
}

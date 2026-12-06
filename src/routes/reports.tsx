import { createFileRoute } from "@tanstack/react-router";
import { getArabicErrorMessage } from "@/lib/error-messages";
import { useCallback,useEffect,useState } from "react";
import { Card,Page,PageHeader,SectionTitle,Stat } from "@/components/app/ui";
import { useAuth } from "@/lib/auth";
import { supabase } from "@/lib/supabase";
import { pageHead } from "@/lib/seo";
import type { Platform } from "@/lib/demo-data";

export const Route=createFileRoute("/reports")({head:()=>pageHead("التقارير","إحصاءات المحادثات الفعلية لمساحة الشركة."),component:ReportsPage});
const platformLabels:Record<Platform,string>={instagram:"Instagram",facebook:"Facebook",whatsapp:"WhatsApp",tiktok:"TikTok"};
function ReportsPage(){
 const {membership}=useAuth();const [rows,setRows]=useState<{platform:Platform;status:string}[]>([]);const [loading,setLoading]=useState(true);const [error,setError]=useState("");
 const load=useCallback(async()=>{
  if(!membership)return;
  const {data,error:err}=await supabase.from("conversations").select("platform,status").eq("company_id",membership.companyId);
  if(err)setError(getArabicErrorMessage(err));else setRows((data??[]) as {platform:Platform;status:string}[]);
  setLoading(false);
 },[membership]);
 useEffect(()=>{void load()},[load]);
 const platforms=(["instagram","facebook","whatsapp","tiktok"] as Platform[]).map(p=>({platform:p,count:rows.filter(x=>x.platform===p).length}));
 const open=rows.filter(x=>x.status!=="closed").length;const waiting=rows.filter(x=>x.status==="waiting").length;const ai=rows.filter(x=>x.status==="ai").length;
 const max=Math.max(1,...platforms.map(x=>x.count));
 return <Page><PageHeader title="التقارير" subtitle="الأرقام محسوبة من المحادثات المحفوظة في قاعدة البيانات، وليست بيانات تجريبية."/>
 {error&&<p className="rounded-xl bg-destructive/10 p-3 text-xs text-destructive">{error}</p>}
 <div className="grid grid-cols-2 gap-3 sm:grid-cols-4"><Stat label="إجمالي المحادثات" value={loading?"—":rows.length} note="كل الحالات"/><Stat label="محادثات مفتوحة" value={loading?"—":open} note="غير مغلقة"/><Stat label="بانتظار موظف" value={loading?"—":waiting} note="تحتاج متابعة"/><Stat label="تحت المساعد" value={loading?"—":ai} note="حالة مساعدة آلية"/></div>
 <section><SectionTitle title="المحادثات حسب المنصة"/><Card className="space-y-4">{platforms.map(p=><div key={p.platform}><div className="flex justify-between text-xs"><span dir="ltr">{platformLabels[p.platform]}</span><strong>{loading?"—":p.count}</strong></div><div className="mt-2 h-2.5 rounded-full bg-muted"><div className="h-2.5 rounded-full bg-primary" style={{width:`${p.count/max*100}%`}}/></div></div>)}</Card></section>
 <Card><p className="text-sm font-semibold">حدود التقارير الحالية</p><p className="mt-2 text-xs leading-6 text-muted-foreground">هذه التقارير تعرض ما هو محفوظ داخل النظام فقط. لا تعرض أرقام المنصات الخارجية أو المبيعات أو زمن الاستجابة قبل ربط واجهات التواصل وإضافة بيانات الطلبات.</p></Card>
 </Page>;
}

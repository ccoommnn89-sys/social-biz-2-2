import { createFileRoute,Link } from "@tanstack/react-router";
import { useCallback,useEffect,useState } from "react";
import { Card,Page,PageHeader,PlatformBadge,Pill,SectionTitle,Stat,Hero } from "@/components/app/ui";
import { roleLabels,useRole } from "@/lib/role";
import { useAuth } from "@/lib/auth";
import { supabase } from "@/lib/supabase";
import { pageHead } from "@/lib/seo";
import type { Platform } from "@/lib/demo-data";

export const Route=createFileRoute("/")({head:()=>pageHead("لوحة التحكم","نظرة عامة على خدمة العملاء والمبيعات."),component:Dashboard});
type Conversation={id:string;customer_name:string;platform:Platform;status:"ai"|"human"|"waiting"|"closed";last_message_at:string};
const tone={ai:"primary",human:"success",waiting:"warning",closed:"muted"} as const;
const labels={ai:"المساعد الذكي",human:"موظف بشري",waiting:"بانتظار موظف",closed:"مغلقة"};
function Dashboard(){
 const {role}=useRole();const {membership}=useAuth();
 const [items,setItems]=useState<Conversation[]>([]);const [counts,setCounts]=useState({open:0,ai:0,waiting:0,closed:0});const [loading,setLoading]=useState(true);const [error,setError]=useState("");
 const load=useCallback(async()=>{
  if(!membership)return;
  const {data,error:err}=await supabase.from("conversations").select("id,customer_name,platform,status,last_message_at").eq("company_id",membership.companyId).order("last_message_at",{ascending:false}).limit(100);
  if(err){setError(err.message);setLoading(false);return;}
  const rows=(data??[]) as Conversation[];setItems(rows.slice(0,6));setCounts({open:rows.filter(x=>x.status!=="closed").length,ai:rows.filter(x=>x.status==="ai").length,waiting:rows.filter(x=>x.status==="waiting").length,closed:rows.filter(x=>x.status==="closed").length});setLoading(false);
 },[membership]);
 useEffect(()=>{void load()},[load]);
 return <Page>
  <PageHeader title="لوحة التحكم 👋" subtitle={`أنت تتصفح كـ ${roleLabels[role]} · ${membership?.companyName??""}`}/>
  <Hero kicker="مساحة خدمة العملاء الموحّدة" title="ردّ على عملائك وبِع أكثر باحتراف" text="إدارة محادثات الشركة والمنتجات والفريق من مكان واحد."/>
  {error&&<p className="rounded-xl bg-destructive/10 p-3 text-xs text-destructive">{error}</p>}
  <section><SectionTitle title="نظرة عامة" hint="بيانات محفوظة في قاعدة شركتك"/>
   <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4"><Stat label="محادثات مفتوحة" value={loading?"—":counts.open} note="غير مغلقة"/><Stat label="يتولاها المساعد" value={loading?"—":counts.ai} note="حالة المحادثة"/><Stat label="بانتظار موظف" value={loading?"—":counts.waiting} note="تحتاج متابعة"/><Stat label="محادثات مغلقة" value={loading?"—":counts.closed} note="ضمن الشركة"/></div>
  </section>
  <div className="grid gap-6 lg:grid-cols-5"><section className="lg:col-span-3"><SectionTitle title="آخر المحادثات" hint="من قاعدة البيانات"/><Card className="p-0 sm:p-0">{loading?<p className="p-5 text-sm text-muted-foreground">جارٍ التحميل...</p>:items.length?<ul className="divide-y">{items.map(c=><li key={c.id} className="flex items-center justify-between gap-3 px-4 py-3"><div className="min-w-0"><div className="flex items-center gap-2"><p className="truncate text-sm font-semibold">{c.customer_name}</p><PlatformBadge p={c.platform}/></div><p className="mt-1 text-[11px] text-muted-foreground">{new Date(c.last_message_at).toLocaleString("ar-IQ")}</p></div><Pill tone={tone[c.status]}>{labels[c.status]}</Pill></li>)}</ul>:<p className="p-6 text-center text-sm text-muted-foreground">ماكو محادثات بعد. اربط قنوات الشركة حتى تبدأ بالظهور.</p>}</Card></section>
   <section className="lg:col-span-2"><SectionTitle title="اختصارات سريعة"/><Card className="p-0 sm:p-0"><ul className="divide-y">{([["/inbox","فتح صندوق الرسائل"],["/handoff","طلبات التحويل"],["/moderation","مراجعة التعليقات"],["/shifts","الورديات والفريق"],["/knowledge","المنتجات والأسعار"]] as const).map(([to,label])=><li key={to} className="flex items-center justify-between px-4 py-3.5"><span className="text-sm font-semibold">{label}</span><Link to={to} className="rounded-xl bg-secondary px-3 py-2 text-xs font-semibold">فتح</Link></li>)}</ul></Card></section>
  </div>
 </Page>;
}

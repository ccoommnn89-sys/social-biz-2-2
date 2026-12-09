import { createFileRoute,Link } from "@tanstack/react-router";
import { getArabicErrorMessage } from "@/lib/error-messages";
import { useCallback,useEffect,useState } from "react";
import { Card,Page,PageHeader,PlatformBadge,Pill,SectionTitle,Stat,Hero } from "@/components/app/ui";
import { roleLabels,useRole } from "@/lib/role";
import { useAuth } from "@/lib/auth";
import { supabase } from "@/lib/supabase";
import { pageHead } from "@/lib/seo";
import type { Platform } from "@/lib/demo-data";
import { MessageSquare, Bot, Clock3, CheckCircle2, UsersRound, Inbox, ArrowLeft, ShieldCheck, Package, Plug, ShoppingCart, Users, Warehouse, Wallet, ReceiptText, Truck, MessagesSquare, ChartNoAxesCombined, UserRoundCog, Megaphone, BrainCircuit, Bell, CalendarDays, ClipboardList, GitBranch, Settings, Activity } from "lucide-react";

export const Route=createFileRoute("/")({head:()=>pageHead("لوحة التحكم","نظرة عامة على خدمة العملاء والمبيعات."),component:Dashboard});
type Conversation={id:string;customer_name:string;platform:Platform;status:"ai"|"human"|"waiting"|"closed";last_message_at:string};
type AttendanceRow={user_id:string;check_in_at:string;check_out_at:string|null};
type TeamAttendance={user_id:string;display_name:string;check_in_at:string|null;check_out_at:string|null};
const tone={ai:"primary",human:"success",waiting:"warning",closed:"muted"} as const;
const labels={ai:"المساعد الذكي",human:"موظف بشري",waiting:"بانتظار موظف",closed:"مغلقة"};
const baghdadDate=()=>new Intl.DateTimeFormat("en-CA",{timeZone:"Asia/Baghdad",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date());
function Dashboard(){
 const {role}=useRole();const {membership}=useAuth();
 const [items,setItems]=useState<Conversation[]>([]);const [activityRows,setActivityRows]=useState<Conversation[]>([]);const [counts,setCounts]=useState({open:0,ai:0,waiting:0,closed:0});const [loading,setLoading]=useState(true);const [error,setError]=useState("");
 const [teamAttendance,setTeamAttendance]=useState<TeamAttendance[]>([]);const [attendanceLoading,setAttendanceLoading]=useState(false);const [attendanceError,setAttendanceError]=useState("");const [enabledModules,setEnabledModules]=useState<string[]|null>(null);
 const load=useCallback(async()=>{
  if(!membership)return;
  const {data,error:err}=await supabase.from("conversations").select("id,customer_name,platform,status,last_message_at").eq("company_id",membership.companyId).order("last_message_at",{ascending:false}).limit(500);
  if(err){setError(getArabicErrorMessage(err));setLoading(false);return;}
  const rows=(data??[]) as Conversation[];setActivityRows(rows);setItems(rows.slice(0,6));setCounts({open:rows.filter(x=>x.status!=="closed").length,ai:rows.filter(x=>x.status==="ai").length,waiting:rows.filter(x=>x.status==="waiting").length,closed:rows.filter(x=>x.status==="closed").length});setLoading(false);
 },[membership]);
 const loadAttendance=useCallback(async()=>{
  if(!membership||role!=="manager")return;
  setAttendanceLoading(true);setAttendanceError("");
  const [{data:members,error:membersError},{data:records,error:recordsError}]=await Promise.all([
   supabase.from("company_members").select("user_id").eq("company_id",membership.companyId).eq("role","agent"),
   supabase.from("attendance_records").select("user_id,check_in_at,check_out_at").eq("company_id",membership.companyId).eq("work_date",baghdadDate())
  ]);
  if(membersError||recordsError){setAttendanceError(membersError?.message??recordsError?.message??"تعذر تحميل الحضور.");setAttendanceLoading(false);return;}
  const ids=(members??[]).map(member=>member.user_id);
  const [{data:profiles,error:profilesError}]=await Promise.all([
   ids.length?supabase.from("profiles").select("id,display_name,username").in("id",ids):Promise.resolve({data:[],error:null})
  ]);
  if(profilesError){setAttendanceError(profilesError.message);setAttendanceLoading(false);return;}
  const byUser=new Map(((records??[]) as AttendanceRow[]).map(record=>[record.user_id,record]));
  setTeamAttendance(ids.map(user_id=>{
   const profile=profiles?.find(item=>item.id===user_id);const record=byUser.get(user_id);
   return {user_id,display_name:profile?.display_name||profile?.username||"موظف",check_in_at:record?.check_in_at??null,check_out_at:record?.check_out_at??null};
  }).sort((a,b)=>Number(Boolean(b.check_in_at))-Number(Boolean(a.check_in_at))||a.display_name.localeCompare(b.display_name,"ar")));
  setAttendanceLoading(false);
 },[membership,role]);
 useEffect(()=>{void load()},[load]);
 useEffect(()=>{let active=true;if(!membership?.companyId){setEnabledModules(null);return()=>{active=false;};}void supabase.from("company_module_settings").select("module_key").eq("company_id",membership.companyId).eq("enabled",true).then(({data,error})=>{if(active)setEnabledModules(error?[]:(data??[]).map(item=>item.module_key));});return()=>{active=false;};},[membership?.companyId]);
 useEffect(()=>{void loadAttendance()},[loadAttendance]);
 const presentCount=teamAttendance.filter(item=>item.check_in_at&&!item.check_out_at).length;
 const finishedCount=teamAttendance.filter(item=>item.check_in_at&&item.check_out_at).length;
 const absentCount=teamAttendance.filter(item=>!item.check_in_at).length;
 const activityDays=Array.from({length:7},(_,index)=>{
  const date=new Date();date.setDate(date.getDate()-(6-index));
  const key=new Intl.DateTimeFormat("en-CA",{timeZone:"Asia/Baghdad",year:"numeric",month:"2-digit",day:"2-digit"}).format(date);
  const count=activityRows.filter(row=>new Intl.DateTimeFormat("en-CA",{timeZone:"Asia/Baghdad",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date(row.last_message_at))===key).length;
  return {key,label:new Intl.DateTimeFormat("ar-IQ",{timeZone:"Asia/Baghdad",weekday:"short"}).format(date),count};
 });
 const activityMax=Math.max(1,...activityDays.map(day=>day.count));
 return <Page>
  <PageHeader title="لوحة التحكم 👋" subtitle={`أنت تتصفح كـ ${roleLabels[role]} · ${membership?.companyName??""}`}/>
  <div className="mb-1 flex flex-wrap items-center gap-2 text-[11px] text-muted-foreground"><span className="inline-flex items-center gap-1.5 rounded-full border border-primary/15 bg-primary/5 px-3 py-1.5 font-semibold text-primary"><span className="size-1.5 rounded-full bg-primary"/> مساحة العمل نشطة</span><span>ملخص مباشر لعمليات الشركة</span></div>
  <Hero kicker="MADARIK INTELLIGENCE · ذكاء الأعمال" title="إدارة أذكى. رؤية أوضح. قرارات أقوى." text="نعمل على تطوير مركز ذكاء موحّد يحوّل بيانات شركتك إلى مؤشرات وتقارير وتنبيهات تساعدك على فهم الأداء واكتشاف الفرص واتخاذ قرارات أفضل. هذا هو التوجه القادم لمدارك."/>

  <section className="space-y-3">
   <SectionTitle title="الوصول السريع للأقسام" hint="كل أدوات مدارك بأيقونات واضحة وأسماء مباشرة"/>
   <div className="grid grid-cols-3 gap-2.5 sm:grid-cols-4 sm:gap-3 lg:grid-cols-5 xl:grid-cols-6">
    {([
     {to:"/orders",label:"الطلبات",hint:"إدارة ومتابعة",icon:ShoppingCart,moduleKey:"orders",tone:"bg-emerald-50 text-emerald-700"},
     {to:"/daily-orders",label:"طلبات اليوم",hint:"متابعة يومية",icon:CalendarDays,moduleKey:"orders",tone:"bg-teal-50 text-teal-700"},
     {to:"/customers",label:"الزبائن",hint:"ملفات العملاء",icon:Users,moduleKey:"customers",tone:"bg-sky-50 text-sky-700"},
     {to:"/knowledge",label:"المنتجات",hint:"المنتجات والأسعار",icon:Package,moduleKey:"products",tone:"bg-violet-50 text-violet-700"},
     {to:"/purchases",label:"المخزون والمشتريات",hint:"الكميات والتوريد",icon:Warehouse,managerOnly:true,tone:"bg-amber-50 text-amber-700"},
     {to:"/invoices",label:"الفواتير",hint:"فواتير الطلبات",icon:ReceiptText,moduleKey:"orders",tone:"bg-cyan-50 text-cyan-700"},
     {to:"/inbox",label:"الرسائل",hint:"صندوق المحادثات",icon:MessagesSquare,moduleKey:"inbox",tone:"bg-blue-50 text-blue-700"},
     {to:"/reports",label:"التقارير",hint:"نتائج النشاط",icon:ChartNoAxesCombined,moduleKey:"reports",tone:"bg-indigo-50 text-indigo-700"},
     {to:"/team-management",label:"الموظفون",hint:"إدارة الفريق",icon:UserRoundCog,tone:"bg-orange-50 text-orange-700"},
     {to:"/tasks",label:"المهام",hint:"متابعة العمل",icon:ClipboardList,moduleKey:"tasks",tone:"bg-lime-50 text-lime-700"},
     {to:"/business-tools",label:"أدوات الأعمال",hint:"الحملات والخدمات",icon:Megaphone,tone:"bg-pink-50 text-pink-700"},
     {to:"/command-center",label:"ذكاء مدارك",hint:"مركز السيطرة",icon:BrainCircuit,managerOnly:true,moduleKey:"dashboard",tone:"bg-emerald-100 text-emerald-800"},
     {to:"/branches",label:"الفروع",hint:"إدارة المواقع",icon:GitBranch,managerOnly:true,tone:"bg-slate-100 text-slate-700"},
     {to:"/notifications",label:"التنبيهات",hint:"آخر المستجدات",icon:Bell,tone:"bg-rose-50 text-rose-700"},
     {to:"/settings",label:"الإعدادات",hint:"تفضيلات النظام",icon:Settings,tone:"bg-stone-100 text-stone-700"}
    ] as const).filter(item => (!item.managerOnly || role === "manager") && (!item.moduleKey || enabledModules === null || enabledModules.includes(item.moduleKey)) && (role !== "agent" || ["/orders","/daily-orders","/customers","/knowledge","/invoices","/inbox","/tasks","/notifications","/settings"].includes(item.to))).map(item => (
     <Link key={item.to} to={item.to} className="group flex min-h-[118px] flex-col items-center justify-center gap-2 rounded-2xl border border-border/70 bg-card px-2 py-3 text-center shadow-sm transition-all duration-200 hover:-translate-y-0.5 hover:border-primary/35 hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary">
      <span className={`grid size-12 place-items-center rounded-2xl ${item.tone} transition-transform duration-200 group-hover:scale-105`}><item.icon className="size-6" strokeWidth={1.9}/></span>
      <span className="text-xs font-extrabold leading-5 text-foreground">{item.label}</span>
      <span className="text-[10px] leading-4 text-muted-foreground">{item.hint}</span>
     </Link>
    ))}
   </div>
  </section>
  {error&&<p className="rounded-xl bg-destructive/10 p-3 text-xs text-destructive">{error}</p>}
  <section><SectionTitle title="نظرة عامة" hint="بيانات محفوظة في قاعدة شركتك"/>
   <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
    {([
     {label:"محادثات مفتوحة",value:counts.open,status:"open" as const,note:"اضغط لعرض المفتوحة",icon:MessageSquare,tone:"bg-primary/10 text-primary"},
     {label:"يتولاها المساعد",value:counts.ai,status:"ai" as const,note:"اضغط لعرض محادثات المساعد",icon:Bot,tone:"bg-secondary text-secondary-foreground"},
     {label:"بانتظار موظف",value:counts.waiting,status:"waiting" as const,note:"اضغط لمتابعة المنتظرة",icon:Clock3,tone:"bg-amber-50 text-amber-700"},
     {label:"محادثات مغلقة",value:counts.closed,status:"closed" as const,note:"اضغط لعرض المغلقة",icon:CheckCircle2,tone:"bg-green-50 text-green-700"}
    ]).map((item)=><Link key={item.label} to="/inbox" search={{status:item.status}} className="block rounded-2xl text-inherit outline-none transition-transform hover:-translate-y-0.5 focus-visible:ring-2 focus-visible:ring-primary">
     <Card className="relative h-full overflow-hidden border-border/70 bg-card p-4 shadow-sm transition-all duration-200 hover:-translate-y-0.5 hover:border-primary/30 hover:shadow-lg sm:p-5">
     <div className="flex items-start justify-between gap-2"><p className="text-xs font-bold text-foreground">{item.label}</p>{item.status==="open"?<bdi dir="ltr" className="inline-block shrink-0 whitespace-nowrap [unicode-bidi:isolate] text-[10px] font-semibold text-muted-foreground">MADARIK</bdi>:<span dir="ltr" className="inline-block shrink-0 whitespace-nowrap align-baseline text-[10px] font-semibold text-muted-foreground">MADARIK</span>}</div>
     <div className="mt-3 flex justify-center"><div className={`grid size-11 shrink-0 place-items-center rounded-xl ${item.tone}`}><item.icon className="size-5"/></div></div>
     <p className="mt-3 text-center text-2xl font-extrabold tracking-tight tabular-nums">{loading?"—":item.value}</p>
     <p className="mt-2 text-center text-[10px] text-muted-foreground">{item.note}</p>
     </Card></Link>)}
   </div>
  </section>
  <section>
   <SectionTitle title="نشاط المحادثات" hint="آخر 7 أيام · من أحدث 500 محادثة"/>
   <Card className="p-4 sm:p-5">
    <div className="flex h-36 items-end justify-between gap-2 sm:gap-4" role="img" aria-label="مخطط نشاط المحادثات لآخر سبعة أيام">
     {activityDays.map(day=><div key={day.key} className="flex h-full min-w-0 flex-1 flex-col items-center justify-end gap-2">
      <span className="text-[11px] font-bold tabular-nums text-foreground">{loading?"—":day.count}</span>
      <div className="flex h-24 w-full items-end justify-center rounded-lg bg-secondary/70 px-1">
       <div className="w-full max-w-8 rounded-md bg-primary transition-all" style={{height:loading?"0%":`${Math.max(day.count?8:0,day.count/activityMax*100)}%`}}/>
      </div>
      <span className="text-[10px] text-muted-foreground">{day.label}</span>
     </div>)}
    </div>
   </Card>
  </section>
  {role==="manager"&&<section>
   <div className="flex flex-wrap items-center justify-between gap-2"><SectionTitle title="حضور الموظفين اليوم" hint={baghdadDate()}/><Link to="/attendance" className="rounded-xl bg-secondary px-3 py-2 text-xs font-semibold">إدارة الحضور</Link></div>
   {attendanceError&&<p role="alert" className="mb-3 rounded-xl bg-destructive/10 p-3 text-xs text-destructive">{attendanceError}</p>}
   <div className="mb-3 grid grid-cols-3 gap-2 sm:gap-4">
    <Stat label="حاضر الآن" value={attendanceLoading?"—":presentCount} note="مسجل دخول ولم ينصرف"/>
    <Stat label="غائب" value={attendanceLoading?"—":absentCount} note="لم يسجل حضور اليوم"/>
    <Stat label="انصرف" value={attendanceLoading?"—":finishedCount} note="سجل الدخول والخروج"/>
   </div>
   <Card className="p-0 sm:p-0">
    {attendanceLoading?<p className="p-5 text-sm text-muted-foreground">جارٍ تحميل سجل الحضور...</p>:teamAttendance.length?<ul className="divide-y">{teamAttendance.map(person=><li key={person.user_id} className="flex items-center justify-between gap-3 px-4 py-3"><div className="min-w-0"><p className="truncate text-sm font-semibold">{person.display_name}</p><p className="mt-1 text-[11px] text-muted-foreground">{person.check_in_at?`دخول: ${new Date(person.check_in_at).toLocaleTimeString("ar-IQ",{hour:"2-digit",minute:"2-digit"})}`: "لم يسجل حضور اليوم"}{person.check_out_at?` · خروج: ${new Date(person.check_out_at).toLocaleTimeString("ar-IQ",{hour:"2-digit",minute:"2-digit"})}`:""}</p></div><Pill tone={!person.check_in_at?"danger":person.check_out_at?"muted":"success"}>{!person.check_in_at?"غائب":person.check_out_at?"انصرف":"حاضر"}</Pill></li>)}</ul>:<p className="p-6 text-center text-sm text-muted-foreground">لا يوجد موظفون مسجلون في هذه الشركة بعد.</p>}
   </Card>
  </section>}
  <div className="grid gap-5 lg:grid-cols-5"><section className="lg:col-span-3"><SectionTitle title="آخر المحادثات" hint="من قاعدة البيانات"/><Card className="p-0 sm:p-0">{loading?<p className="p-5 text-sm text-muted-foreground">جارٍ التحميل...</p>:items.length?<ul className="divide-y">{items.map(c=><li key={c.id} className="flex items-center justify-between gap-3 px-4 py-3"><div className="min-w-0"><div className="flex items-center gap-2"><p className="truncate text-sm font-semibold">{c.customer_name}</p><PlatformBadge p={c.platform}/></div><p className="mt-1 text-[11px] text-muted-foreground">{new Date(c.last_message_at).toLocaleString("ar-IQ")}</p></div><Pill tone={tone[c.status]}>{labels[c.status]}</Pill></li>)}</ul>:<p className="p-6 text-center text-sm text-muted-foreground">ماكو محادثات بعد. اربط قنوات الشركة حتى تبدأ بالظهور.</p>}</Card></section>
   <section className="lg:col-span-2"><SectionTitle title="اختصارات سريعة"/><Card className="p-0 sm:p-0"><ul className="divide-y">{([
    ["/inbox","صندوق الرسائل الموحّد",Inbox,"bg-primary/10 text-primary"],
    ["/handoff","طلبات التحويل",Bot,"bg-secondary text-secondary-foreground"],
    ["/moderation","مراجعة التعليقات",ShieldCheck,"bg-secondary text-secondary-foreground"],
    ["/shifts","الورديات والفريق",UsersRound,"bg-secondary text-secondary-foreground"],
    ["/knowledge","المنتجات والأسعار",Package,"bg-primary/10 text-primary"],
    ["/integrations","ربط المنصات",Plug,"bg-secondary text-secondary-foreground"]
   ] as const).map(([to,label,Icon,tone])=><li key={to} className="flex items-center gap-3 px-4 py-3.5">
    <span className={`grid size-9 shrink-0 place-items-center rounded-xl ${tone}`}><Icon className="size-4"/></span>
    <span className="min-w-0 flex-1 text-sm font-semibold">{label}</span>
    <Link to={to} aria-label={`فتح ${label}`} className="grid size-8 place-items-center rounded-lg bg-secondary text-secondary-foreground"><ArrowLeft className="size-4"/></Link>
   </li>)}</ul></Card></section>
  </div>
  <section>
   <SectionTitle title="مركز المساعدة" hint="خطوات سريعة للبدء"/>
   <div className="grid gap-3 sm:grid-cols-2">
    <Card className="flex flex-col gap-2 border-border/70 p-4 shadow-sm transition-all duration-200 hover:-translate-y-0.5 hover:border-primary/30 hover:shadow-md"><p className="text-sm font-bold">جهز قنوات التواصل</p><p className="text-xs leading-6 text-muted-foreground">اربط حسابات الشركة من صفحة الربط حتى تتمكن من إدارة الرسائل والقنوات المتاحة.</p><Link to="/integrations" className="mt-1 text-xs font-bold text-primary">إعداد الربط ←</Link></Card>
    <Card className="flex flex-col gap-2 p-4"><p className="text-sm font-bold">نظم منتجاتك وخدماتك</p><p className="text-xs leading-6 text-muted-foreground">أضف المنتجات والأسعار والأسئلة الشائعة حتى تكون معلومات فريقك مرتبة بمكان واحد.</p><Link to="/knowledge" className="mt-2 inline-flex min-h-11 w-full items-center justify-center rounded-xl bg-primary px-4 py-3 text-sm font-bold text-primary-foreground shadow-sm transition-colors hover:bg-primary/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2">إدارة المعلومات ←</Link></Card>
   </div>
  </section>
 </Page>;
}

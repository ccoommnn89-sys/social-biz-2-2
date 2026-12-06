import { createFileRoute,Link } from "@tanstack/react-router";
import { getArabicErrorMessage } from "@/lib/error-messages";
import { useCallback,useEffect,useState } from "react";
import { Card,Page,PageHeader,PlatformBadge,Pill,SectionTitle,Stat,Hero } from "@/components/app/ui";
import { roleLabels,useRole } from "@/lib/role";
import { useAuth } from "@/lib/auth";
import { supabase } from "@/lib/supabase";
import { pageHead } from "@/lib/seo";
import type { Platform } from "@/lib/demo-data";

export const Route=createFileRoute("/")({head:()=>pageHead("لوحة التحكم","نظرة عامة على خدمة العملاء والمبيعات."),component:Dashboard});
type Conversation={id:string;customer_name:string;platform:Platform;status:"ai"|"human"|"waiting"|"closed";last_message_at:string};
type AttendanceRow={user_id:string;check_in_at:string;check_out_at:string|null};
type TeamAttendance={user_id:string;display_name:string;check_in_at:string|null;check_out_at:string|null};
const tone={ai:"primary",human:"success",waiting:"warning",closed:"muted"} as const;
const labels={ai:"المساعد الذكي",human:"موظف بشري",waiting:"بانتظار موظف",closed:"مغلقة"};
const baghdadDate=()=>new Intl.DateTimeFormat("en-CA",{timeZone:"Asia/Baghdad",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date());
function Dashboard(){
 const {role}=useRole();const {membership}=useAuth();
 const [items,setItems]=useState<Conversation[]>([]);const [counts,setCounts]=useState({open:0,ai:0,waiting:0,closed:0});const [loading,setLoading]=useState(true);const [error,setError]=useState("");
 const [teamAttendance,setTeamAttendance]=useState<TeamAttendance[]>([]);const [attendanceLoading,setAttendanceLoading]=useState(false);const [attendanceError,setAttendanceError]=useState("");
 const load=useCallback(async()=>{
  if(!membership)return;
  const {data,error:err}=await supabase.from("conversations").select("id,customer_name,platform,status,last_message_at").eq("company_id",membership.companyId).order("last_message_at",{ascending:false}).limit(100);
  if(err){setError(getArabicErrorMessage(err));setLoading(false);return;}
  const rows=(data??[]) as Conversation[];setItems(rows.slice(0,6));setCounts({open:rows.filter(x=>x.status!=="closed").length,ai:rows.filter(x=>x.status==="ai").length,waiting:rows.filter(x=>x.status==="waiting").length,closed:rows.filter(x=>x.status==="closed").length});setLoading(false);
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
 useEffect(()=>{void loadAttendance()},[loadAttendance]);
 const presentCount=teamAttendance.filter(item=>item.check_in_at&&!item.check_out_at).length;
 const finishedCount=teamAttendance.filter(item=>item.check_in_at&&item.check_out_at).length;
 const absentCount=teamAttendance.filter(item=>!item.check_in_at).length;
 return <Page>
  <PageHeader title="لوحة التحكم 👋" subtitle={`أنت تتصفح كـ ${roleLabels[role]} · ${membership?.companyName??""}`}/>
  <Hero kicker="مساحة خدمة العملاء الموحّدة" title="ردّ على عملائك وبِع أكثر باحتراف" text="إدارة محادثات الشركة والمنتجات والفريق من مكان واحد."/>
  {error&&<p className="rounded-xl bg-destructive/10 p-3 text-xs text-destructive">{error}</p>}
  <section><SectionTitle title="نظرة عامة" hint="بيانات محفوظة في قاعدة شركتك"/>
   <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4"><Stat label="محادثات مفتوحة" value={loading?"—":counts.open} note="غير مغلقة"/><Stat label="يتولاها المساعد" value={loading?"—":counts.ai} note="حالة المحادثة"/><Stat label="بانتظار موظف" value={loading?"—":counts.waiting} note="تحتاج متابعة"/><Stat label="محادثات مغلقة" value={loading?"—":counts.closed} note="ضمن الشركة"/></div>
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
  <div className="grid gap-6 lg:grid-cols-5"><section className="lg:col-span-3"><SectionTitle title="آخر المحادثات" hint="من قاعدة البيانات"/><Card className="p-0 sm:p-0">{loading?<p className="p-5 text-sm text-muted-foreground">جارٍ التحميل...</p>:items.length?<ul className="divide-y">{items.map(c=><li key={c.id} className="flex items-center justify-between gap-3 px-4 py-3"><div className="min-w-0"><div className="flex items-center gap-2"><p className="truncate text-sm font-semibold">{c.customer_name}</p><PlatformBadge p={c.platform}/></div><p className="mt-1 text-[11px] text-muted-foreground">{new Date(c.last_message_at).toLocaleString("ar-IQ")}</p></div><Pill tone={tone[c.status]}>{labels[c.status]}</Pill></li>)}</ul>:<p className="p-6 text-center text-sm text-muted-foreground">ماكو محادثات بعد. اربط قنوات الشركة حتى تبدأ بالظهور.</p>}</Card></section>
   <section className="lg:col-span-2"><SectionTitle title="اختصارات سريعة"/><Card className="p-0 sm:p-0"><ul className="divide-y">{([["/inbox","فتح صندوق الرسائل"],["/handoff","طلبات التحويل"],["/moderation","مراجعة التعليقات"],["/shifts","الورديات والفريق"],["/knowledge","المنتجات والأسعار"]] as const).map(([to,label])=><li key={to} className="flex items-center justify-between px-4 py-3.5"><span className="text-sm font-semibold">{label}</span><Link to={to} className="rounded-xl bg-secondary px-3 py-2 text-xs font-semibold">فتح</Link></li>)}</ul></Card></section>
  </div>
 </Page>;
}

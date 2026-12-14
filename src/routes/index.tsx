import { createFileRoute,Link } from "@tanstack/react-router";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { getArabicErrorMessage } from "@/lib/error-messages";
import { useCallback,useEffect,useState } from "react";
import { Card,Page,PageHeader,PlatformBadge,Pill,SectionTitle,Stat } from "@/components/app/ui";
import { getRoleLabel,useRole } from "@/lib/role";
import { useAuth } from "@/lib/auth";
import { supabase } from "@/lib/supabase";
import { pageHead } from "@/lib/seo";
import type { Platform } from "@/lib/demo-data";
import { MessageSquare, Bot, Clock3, CheckCircle2, UsersRound, Inbox, ArrowLeft, ShieldCheck, Package, Plug, ShoppingCart, Users, Warehouse, Wallet, ReceiptText, Truck, MessagesSquare, ChartNoAxesCombined, UserRoundCog, Megaphone, BrainCircuit, Bell, CalendarDays, ClipboardList, GitBranch, Settings, Activity, CircleGauge, MessageSquareText, WalletCards, Banknote, FileText } from "lucide-react";

export const Route=createFileRoute("/")({head:()=>pageHead("لوحة التحكم","نظرة عامة على خدمة العملاء والمبيعات."),component:Dashboard});
type Conversation={id:string;customer_name:string;platform:Platform;status:"ai"|"human"|"waiting"|"closed";last_message_at:string};
type AttendanceRow={user_id:string;check_in_at:string;check_out_at:string|null};
type TeamAttendance={user_id:string;display_name:string;check_in_at:string|null;check_out_at:string|null};
const tone={ai:"primary",human:"success",waiting:"warning",closed:"muted"} as const;
const labels={ai:"المساعد الذكي",human:"موظف بشري",waiting:"بانتظار موظف",closed:"مغلقة"};
const quickCommands = [
 {to:"/inbox",label:"صندوق الرسائل",hint:"المحادثات والرسائل الواردة",keywords:["رسائل","محادثات","انستغرام","فيسبوك","واتساب"],moduleKey:"inbox",agentAllowed:true},
 {to:"/handoff",label:"طلبات التحويل",hint:"المحادثات المحوّلة للمراجعة",keywords:["تحويل","مساعد ذكي","موظف"],moduleKey:"inbox",agentAllowed:true},
 {to:"/tasks",label:"المهام",hint:"متابعة المهام المسندة",keywords:["مهامي","واجبات","عمل"],moduleKey:"tasks",agentAllowed:true},
 {to:"/attendance",label:"الحضور والانصراف",hint:"متابعة الدوام",keywords:["دوام","بصمة","حضور","انصراف"],agentAllowed:true},
 {to:"/notifications",label:"التنبيهات",hint:"الإشعارات والمتابعات",keywords:["إشعارات","تنبيه"],agentAllowed:true},
 {to:"/tickets",label:"الشكاوى والتذاكر",hint:"متابعة الشكاوى",keywords:["شكوى","تذكرة","دعم"],agentAllowed:true},
 {to:"/subscription",label:"اشتراك الشركة",hint:"الباقة والاشتراك",keywords:["اشتراك","باقة"],agentAllowed:true},
 {to:"/team-management",label:"إدارة الموظفين",hint:"إضافة وإدارة الفريق",keywords:["موظفين","فريق","عاملين"],agentAllowed:true},
 {to:"/team-chat",label:"دردشة الفريق",hint:"المحادثات الداخلية",keywords:["دردشة","فريق","محادثة"],moduleKey:"team_chat",agentAllowed:true},
 {to:"/leave",label:"طلبات الإجازة",hint:"متابعة الإجازات",keywords:["إجازة","عطلة"],agentAllowed:true},
 {to:"/shifts",label:"الورديات",hint:"تنظيم أوقات العمل",keywords:["شفت","مناوبة","ورديات"],agentAllowed:true},
 {to:"/orders",label:"الطلبات",hint:"إدارة ومتابعة الطلبات",keywords:["طلب","طلبات","مبيعات"],moduleKey:"orders",agentAllowed:true},
 {to:"/daily-orders",label:"طلبات اليوم",hint:"متابعة الطلبات اليومية",keywords:["اليوم","طلبات"],moduleKey:"orders",agentAllowed:true},
 {to:"/order-tracking",label:"متابعة استفسارات الزبائن",hint:"متابعة استفسارات الطلبات",keywords:["استفسارات","تتبع","متابعة"],moduleKey:"orders",agentAllowed:true},
 {to:"/invoices",label:"الفواتير",hint:"فواتير الطلبات",keywords:["فاتورة","فواتير"],moduleKey:"orders",agentAllowed:true},
 {to:"/sales",label:"مسار المبيعات",hint:"متابعة فرص البيع",keywords:["بيع","مبيعات"],moduleKey:"sales",agentAllowed:true},
 {to:"/customers",label:"إدارة الزبائن",hint:"ملفات العملاء",keywords:["عميل","زبون","عملاء"],moduleKey:"customers",agentAllowed:false},
 {to:"/knowledge",label:"المنتجات والأسعار",hint:"قاعدة المنتجات والخدمات",keywords:["منتجات","أسعار","خدمات"],moduleKey:"products",agentAllowed:false},
 {to:"/content",label:"المحتوى والجدولة",hint:"إدارة المنشورات ومواعيدها",keywords:["منشورات","جدولة","محتوى"],moduleKey:"content",agentAllowed:false},
 {to:"/moderation",label:"مراجعة التعليقات",hint:"مراجعة التعليقات",keywords:["تعليقات","مراجعة"],moduleKey:"content",agentAllowed:false},
 {to:"/reports",label:"التقارير",hint:"نتائج وتحليلات العمل",keywords:["تقرير","تحليل","أداء"],moduleKey:"reports",agentAllowed:false},
 {to:"/business-tools",label:"أدوات الأعمال",hint:"أدوات إدارة نشاط الشركة",keywords:["أعمال","نشاط","حملات"],agentAllowed:false},
 {to:"/settings",label:"الإعدادات",hint:"إعدادات النظام",keywords:["ضبط","تفضيلات"],agentAllowed:false},
 {to:"/integrations",label:"ربط المنصات",hint:"ربط حسابات التواصل",keywords:["انستغرام","فيسبوك","واتساب","تيك توك","ربط"],moduleKey:"social",managerOnly:true,agentAllowed:false},
 {to:"/branches",label:"الفروع",hint:"إدارة فروع الشركة",keywords:["فرع","فروع"],managerOnly:true,agentAllowed:false},
 {to:"/purchases",label:"المشتريات والمخزون",hint:"الكميات والتوريد",keywords:["مخزون","شراء","مشتريات"],managerOnly:true,agentAllowed:false},
 {to:"/command-center",label:"ذكاء مدارك",hint:"مركز السيطرة",keywords:["ذكاء","سيطرة","تحكم"],moduleKey:"dashboard",managerOnly:true,agentAllowed:false}
] as const;
const baghdadDate=()=>new Intl.DateTimeFormat("en-CA",{timeZone:"Asia/Baghdad",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date());
const baghdadDayRange=()=>{
 const [year,month,day]=baghdadDate().split("-").map(Number);
 const start=Date.UTC(year,month-1,day)-3*60*60*1000;
 return {from:new Date(start).toISOString(),to:new Date(start+24*60*60*1000).toISOString()};
};
const baghdadWeekday=()=>{
 const day=new Intl.DateTimeFormat("en-US",{timeZone:"Asia/Baghdad",weekday:"short"}).format(new Date());
 return ({Sun:0,Mon:1,Tue:2,Wed:3,Thu:4,Fri:5,Sat:6} as Record<string,number>)[day]??0;
};
type MetricCircleProps={label:string;value:string|number;progress:number|null;note:string;icon:typeof CircleGauge;to:"/tasks"|"/attendance"|"/daily-orders"|"/inbox"|"/integrations"};
function MetricCircle({label,value,progress,note,icon:Icon,to}:MetricCircleProps){
 const safeProgress=progress===null?0:Math.max(0,Math.min(100,progress));
 return <Link to={to} className="block min-w-0 rounded-2xl text-inherit outline-none focus-visible:ring-2 focus-visible:ring-primary">
  <Card className="flex h-full flex-col items-center justify-center gap-1.5 border-border/70 bg-card p-2 text-center shadow-card transition-all duration-200 hover:-translate-y-0.5 hover:border-primary/30 hover:bg-card hover:shadow-md sm:gap-2 sm:p-4">
   <div className="relative size-[62px] shrink-0 sm:size-[88px]" role="img" aria-label={progress===null?label+": "+value:label+": "+safeProgress+"%"}>
    <svg viewBox="0 0 100 100" className="size-full -rotate-90" aria-hidden="true">
     <circle cx="50" cy="50" r="42" fill="none" stroke="currentColor" strokeWidth="7" className="text-secondary"/>
     {progress!==null&&<circle cx="50" cy="50" r="42" fill="none" stroke="currentColor" strokeWidth="7" strokeLinecap="round" strokeDasharray={(safeProgress*2.64)+" 264"} className="text-primary transition-all duration-700"/>}
    </svg>
    <div className="absolute inset-0 flex flex-col items-center justify-center gap-0.5">
     <Icon className="size-3.5 text-primary sm:size-4"/>
     <strong className="max-w-full text-[13px] font-extrabold leading-tight text-foreground tabular-nums sm:text-xl">{value}</strong>
    </div>
   </div>
   <p className="text-xs font-extrabold leading-5 text-foreground sm:text-sm">{label}</p>
   <p className="line-clamp-2 text-[9px] leading-3 text-muted-foreground sm:text-[10px] sm:leading-4">{note}</p>
  </Card>
 </Link>;
}
function Dashboard(){
 const {role}=useRole();const {membership,user}=useAuth();
 const [commandQuery,setCommandQuery]=useState("");
 const [items,setItems]=useState<Conversation[]>([]);const [activityRows,setActivityRows]=useState<Conversation[]>([]);const [counts,setCounts]=useState({open:0,ai:0,waiting:0,closed:0});const [loading,setLoading]=useState(true);const [error,setError]=useState("");
 const [teamAttendance,setTeamAttendance]=useState<TeamAttendance[]>([]);const [attendanceLoading,setAttendanceLoading]=useState(false);const [attendanceError,setAttendanceError]=useState("");const [enabledModules,setEnabledModules]=useState<string[]|null>(null);
 const [metrics,setMetrics]=useState<{tasks:number|null;attendance:number|null;orders:number|null;messages:number|null;tasksNote:string;attendanceNote:string}>({tasks:null,attendance:null,orders:null,messages:null,tasksNote:"جارٍ التحميل...",attendanceNote:"جارٍ التحميل..."});
 const [metricsLoading,setMetricsLoading]=useState(true);const [metricsError,setMetricsError]=useState("");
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
 const loadMetrics=useCallback(async()=>{
  if(!membership?.companyId||!user){setMetricsLoading(false);return;}
  setMetricsLoading(true);setMetricsError("");
  const companyId=membership.companyId;const {from,to}=baghdadDayRange();const weekday=baghdadWeekday();
  let ordersQuery=supabase.from("orders").select("id",{count:"exact",head:true}).eq("company_id",companyId).gte("created_at",from).lt("created_at",to);
  if(role==="agent")ordersQuery=ordersQuery.eq(membership.employeeType==="electronic"?"created_by":"assigned_to",user.id);
  let membersQuery=supabase.from("company_members").select("user_id,role").eq("company_id",companyId).in("role",["agent","supervisor"]);
  if(role!=="manager")membersQuery=membersQuery.eq("user_id",user.id);
  const [orderResult,memberResult,scheduleResult,attendanceResult,compensationResult,leaveResult]=await Promise.all([
   ordersQuery,membersQuery,
   supabase.from("employee_shift_schedules").select("user_id,day_of_week,is_working_day,start_time").eq("company_id",companyId).eq("day_of_week",weekday),
   supabase.from("attendance_records").select("user_id,late_minutes,check_in_at").eq("company_id",companyId).eq("work_date",baghdadDate()),
   supabase.from("employee_compensation").select("user_id,late_grace_minutes").eq("company_id",companyId),
   supabase.from("leave_requests").select("user_id").eq("company_id",companyId).eq("status","approved").lte("start_date",baghdadDate()).gte("end_date",baghdadDate())
  ]);
  const taskRows:{id:string;status:string;created_at:string;due_at:string|null;assigned_to:string|null}[]=[];
  let taskError:{message:string}|null=null;
  for(let offset=0;;offset+=500){
   let pageQuery=supabase.from("company_tasks").select("id,status,created_at,due_at,assigned_to").eq("company_id",companyId).or("and(created_at.gte."+from+",created_at.lt."+to+"),and(due_at.gte."+from+",due_at.lt."+to+")").order("created_at",{ascending:false}).range(offset,offset+499);
   if(role==="agent")pageQuery=pageQuery.eq("assigned_to",user.id);
   const result=await pageQuery;
   if(result.error){taskError=result.error;break;}
   const page=(result.data??[]) as typeof taskRows;
   taskRows.push(...page);
   if(page.length<500)break;
  }
  const errors=[orderResult.error,taskError,memberResult.error,scheduleResult.error,attendanceResult.error,compensationResult.error,leaveResult.error].filter((error):error is NonNullable<typeof error>=>error!==null);
  const activeTasks=taskRows.filter(task=>task.status!=="cancelled");
  const completedTasks=activeTasks.filter(task=>task.status==="done").length;
  const taskProgress=activeTasks.length?Math.round(completedTasks/activeTasks.length*100):null;
  const memberIds=new Set((memberResult.data??[]).map(member=>member.user_id));
  const currentTime=new Intl.DateTimeFormat("en-GB",{timeZone:"Asia/Baghdad",hour:"2-digit",minute:"2-digit",hourCycle:"h23"}).format(new Date());
  const minutesOf=(value:string)=>{const [hours,minutes]=value.slice(0,5).split(":").map(Number);return hours*60+minutes;};
  const workingSchedules=(scheduleResult.data??[]).filter(item=>item.is_working_day&&item.start_time&&memberIds.has(item.user_id));
  const onLeaveIds=new Set((leaveResult.data??[]).map(item=>item.user_id));
  const expectedSchedules=workingSchedules.filter(item=>!onLeaveIds.has(item.user_id));
  const scheduled=expectedSchedules.filter(item=>minutesOf(item.start_time)<=minutesOf(currentTime));
  const attendanceByUser=new Map((attendanceResult.data??[]).map(record=>[record.user_id,record]));
  const graceByUser=new Map((compensationResult.data??[]).map(item=>[item.user_id,Number(item.late_grace_minutes??0)]));
  const onTime=scheduled.filter(item=>{
   const record=attendanceByUser.get(item.user_id);
   if(!record?.check_in_at)return false;
   const checkInTime=new Intl.DateTimeFormat("en-GB",{timeZone:"Asia/Baghdad",hour:"2-digit",minute:"2-digit",hourCycle:"h23"}).format(new Date(record.check_in_at));
   return minutesOf(checkInTime)<=minutesOf(item.start_time)+Number(graceByUser.get(item.user_id)??0);
  }).length;
  const attendanceProgress=scheduled.length?Math.round(onTime/scheduled.length*100):null;
  const notes={
   tasksNote:taskError?"تعذر تحميل المهام":activeTasks.length?completedTasks+" من "+activeTasks.length+" مهمة اليوم":"لا توجد مهام مجدولة اليوم",
   attendanceNote:memberResult.error||scheduleResult.error||attendanceResult.error||compensationResult.error||leaveResult.error?"تعذر تحميل بيانات الدوام":!workingSchedules.length?"لا يوجد جدول دوام محدد اليوم":!expectedSchedules.length?"كل الموظفين المجدولين بإجازة معتمدة اليوم":scheduled.length?onTime+" من "+scheduled.length+" موظف ملتزم":"لم يبدأ وقت الدوام المجدول بعد"
  };
  const conversationIds:string[]=[];let conversationError:string|null=null;
  for(let offset=0;;offset+=500){
   let conversationQuery=supabase.from("conversations").select("id").eq("company_id",companyId).range(offset,offset+499);
   if(role==="agent")conversationQuery=conversationQuery.eq("assigned_to",user.id);
   const result=await conversationQuery;
   if(result.error){conversationError=result.error.message;break;}
   const page=result.data??[];conversationIds.push(...page.map(row=>row.id));
   if(page.length<500)break;
  }
  let messageCount:number|null=0;
  if(conversationError)messageCount=null;
  else for(let offset=0;offset<conversationIds.length;offset+=100){
   const batch=conversationIds.slice(offset,offset+100);
   const {count,error:messageError}=await supabase.from("messages").select("id",{count:"exact",head:true}).in("conversation_id",batch).eq("sender_type","customer").gte("created_at",from).lt("created_at",to);
   if(messageError){messageCount=null;errors.push(messageError);break;}
   if(messageCount!==null)messageCount+=count??0;
  }
  setMetrics({tasks:taskError?null:taskProgress,attendance:notes.attendanceNote.startsWith("تعذر")?null:attendanceProgress,orders:orderResult.error?null:orderResult.count??0,messages:messageCount,...notes});
  if(errors.length)setMetricsError(getArabicErrorMessage(errors[0],"تعذر تحميل بعض مؤشرات لوحة التحكم."));
  else if(conversationError)setMetricsError(conversationError);
  setMetricsLoading(false);
 },[membership,user,role]);
 useEffect(()=>{void load()},[load]);
 useEffect(()=>{void loadMetrics()},[loadMetrics]);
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
 const visibleQuickCommands=role?quickCommands.filter(item=>
  (!item.managerOnly||role==="manager")&&
  (role!=="agent"||item.agentAllowed)&&
  (!item.moduleKey||(enabledModules!==null&&enabledModules.includes(item.moduleKey)))
 ):[];
 return <Page>
  <PageHeader title="لوحة التحكم 👋" subtitle={`أنت تتصفح كـ ${getRoleLabel(role,membership?.employeeType)} · ${membership?.companyName??""}`}/>
  <section aria-label="شريط الأوامر السريع" className="space-y-1.5">
   <Command dir="rtl" className="overflow-hidden rounded-2xl border border-border/70 bg-card shadow-card">
    <CommandInput
     value={commandQuery}
     onValueChange={setCommandQuery}
     placeholder="ابحث عن صفحة أو وظيفة داخل مدارك..."
     aria-label="البحث السريع عن صفحات ووظائف مدارك"
     className="h-12 text-sm"
    />
    {commandQuery.trim()&&<CommandList className="max-h-64 border-t border-border/70 px-2 py-1">
     <CommandEmpty>ما لقينا نتيجة مطابقة. جرّب كلمة ثانية.</CommandEmpty>
     <CommandGroup heading="الوصول السريع">
      {visibleQuickCommands.map(item=><CommandItem key={item.to} value={item.label} keywords={[...item.keywords]} asChild>
       <Link to={item.to} onClick={()=>setCommandQuery("")} className="flex w-full items-center justify-between gap-3 py-2.5 text-right">
        <span className="min-w-0"><span className="block text-sm font-semibold">{item.label}</span><span className="mt-0.5 block text-[11px] text-muted-foreground">{item.hint}</span></span>
        <span className="shrink-0 text-xs text-muted-foreground">فتح</span>
       </Link>
      </CommandItem>)}
     </CommandGroup>
    </CommandList>}
   </Command>
   <p className="px-1 text-[10px] text-muted-foreground">اكتب اسم القسم أو كلمة تدل على الوظيفة، واختر النتيجة للانتقال مباشرة.</p>
  </section>
  <div className="mb-1 flex flex-wrap items-center gap-2 text-[11px] text-muted-foreground"><span className="inline-flex items-center gap-1.5 rounded-full border border-primary/15 bg-primary/5 px-3 py-1.5 font-semibold text-primary"><span className="size-1.5 rounded-full bg-primary"/> مساحة العمل نشطة</span><span>ملخص مباشر لعمليات الشركة</span></div>
  <section className="space-y-3">
   <div className="flex flex-wrap items-end justify-between gap-2"><SectionTitle title="مؤشرات العمل اليوم" hint={baghdadDate()}/><span className="text-[10px] text-muted-foreground">تتحدث من بيانات الشركة الفعلية</span></div>
   <div className="grid grid-cols-4 gap-1.5 sm:gap-3">
    <MetricCircle label="نسبة الإنجاز" value={metricsLoading?"—":metrics.tasks===null?"—":metrics.tasks+"%"} progress={metricsLoading?null:metrics.tasks} note={metricsLoading?"جارٍ التحميل":metrics.tasksNote} icon={CircleGauge} to="/tasks"/>
    <MetricCircle label="الالتزام بالدوام" value={metricsLoading?"—":metrics.attendance===null?"—":metrics.attendance+"%"} progress={metricsLoading?null:metrics.attendance} note={metricsLoading?"جارٍ التحميل":metrics.attendanceNote} icon={Clock3} to="/attendance"/>
    <MetricCircle label="طلبات اليوم" value={metricsLoading?"—":metrics.orders===null?"—":metrics.orders.toLocaleString("ar-IQ")} progress={null} note="طلبات مسجلة اليوم" icon={ShoppingCart} to="/daily-orders"/>
    <MetricCircle label="رسائل اليوم" value={metricsLoading?"—":metrics.messages===null?"—":metrics.messages.toLocaleString("ar-IQ")} progress={null} note="رسائل واردة من الزبائن" icon={MessageSquareText} to="/inbox"/>
    <MetricCircle label="المتابعون" value="—" progress={null} note="تظهر البيانات بعد ربط المنصات" icon={UsersRound} to="/integrations"/>
    <MetricCircle label="المنشورات" value="—" progress={null} note="تظهر البيانات بعد ربط المنصات" icon={FileText} to="/integrations"/>
   </div>
   {metricsError&&<p role="status" className="rounded-xl bg-warning/10 px-3 py-2 text-[11px] text-muted-foreground">{metricsError}</p>}
  </section>
  <section className="space-y-3">
   <div className="flex flex-wrap items-end justify-between gap-2"><SectionTitle title="MADARIK WORK CENTER · مركز العمل" hint="أدوات تساعدك بإدارة يومك"/></div>
   <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-2 sm:gap-3 lg:grid-cols-4">
    {([
     {to:"/tasks",label:"مهامي اليوم",hint:"المهام المسندة ومواعيدها",icon:ClipboardList,tone:"bg-lime-50 text-lime-700",moduleKey:"tasks"},
     {to:"/attendance",label:role==="manager"?"متابعة الفريق":"دوامي",hint:"الحضور والانصراف والشفتات",icon:UsersRound,tone:"bg-orange-50 text-orange-700"},
     {to:"/payroll",label:"إدارة الرواتب",hint:"رواتب الموظفين وسجل الصرف",icon:Banknote,tone:"bg-indigo-50 text-indigo-700",managerOnly:true},
     {to:"/notifications",label:"التنبيهات المهمة",hint:"آخر التنبيهات والمتابعات",icon:Bell,tone:"bg-rose-50 text-rose-700"},
     {to:"/employee-account",label:"كشف راتبي",hint:"راتبي ومستحقاتي وسجل الاستلام",icon:WalletCards,tone:"bg-emerald-50 text-emerald-700",agentOnly:true}
    ] as const).filter(item=>(!item.moduleKey||enabledModules===null||enabledModules.includes(item.moduleKey))&&(role!=="agent"||["/tasks","/attendance","/notifications","/employee-account"].includes(item.to))&&(!("agentOnly" in item)||role==="agent")&&(!("managerOnly" in item)||role==="manager")).map(item=><Link key={item.to} to={item.to} className="group flex min-h-[104px] items-center gap-3 rounded-2xl border border-border/70 bg-card p-3 shadow-sm transition-all hover:-translate-y-0.5 hover:border-primary/30 hover:shadow-md sm:min-h-[112px] sm:p-4">
     <span className={`grid size-10 shrink-0 place-items-center rounded-xl ring-1 ring-inset ring-black/5 shadow-sm ${item.tone}`}><item.icon className="size-5"/></span>
     <span className="min-w-0"><span className="block text-xs font-extrabold leading-5 text-foreground">{item.label}</span><span className="mt-1 block text-[10px] leading-4 text-muted-foreground">{item.hint}</span></span>
     <ArrowLeft className="ms-auto size-4 shrink-0 text-muted-foreground transition-transform group-hover:-translate-x-1"/>
    </Link>)}
   </div>
  </section>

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
      <span className={`grid size-12 place-items-center rounded-2xl ring-1 ring-inset ring-black/5 shadow-sm ${item.tone} transition-all duration-200 group-hover:scale-105 group-hover:shadow-md`}><item.icon className="size-6" strokeWidth={1.9}/></span>
      <span className="text-xs font-extrabold leading-5 text-foreground">{item.label}</span>
      <span className="text-[10px] leading-4 text-muted-foreground">{item.hint}</span>
     </Link>
    ))}
   </div>
  </section>
  {error&&<p className="rounded-xl bg-destructive/10 p-3 text-xs text-destructive">{error}</p>}
  <section><SectionTitle title="نظرة عامة على المحادثات" hint="بيانات محفوظة في قاعدة شركتك"/>
   <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
    {([
     {label:"محادثات مفتوحة",value:counts.open,status:"open" as const,note:"اضغط لعرض المفتوحة",icon:MessageSquare,tone:"bg-blue-50 text-blue-700"},
     {label:"يتولاها المساعد",value:counts.ai,status:"ai" as const,note:"اضغط لعرض محادثات المساعد",icon:Bot,tone:"bg-violet-50 text-violet-700"},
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
    ["/inbox","صندوق الرسائل الموحّد",Inbox,"bg-blue-50 text-blue-700"],
    ["/handoff","طلبات التحويل",Bot,"bg-violet-50 text-violet-700"],
    ["/moderation","مراجعة التعليقات",ShieldCheck,"bg-rose-50 text-rose-700"],
    ["/shifts","الورديات والفريق",UsersRound,"bg-indigo-50 text-indigo-700"],
    ["/knowledge","المنتجات والأسعار",Package,"bg-violet-50 text-violet-700"],
    ["/integrations","ربط المنصات",Plug,"bg-sky-50 text-sky-700"]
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

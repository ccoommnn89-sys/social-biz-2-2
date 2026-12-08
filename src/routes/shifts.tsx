import { createFileRoute } from "@tanstack/react-router";
import { getArabicErrorMessage } from "@/lib/error-messages";
import { useCallback,useEffect,useState } from "react";
import { Card,Page,PageHeader,Pill,SectionTitle } from "@/components/app/ui";
import { useAuth } from "@/lib/auth";
import { useRole } from "@/lib/role";
import { supabase } from "@/lib/supabase";
import { recordAudit } from "@/lib/audit";
import { pageHead } from "@/lib/seo";

export const Route=createFileRoute("/shifts")({head:()=>pageHead("الورديات والتوزيع","جدول دوام الفريق المحفوظ."),component:ShiftsPage});
const days=["الأحد","الاثنين","الثلاثاء","الأربعاء","الخميس","الجمعة","السبت"];
type Member={user_id:string;role:string;display_name:string};
type Shift={id:string;user_id:string;weekday:number;starts_at:string;ends_at:string;is_active:boolean;name?:string};
export function ShiftsPage(){
 const {membership,user}=useAuth();const {role}=useRole();const canManage=role==="manager"||role==="supervisor";
 const [members,setMembers]=useState<Member[]>([]);const [shifts,setShifts]=useState<Shift[]>([]);
 const [selectedUser,setSelectedUser]=useState("");const [day,setDay]=useState("0");const [start,setStart]=useState("09:00");const [end,setEnd]=useState("17:00");
 const [busy,setBusy]=useState(false);const [error,setError]=useState("");const [notice,setNotice]=useState("");
 const load=useCallback(async()=>{
  if(!membership||!user)return;
  const [m,s]=await Promise.all([
   supabase.from("company_members").select("user_id,role").eq("company_id",membership.companyId),
   supabase.from("shifts").select("id,user_id,weekday,starts_at,ends_at,is_active").eq("company_id",membership.companyId).order("weekday").order("starts_at")
  ]);
  if(m.error||s.error){setError(m.error?.message??s.error?.message??"تعذر التحميل");return;}
  const ids=(m.data??[]).map(x=>x.user_id);
  const {data:p}=ids.length?await supabase.from("profiles").select("id,display_name").in("id",ids):{data:[] as {id:string;display_name:string}[]};
  const people=(m.data??[]).map(x=>({user_id:x.user_id,role:x.role,display_name:p?.find(y=>y.id===x.user_id)?.display_name||"عضو فريق"}));
  setMembers(people);setShifts((s.data??[]).map(x=>({...x,name:people.find(y=>y.user_id===x.user_id)?.display_name??"عضو فريق"})));
  if(!selectedUser)setSelectedUser(user.id);
 },[membership,user,selectedUser]);
 useEffect(()=>{void load()},[load]);
 async function add(e:React.FormEvent){
  e.preventDefault();if(!membership||!selectedUser)return;
  if(start>=end){setError("وقت نهاية الوردية يجب أن يكون بعد بدايتها.");return;}
  setBusy(true);setError("");setNotice("");
  const {error:err}=await supabase.from("shifts").insert({company_id:membership.companyId,user_id:selectedUser,weekday:Number(day),starts_at:start,ends_at:end});
  if(err)setError(getArabicErrorMessage(err));else{await recordAudit(membership.companyId,"إضافة وردية","shift");setNotice("تم حفظ الوردية.");await load();}
  setBusy(false);
 }
 async function remove(id:string){
  const {error:err}=await supabase.from("shifts").delete().eq("id",id);
  if(err)setError(getArabicErrorMessage(err));else{await recordAudit(membership!.companyId,"حذف وردية","shift",id);setNotice("تم حذف الوردية.");await load();}
 }
 const shown=canManage?shifts:shifts.filter(s=>s.user_id===user?.id);
 return <Page>
  <PageHeader title="الورديات والتوزيع" subtitle="جدول دوام الفريق محفوظ في قاعدة بيانات الشركة."/>
  {error&&<p role="alert" className="rounded-xl bg-destructive/10 p-3 text-xs text-destructive">{error}</p>}
  {notice&&<p role="status" className="rounded-xl bg-success-soft p-3 text-xs text-success">{notice}</p>}
  {canManage&&<Card><SectionTitle title="إضافة وردية"/>
   <form onSubmit={add} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
    <select value={selectedUser} onChange={e=>setSelectedUser(e.target.value)} className="rounded-xl border bg-background px-3 py-3 text-sm">{members.map(m=><option key={m.user_id} value={m.user_id}>{m.display_name} · {m.role==="manager"?"مدير":m.role==="supervisor"?"مشرف":"موظف"}</option>)}</select>
    <select value={day} onChange={e=>setDay(e.target.value)} className="rounded-xl border bg-background px-3 py-3 text-sm">{days.map((d,i)=><option key={d} value={i}>{d}</option>)}</select>
    <input type="time" value={start} onChange={e=>setStart(e.target.value)} className="rounded-xl border bg-background px-3 py-3 text-sm"/>
    <input type="time" value={end} onChange={e=>setEnd(e.target.value)} className="rounded-xl border bg-background px-3 py-3 text-sm"/>
    <button disabled={busy||!members.length} className="rounded-xl bg-primary px-4 py-3 text-sm font-bold text-primary-foreground disabled:opacity-50">{busy?"جارٍ الحفظ...":"حفظ الوردية"}</button>
   </form>
  </Card>}
  <section><SectionTitle title={canManage?"جدول الفريق":"وردياتي"} hint={shown.length+" وردية"}/>
   <Card className="overflow-x-auto p-0 sm:p-0">{shown.length?<table className="w-full min-w-[560px] text-sm"><thead><tr className="border-b text-xs text-muted-foreground"><th className="px-4 py-3 text-start">الموظف</th><th className="px-4 py-3 text-start">اليوم</th><th className="px-4 py-3 text-start">من</th><th className="px-4 py-3 text-start">إلى</th>{canManage&&<th className="px-4 py-3"/>}</tr></thead><tbody className="divide-y">{shown.map(s=><tr key={s.id}><td className="px-4 py-3 font-semibold">{s.name}</td><td className="px-4 py-3">{days[s.weekday]}</td><td className="px-4 py-3">{s.starts_at.slice(0,5)}</td><td className="px-4 py-3">{s.ends_at.slice(0,5)}</td>{canManage&&<td className="px-4 py-3"><button onClick={()=>void remove(s.id)} className="text-xs text-destructive">حذف</button></td>}</tr>)}</tbody></table>:<p className="p-6 text-center text-sm text-muted-foreground">لا توجد ورديات محفوظة بعد.</p>}</Card>
  </section>
  <Card><div className="flex items-center justify-between gap-3"><p className="text-sm font-semibold">التوزيع التلقائي للمحادثات</p><Pill tone="success">مفعّل في قاعدة البيانات</Pill></div><p className="mt-2 text-xs leading-6 text-muted-foreground">يتم توزيع المحادثة الجديدة على موظف داخل ورديته عند إدخالها للنظام، وتُراجع الإسنادات كل ٥ دقائق لنقل المحادثات عند انتهاء الدوام. استقبال الرسائل من المنصات نفسها ينتظر إكمال الربط الرسمي.</p></Card>
 </Page>;
}

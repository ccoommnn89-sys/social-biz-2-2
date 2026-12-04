import { createFileRoute } from "@tanstack/react-router";
import { useCallback,useEffect,useState } from "react";
import { Card,Page,PageHeader,Pill } from "@/components/app/ui";
import { useAuth } from "@/lib/auth";
import { useRole } from "@/lib/role";
import { supabase } from "@/lib/supabase";
import { pageHead } from "@/lib/seo";

export const Route=createFileRoute("/companies")({
 head:()=>pageHead("مساحات الشركات","مساحات العمل التي تملك عضوية فيها."),
 component:CompaniesPage,
});
type Company={id:string;name:string;business_type:string;role:string};
function CompaniesPage(){
 const {user,membership,createWorkspace}=useAuth();const {role}=useRole();
 const [items,setItems]=useState<Company[]>([]);const [name,setName]=useState("");const [busy,setBusy]=useState(false);const [error,setError]=useState("");const [notice,setNotice]=useState("");
 const load=useCallback(async()=>{
  if(!user)return;
  const {data:members,error:err}=await supabase.from("company_members").select("company_id,role").eq("user_id",user.id);
  if(err){setError(err.message);return;}
  const ids=(members??[]).map(m=>m.company_id);
  if(!ids.length){setItems([]);return;}
  const {data:companies,error:companyErr}=await supabase.from("companies").select("id,name,business_type").in("id",ids);
  if(companyErr){setError(companyErr.message);return;}
  setItems((companies??[]).map(c=>({...c,role:members?.find(m=>m.company_id===c.id)?.role??"agent"})));
 },[user]);
 useEffect(()=>{void load()},[load]);
 async function add(e:React.FormEvent){
  e.preventDefault();if(!name.trim())return;setBusy(true);setError("");setNotice("");
  try{await createWorkspace(name);setName("");setNotice("تم إنشاء مساحة الشركة وإضافتك مديراً لها.");await load();}
  catch(err){setError(err instanceof Error?err.message:"تعذر إنشاء الشركة");}
  setBusy(false);
 }
 return <Page>
  <PageHeader title="مساحات الشركات" subtitle="بيانات كل شركة وفريقها ومنتجاتها معزولة عن الشركات الأخرى."/>
  {error&&<p role="alert" className="rounded-xl bg-destructive/10 p-3 text-xs text-destructive">{error}</p>}
  {notice&&<p role="status" className="rounded-xl bg-success-soft p-3 text-xs text-success">{notice}</p>}
  {role==="manager"&&<Card><p className="mb-3 font-semibold">إنشاء مساحة شركة جديدة</p><form onSubmit={add} className="flex flex-col gap-2 sm:flex-row"><input required minLength={2} value={name} onChange={e=>setName(e.target.value)} placeholder="اسم الشركة أو المتجر" className="min-w-0 flex-1 rounded-xl border bg-background px-3 py-3 text-sm"/><button disabled={busy} className="rounded-xl bg-primary px-5 py-3 text-sm font-bold text-primary-foreground disabled:opacity-50">{busy?"جارٍ الإنشاء...":"＋ إنشاء شركة"}</button></form></Card>}
  <div className="grid gap-3 sm:grid-cols-2">{items.map(c=><Card key={c.id}><div className="flex items-start justify-between gap-2"><div><p className="font-semibold">{c.name}</p><p className="mt-1 text-xs text-muted-foreground">{c.business_type==="general"?"نشاط تجاري":c.business_type}</p></div><Pill tone={c.role==="manager"?"primary":c.role==="supervisor"?"success":"muted"}>{c.role==="manager"?"مدير":c.role==="supervisor"?"مشرف":"موظف"}</Pill></div><p className="mt-4 text-[11px] text-muted-foreground">{c.id===membership?.companyId?"مساحة العمل الحالية":"عضوية محفوظة"}</p></Card>)}</div>
  {!items.length&&<Card><p className="text-center text-sm text-muted-foreground">لا توجد مساحات شركات مرتبطة بحسابك.</p></Card>}
 </Page>;
}

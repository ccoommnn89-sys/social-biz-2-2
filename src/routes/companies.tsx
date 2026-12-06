import { createFileRoute } from "@tanstack/react-router";
import { useCallback,useEffect,useState } from "react";
import { Card,Page,PageHeader,Pill,SectionTitle } from "@/components/app/ui";
import { useAuth } from "@/lib/auth";
import { useRole } from "@/lib/role";
import { supabase } from "@/lib/supabase";
import { pageHead } from "@/lib/seo";

export const Route=createFileRoute("/companies")({head:()=>pageHead("مساحات الشركات","إدارة الشركات وأعضاء الفريق."),component:CompaniesPage});
type Company={id:string;name:string;business_type:string;role:string};
type Member={user_id:string;role:string;display_name:string;username:string|null};\ntype BusinessCategory={code:string;label_ar:string;subtypes:string[]};
function CompaniesPage(){
 const {user,membership,createWorkspace}=useAuth();const {role}=useRole();
 const [items,setItems]=useState<Company[]>([]);const [members,setMembers]=useState<Member[]>([]);
 const [name,setName]=useState("");const [username,setUsername]=useState("");\n const [categories,setCategories]=useState<BusinessCategory[]>([]);const [businessCategory,setBusinessCategory]=useState("food_restaurants");const [businessSubtype,setBusinessSubtype]=useState("");const [customActivityName,setCustomActivityName]=useState("");const [email,setEmail]=useState("");const [tempPassword,setTempPassword]=useState("");const [memberRole,setMemberRole]=useState("agent");
 const [busy,setBusy]=useState(false);const [error,setError]=useState("");const [notice,setNotice]=useState("");
 const load=useCallback(async()=>{
  if(!user)return;
  const {data:memberships,error:err}=await supabase.from("company_members").select("company_id,role").eq("user_id",user.id);
  if(err){setError(err.message);return;}
  const ids=(memberships??[]).map(m=>m.company_id);
  if(ids.length){const {data:companies,error:companyErr}=await supabase.from("companies").select("id,name,business_type").in("id",ids);if(companyErr)setError(companyErr.message);else setItems((companies??[]).map(c=>({...c,role:memberships?.find(m=>m.company_id===c.id)?.role??"agent"})));}
  else setItems([]);
  if(membership&&role!=="agent"){
   const {data:team,error:teamErr}=await supabase.from("company_members").select("user_id,role").eq("company_id",membership.companyId);
   if(teamErr)setError(teamErr.message);else{
    const userIds=(team??[]).map(x=>x.user_id);
    const {data:profiles}=userIds.length?await supabase.from("profiles").select("id,display_name,username").in("id",userIds):{data:[] as {id:string;display_name:string;username:string|null}[]};
    setMembers((team??[]).map(m=>({user_id:m.user_id,role:m.role,display_name:profiles?.find(p=>p.id===m.user_id)?.display_name||"عضو فريق",username:profiles?.find(p=>p.id===m.user_id)?.username??null})));
   }
  }else setMembers([]);
 },[user,membership,role]);
 useEffect(()=>{void load()},[load]);\n useEffect(()=>{let active=true;void supabase.from("business_category_catalog").select("code,label_ar,subtypes").eq("is_active",true).order("sort_order").then(({data,error})=>{if(active&&!error)setCategories((data??[]) as BusinessCategory[])});return()=>{active=false}},[]);
 async function addCompany(e:React.FormEvent){e.preventDefault();if(!name.trim())return;setBusy(true);setError("");setNotice("");try{await createWorkspace(name,businessCategory,businessSubtype||undefined,businessCategory==="other"?customActivityName:undefined);setName("");setBusinessSubtype("");setCustomActivityName("");setNotice("تم إنشاء مساحة الشركة مع تصنيف النشاط والفرع الرئيسي ووحداته الافتراضية.");await load();}catch(err){setError(err instanceof Error?err.message:"تعذر إنشاء الشركة");}setBusy(false);}
 async function removeMember(memberUserId:string){
  if(!membership||!window.confirm("تأكيد إزالة هذا العضو من الشركة؟"))return;
  setBusy(true);setError("");setNotice("");
  const {data,error:err}=await supabase.functions.invoke("remove-company-member",{body:{companyId:membership.companyId,memberUserId}});
  if(err)setError(err.message);else if(data?.error)setError(data.error);else{setNotice("تمت إزالة العضو من هذه الشركة. حسابه الشخصي لم يُحذف.");await load();}
  setBusy(false);
 }
 async function addMember(e:React.FormEvent){
  e.preventDefault();if(!membership||!username.trim()||!name.trim()||tempPassword.length<8)return;
  setBusy(true);setError("");setNotice("");
  const {data,error:err}=await supabase.functions.invoke("create-company-member",{body:{companyId:membership.companyId,username:username.trim().toLowerCase(),email:email.trim()||null,password:tempPassword,displayName:name.trim(),role:memberRole}});
  if(err)setError(err.message);else if(data?.error)setError(data.error);else{
   setEmail("");setUsername("");setName("");setTempPassword("");
   setNotice("تم إنشاء حساب الموظف. سلّمه اسم المستخدم وكلمة المرور المؤقتة بشكل آمن.");await load();
  }
  setBusy(false);
 }
 return <Page>
  <PageHeader title="مساحات الشركات" subtitle="بيانات كل شركة وفريقها ومنتجاتها معزولة عن الشركات الأخرى."/>
  {error&&<p role="alert" className="rounded-xl bg-destructive/10 p-3 text-xs text-destructive">{error}</p>}{notice&&<p role="status" className="rounded-xl bg-success-soft p-3 text-xs text-success">{notice}</p>}
  {role==="manager"&&<Card><p className="mb-3 font-semibold">إنشاء مساحة شركة جديدة</p><form onSubmit={addCompany} className="grid gap-2 sm:grid-cols-2"><input required minLength={2} value={name} onChange={e=>setName(e.target.value)} placeholder="اسم الشركة أو المتجر" className="min-w-0 rounded-xl border bg-background px-3 py-3 text-sm"/><select required value={businessCategory} onChange={e=>{setBusinessCategory(e.target.value);setBusinessSubtype("");}} className="rounded-xl border bg-background px-3 py-3 text-sm"><option value="" disabled>اختر النشاط التجاري</option>{categories.map(item=><option key={item.code} value={item.code}>{item.label_ar}</option>)}</select>{businessCategory!=="other"&&<select value={businessSubtype} onChange={e=>setBusinessSubtype(e.target.value)} className="rounded-xl border bg-background px-3 py-3 text-sm sm:col-span-2"><option value="">النوع الفرعي (اختياري)</option>{(categories.find(item=>item.code===businessCategory)?.subtypes??[]).map(item=><option key={item} value={item}>{item}</option>)}</select>}{businessCategory==="other"&&<input required minLength={2} maxLength={120} value={customActivityName} onChange={e=>setCustomActivityName(e.target.value)} placeholder="اكتب اسم النشاط التجاري" className="rounded-xl border bg-background px-3 py-3 text-sm sm:col-span-2"/>}<button disabled={busy||categories.length===0} className="rounded-xl bg-primary px-5 py-3 text-sm font-bold text-primary-foreground disabled:opacity-50 sm:col-span-2">{busy?"جارٍ الإنشاء...":"＋ إنشاء مساحة بالنشاط المختار"}</button></form></Card>}
  <div className="grid gap-3 sm:grid-cols-2">{items.map(c=><Card key={c.id}><div className="flex items-start justify-between gap-2"><div><p className="font-semibold">{c.name}</p><p className="mt-1 text-xs text-muted-foreground">{categories.find(item=>item.code===c.business_type)?.label_ar??(c.business_type==="general"?"نشاط تجاري":c.business_type)}</p></div><Pill tone={c.role==="manager"?"primary":c.role==="supervisor"?"success":"muted"}>{c.role==="manager"?"مدير":c.role==="supervisor"?"مشرف":"موظف"}</Pill></div><p className="mt-4 text-[11px] text-muted-foreground">{c.id===membership?.companyId?"مساحة العمل الحالية":"عضوية محفوظة"}</p></Card>)}</div>
  {role!=="agent"&&membership&&<section><SectionTitle title="فريق الشركة" hint={members.length+" عضو"}/><Card className="p-0 sm:p-0"><ul className="divide-y">{members.map(m=><li key={m.user_id} className="flex items-center justify-between gap-3 px-4 py-3"><div><p className="text-sm font-semibold">{m.display_name}</p><p className="text-[10px] text-muted-foreground">{m.username ? "اسم المستخدم: "+m.username : m.user_id===user?.id ? "حسابك" : "عضو الشركة"}</p></div><div className="flex items-center gap-2"><Pill tone={m.role==="manager"?"primary":m.role==="supervisor"?"success":"muted"}>{m.role==="manager"?"مدير":m.role==="supervisor"?"مشرف":"موظف"}</Pill>{m.user_id!==user?.id&&((role==="manager"&&m.role!=="manager")||(role==="supervisor"&&m.role==="agent"))&&<button type="button" disabled={busy} onClick={()=>void removeMember(m.user_id)} className="rounded-lg border px-2 py-1 text-[11px] text-destructive disabled:opacity-50">إزالة</button>}</div></li>)}</ul></Card>
   {(role==="manager"||role==="supervisor")&&<Card><p className="mb-1 font-semibold">{role==="manager"?"إنشاء حساب موظف أو مشرف":"إنشاء حساب موظف"}</p><p className="mb-3 text-xs text-muted-foreground">أنشئ لكل شخص حساب دخول مستقل وكلمة مرور أولية. لا تستخدم كلمة مرورك الشخصية.</p><form onSubmit={addMember} className="grid gap-2 sm:grid-cols-2"><input required minLength={2} value={name} onChange={e=>setName(e.target.value)} placeholder="اسم الموظف الكامل" className="min-w-0 rounded-xl border bg-background px-3 py-3 text-sm"/><input required minLength={3} maxLength={24} pattern="[A-Za-z0-9][A-Za-z0-9._-]{2,23}" value={username} onChange={e=>setUsername(e.target.value.toLowerCase())} placeholder="اسم المستخدم للموظف" className="min-w-0 rounded-xl border bg-background px-3 py-3 text-sm"/><input type="email" value={email} onChange={e=>setEmail(e.target.value)} placeholder="بريد للتواصل (اختياري)" className="min-w-0 rounded-xl border bg-background px-3 py-3 text-sm"/><input required minLength={8} type="password" value={tempPassword} onChange={e=>setTempPassword(e.target.value)} placeholder="كلمة مرور أولية (8 أحرف على الأقل)" className="min-w-0 rounded-xl border bg-background px-3 py-3 text-sm"/><select value={memberRole} onChange={e=>setMemberRole(e.target.value)} className="rounded-xl border bg-background px-3 py-3 text-sm"><option value="agent">موظف</option>{role==="manager"&&<option value="supervisor">مشرف</option>}</select><button disabled={busy} className="rounded-xl bg-primary px-4 py-3 text-sm font-bold text-primary-foreground sm:col-span-2">{busy?"جارٍ إنشاء الحساب...":"＋ إنشاء الحساب وإضافته للفريق"}</button></form><p className="mt-2 text-[11px] text-muted-foreground">يدخل الموظف باسم المستخدم وكلمة المرور. اسم المستخدم 3–24 حرفاً إنجليزياً أو رقماً، والبريد اختياري للتواصل. المشرف يستطيع إنشاء موظف فقط.</p></Card>}
  </section>}
 </Page>;
}

import { createFileRoute } from "@tanstack/react-router";
import { getArabicErrorMessage } from "@/lib/error-messages";
import { useCallback,useEffect,useState } from "react";
import { Card,Page,PageHeader,Pill,SectionTitle } from "@/components/app/ui";
import { useAuth } from "@/lib/auth";
import { useRole } from "@/lib/role";
import { supabase } from "@/lib/supabase";
import { pageHead } from "@/lib/seo";

export const Route=createFileRoute("/companies")({head:()=>pageHead("مساحات الشركات","إدارة الشركات وأعضاء الفريق."),component:CompaniesPage});
type Company={id:string;name:string;business_type:string;role:string};
type Member={user_id:string;role:string;display_name:string;username:string|null};
type BusinessCategory={code:string;label_ar:string;subtypes:string[]};
type BusinessUnit={id:string;category_code:string;subtype:string|null;custom_activity_name:string|null;is_primary:boolean};
type Branch={id:string;name:string;address:string|null;is_default:boolean;is_active:boolean};
function CompaniesPage(){
 const {user,membership,createWorkspace,loading}=useAuth();const {role}=useRole();
 const [items,setItems]=useState<Company[]>([]);const [members,setMembers]=useState<Member[]>([]);
 const [name,setName]=useState("");const [username,setUsername]=useState("");
 const [categories,setCategories]=useState<BusinessCategory[]>([]);const [businessCategory,setBusinessCategory]=useState("food_restaurants");const [businessSubtype,setBusinessSubtype]=useState("");const [customActivityName,setCustomActivityName]=useState("");
 const [businessUnits,setBusinessUnits]=useState<BusinessUnit[]>([]);const [branches,setBranches]=useState<Branch[]>([]);const [unitCategory,setUnitCategory]=useState("food_restaurants");const [unitSubtype,setUnitSubtype]=useState("");const [unitCustomName,setUnitCustomName]=useState("");const [makePrimary,setMakePrimary]=useState(false);const [branchName,setBranchName]=useState("");const [branchAddress,setBranchAddress]=useState("");const [email,setEmail]=useState("");const [tempPassword,setTempPassword]=useState("");const [memberRole,setMemberRole]=useState("agent");
 const [busy,setBusy]=useState(false);const [error,setError]=useState("");const [notice,setNotice]=useState("");const [isPlatformAdmin,setIsPlatformAdmin]=useState<boolean|null>(null);
 useEffect(()=>{let active=true;if(!user){setIsPlatformAdmin(false);return;}void supabase.from("platform_admins").select("user_id").eq("user_id",user.id).maybeSingle().then(({data,error})=>{if(active)setIsPlatformAdmin(!error&&Boolean(data));});return()=>{active=false}},[user?.id]);
 const load=useCallback(async()=>{
  if(!user||isPlatformAdmin!==true)return;
  if(membership){
   const [{data:units},{data:branchRows}]=await Promise.all([
    supabase.from("company_business_units").select("id,category_code,subtype,custom_activity_name,is_primary").eq("company_id",membership.companyId).order("created_at"),
    supabase.from("company_branches").select("id,name,address,is_default,is_active").eq("company_id",membership.companyId).order("created_at")
   ]);
   setBusinessUnits((units??[]) as BusinessUnit[]);setBranches((branchRows??[]) as Branch[]);
  }else{setBusinessUnits([]);setBranches([]);}
  if(isPlatformAdmin){const {data:companies,error:companyErr}=await supabase.from("companies").select("id,name,business_type").order("created_at",{ascending:false});if(companyErr)setError(getArabicErrorMessage(companyErr));else setItems((companies??[]).map(c=>({...c,role:"platform_admin"})));}
  else{const {data:memberships,error:err}=await supabase.from("company_members").select("company_id,role").eq("user_id",user.id);if(err){setError(getArabicErrorMessage(err));return;}const ids=(memberships??[]).map(m=>m.company_id);if(ids.length){const {data:companies,error:companyErr}=await supabase.from("companies").select("id,name,business_type").in("id",ids);if(companyErr)setError(getArabicErrorMessage(companyErr));else setItems((companies??[]).map(c=>({...c,role:memberships?.find(m=>m.company_id===c.id)?.role??"agent"})));}else setItems([]);}
  if(membership&&role!=="agent"){
   const {data:team,error:teamErr}=await supabase.from("company_members").select("user_id,role").eq("company_id",membership.companyId);
   if(teamErr)setError(getArabicErrorMessage(teamErr));else{
    const userIds=(team??[]).map(x=>x.user_id);
    const {data:profiles}=userIds.length?await supabase.from("profiles").select("id,display_name,username").in("id",userIds):{data:[] as {id:string;display_name:string;username:string|null}[]};
    setMembers((team??[]).map(m=>({user_id:m.user_id,role:m.role,display_name:profiles?.find(p=>p.id===m.user_id)?.display_name||"عضو فريق",username:profiles?.find(p=>p.id===m.user_id)?.username??null})));
   }
  }else setMembers([]);
 },[user,membership,role,isPlatformAdmin]);
 useEffect(()=>{void load()},[load]);
 useEffect(()=>{if(isPlatformAdmin!==true)return;let active=true;void supabase.from("business_category_catalog").select("code,label_ar,subtypes").eq("is_active",true).order("sort_order").then(({data,error})=>{if(active&&!error)setCategories((data??[]) as BusinessCategory[])});return()=>{active=false}},[isPlatformAdmin]);
 async function addCompany(e:React.FormEvent){e.preventDefault();if(!name.trim())return;setBusy(true);setError("");setNotice("");try{await createWorkspace(name,businessCategory,businessSubtype||undefined,businessCategory==="other"?customActivityName:undefined);setName("");setBusinessSubtype("");setCustomActivityName("");setNotice("تم إنشاء مساحة الشركة مع تصنيف النشاط والفرع الرئيسي ووحداته الافتراضية.");await load();}catch(err){setError(err instanceof Error?err.message:"تعذر إنشاء الشركة");}setBusy(false);}
 async function addBusinessUnit(){
  if(!membership||role!=="manager")return;setBusy(true);setError("");setNotice("");
  const {data,error:err}=await supabase.rpc("add_company_business_unit",{p_company_id:membership.companyId,p_category_code:unitCategory,p_subtype:unitSubtype||null,p_custom_activity_name:unitCategory==="other"?unitCustomName:null,p_make_primary:makePrimary});
  if(err)setError(getArabicErrorMessage(err));else{setNotice(makePrimary?"تم تحديث النشاط الرئيسي وإضافة وحداته الافتراضية.":"تمت إضافة النشاط ووحداته الافتراضية.");setUnitSubtype("");setUnitCustomName("");await load();}
  setBusy(false);
 }
 async function addBranch(){
  if(!membership||role!=="manager"||branchName.trim().length<2)return;setBusy(true);setError("");setNotice("");
  const {error:err}=await supabase.from("company_branches").insert({company_id:membership.companyId,name:branchName.trim(),address:branchAddress.trim()||null,is_default:false});
  if(err)setError(getArabicErrorMessage(err));else{setBranchName("");setBranchAddress("");setNotice("تمت إضافة الفرع.");await load();}setBusy(false);
 }
 async function removeMember(memberUserId:string){
  if(!membership||!window.confirm("تأكيد إزالة هذا العضو من الشركة؟"))return;
  setBusy(true);setError("");setNotice("");
  const {data,error:err}=await supabase.functions.invoke("remove-company-member",{body:{companyId:membership.companyId,memberUserId}});
  if(err)setError(getArabicErrorMessage(err));else if(data?.error)setError(data.error);else{setNotice("تمت إزالة العضو من هذه الشركة. حسابه الشخصي لم يُحذف.");await load();}
  setBusy(false);
 }
 async function addMember(e:React.FormEvent){
  e.preventDefault();if(!membership||!username.trim()||!name.trim()||tempPassword.length<8)return;
  setBusy(true);setError("");setNotice("");
  const {data,error:err}=await supabase.functions.invoke("create-company-member",{body:{companyId:membership.companyId,username:username.trim().toLowerCase(),email:email.trim()||null,password:tempPassword,displayName:name.trim(),role:memberRole}});
  if(err)setError(getArabicErrorMessage(err));else if(data?.error)setError(data.error);else{
   setEmail("");setUsername("");setName("");setTempPassword("");
   setNotice("تم إنشاء حساب الموظف. سلّمه اسم المستخدم وكلمة المرور المؤقتة بشكل آمن.");await load();
  }
  setBusy(false);
 }
 if(loading||isPlatformAdmin===null)return <Page><PageHeader title="مساحات الشركات" subtitle="جارٍ التحقق من صلاحية المطوّر..."/></Page>;
 if(!isPlatformAdmin)return <Page><PageHeader title="مساحات الشركات"/><Card><p className="text-sm font-semibold">غير مصرح بالوصول</p><p className="mt-2 text-xs text-muted-foreground">هذه الإدارة مخصصة لمطوّر منصة مدارك فقط.</p></Card></Page>;
 return <Page>
  <PageHeader title="مساحات الشركات" subtitle="إدارة مساحات شركات مدارك — صلاحية المطوّر فقط."/>
  {error&&<p role="alert" className="rounded-xl bg-destructive/10 p-3 text-xs text-destructive">{error}</p>}{notice&&<p role="status" className="rounded-xl bg-success-soft p-3 text-xs text-success">{notice}</p>}
  {(role==="manager"||isPlatformAdmin)&&<Card><p className="mb-3 font-semibold">إنشاء مساحة شركة جديدة</p><form onSubmit={addCompany} className="grid gap-2 sm:grid-cols-2"><input required minLength={2} value={name} onChange={e=>setName(e.target.value)} placeholder="اسم الشركة أو المتجر" className="min-w-0 rounded-xl border bg-background px-3 py-3 text-sm"/><select required value={businessCategory} onChange={e=>{setBusinessCategory(e.target.value);setBusinessSubtype("");}} className="rounded-xl border bg-background px-3 py-3 text-sm"><option value="" disabled>اختر النشاط التجاري</option>{categories.map(item=><option key={item.code} value={item.code}>{item.label_ar}</option>)}</select>{businessCategory!=="other"&&<select value={businessSubtype} onChange={e=>setBusinessSubtype(e.target.value)} className="rounded-xl border bg-background px-3 py-3 text-sm sm:col-span-2"><option value="">النوع الفرعي (اختياري)</option>{(categories.find(item=>item.code===businessCategory)?.subtypes??[]).map(item=><option key={item} value={item}>{item}</option>)}</select>}{businessCategory==="other"&&<input required minLength={2} maxLength={120} value={customActivityName} onChange={e=>setCustomActivityName(e.target.value)} placeholder="اكتب اسم النشاط التجاري" className="rounded-xl border bg-background px-3 py-3 text-sm sm:col-span-2"/>}<button disabled={busy||categories.length===0} className="rounded-xl bg-primary px-5 py-3 text-sm font-bold text-primary-foreground disabled:opacity-50 sm:col-span-2">{busy?"جارٍ الإنشاء...":"＋ إنشاء مساحة بالنشاط المختار"}</button></form></Card>}
  <div className="grid gap-3 sm:grid-cols-2">{items.map(c=><Card key={c.id}><div className="flex items-start justify-between gap-2"><div><p className="font-semibold">{c.name}</p><p className="mt-1 text-xs text-muted-foreground">{categories.find(item=>item.code===c.business_type)?.label_ar??(c.business_type==="general"?"نشاط تجاري":c.business_type)}</p></div><Pill tone={c.role==="manager"?"primary":c.role==="supervisor"?"success":"muted"}>{c.role==="manager"?"مدير":c.role==="supervisor"?"مشرف":"موظف"}</Pill></div><p className="mt-4 text-[11px] text-muted-foreground">{c.id===membership?.companyId?"مساحة العمل الحالية":"عضوية محفوظة"}</p></Card>)}</div>
  
  {membership&&<section><SectionTitle title="أنشطة الشركة والفروع" hint="تخصيص وحدات العمل لكل نشاط وإدارة الفروع"/><Card><p className="mb-2 text-sm font-semibold">الأنشطة المسجلة</p><div className="mb-4 flex flex-wrap gap-2">{businessUnits.map(unit=><Pill key={unit.id} tone={unit.is_primary?"primary":"muted"}>{categories.find(item=>item.code===unit.category_code)?.label_ar??unit.category_code}{unit.subtype?" · "+unit.subtype:""}{unit.custom_activity_name?" · "+unit.custom_activity_name:""}{unit.is_primary?" · رئيسي":""}</Pill>)}</div>{role==="manager"&&<><p className="mb-2 text-sm font-semibold">إضافة نشاط آخر للشركة</p><div className="grid gap-2 sm:grid-cols-2"><select value={unitCategory} onChange={e=>{setUnitCategory(e.target.value);setUnitSubtype("");}} className="rounded-xl border bg-background px-3 py-3 text-sm">{categories.map(item=><option key={item.code} value={item.code}>{item.label_ar}</option>)}</select>{unitCategory!=="other"&&<select value={unitSubtype} onChange={e=>setUnitSubtype(e.target.value)} className="rounded-xl border bg-background px-3 py-3 text-sm"><option value="">النوع الفرعي (اختياري)</option>{(categories.find(item=>item.code===unitCategory)?.subtypes??[]).map(item=><option key={item} value={item}>{item}</option>)}</select>}{unitCategory==="other"&&<input minLength={2} value={unitCustomName} onChange={e=>setUnitCustomName(e.target.value)} placeholder="اسم النشاط الآخر" className="rounded-xl border bg-background px-3 py-3 text-sm"/>}<label className="flex items-center gap-2 text-xs"><input type="checkbox" checked={makePrimary} onChange={e=>setMakePrimary(e.target.checked)}/> اجعل هذا النشاط هو الرئيسي</label><button type="button" disabled={busy||(unitCategory==="other"&&unitCustomName.trim().length<2)} onClick={()=>void addBusinessUnit()} className="rounded-xl bg-primary px-4 py-3 text-sm font-bold text-primary-foreground disabled:opacity-50">＋ إضافة النشاط</button></div></>}</Card><Card><p className="mb-2 text-sm font-semibold">فروع الشركة ({branches.filter(b=>b.is_active).length})</p><ul className="mb-3 space-y-2">{branches.map(branch=><li key={branch.id} className="flex items-center justify-between gap-2 rounded-lg bg-muted/40 px-3 py-2 text-sm"><span>{branch.name}{branch.address?" · "+branch.address:""}</span>{branch.is_default&&<Pill tone="primary">رئيسي</Pill>}</li>)}</ul>{role==="manager"&&<div className="grid gap-2 sm:grid-cols-2"><input value={branchName} onChange={e=>setBranchName(e.target.value)} placeholder="اسم الفرع الجديد" className="rounded-xl border bg-background px-3 py-3 text-sm"/><input value={branchAddress} onChange={e=>setBranchAddress(e.target.value)} placeholder="العنوان (اختياري)" className="rounded-xl border bg-background px-3 py-3 text-sm"/><button type="button" disabled={busy||branchName.trim().length<2} onClick={()=>void addBranch()} className="rounded-xl border px-4 py-3 text-sm font-semibold disabled:opacity-50 sm:col-span-2">＋ إضافة فرع</button></div>}</Card></section>}
  {role!=="agent"&&membership&&<section><SectionTitle title="فريق الشركة" hint={members.length+" عضو"}/><Card className="p-0 sm:p-0"><ul className="divide-y">{members.map(m=><li key={m.user_id} className="flex items-center justify-between gap-3 px-4 py-3"><div><p className="text-sm font-semibold">{m.display_name}</p><p className="text-[10px] text-muted-foreground">{m.username ? "اسم المستخدم: "+m.username : m.user_id===user?.id ? "حسابك" : "عضو الشركة"}</p></div><div className="flex items-center gap-2"><Pill tone={m.role==="manager"?"primary":m.role==="supervisor"?"success":"muted"}>{m.role==="manager"?"مدير":m.role==="supervisor"?"مشرف":"موظف"}</Pill>{m.user_id!==user?.id&&((role==="manager"&&m.role!=="manager")||(role==="supervisor"&&m.role==="agent"))&&<button type="button" disabled={busy} onClick={()=>void removeMember(m.user_id)} className="rounded-lg border px-2 py-1 text-[11px] text-destructive disabled:opacity-50">إزالة</button>}</div></li>)}</ul></Card>
   {(role==="manager"||role==="supervisor")&&<Card><p className="mb-1 font-semibold">{role==="manager"?"إنشاء حساب موظف أو مشرف":"إنشاء حساب موظف"}</p><p className="mb-3 text-xs text-muted-foreground">أنشئ لكل شخص حساب دخول مستقل وكلمة مرور أولية. لا تستخدم كلمة مرورك الشخصية.</p><form onSubmit={addMember} className="grid gap-2 sm:grid-cols-2"><input required minLength={2} value={name} onChange={e=>setName(e.target.value)} placeholder="اسم الموظف الكامل" className="min-w-0 rounded-xl border bg-background px-3 py-3 text-sm"/><input required minLength={3} maxLength={24} pattern="[A-Za-z0-9][A-Za-z0-9._-]{2,23}" value={username} onChange={e=>setUsername(e.target.value.toLowerCase())} placeholder="اسم المستخدم للموظف" className="min-w-0 rounded-xl border bg-background px-3 py-3 text-sm"/><input type="email" value={email} onChange={e=>setEmail(e.target.value)} placeholder="بريد للتواصل (اختياري)" className="min-w-0 rounded-xl border bg-background px-3 py-3 text-sm"/><input required minLength={8} type="password" value={tempPassword} onChange={e=>setTempPassword(e.target.value)} placeholder="كلمة مرور أولية (8 أحرف على الأقل)" className="min-w-0 rounded-xl border bg-background px-3 py-3 text-sm"/><select value={memberRole} onChange={e=>setMemberRole(e.target.value)} className="rounded-xl border bg-background px-3 py-3 text-sm"><option value="agent">موظف</option>{role==="manager"&&<option value="supervisor">مشرف</option>}</select><button disabled={busy} className="rounded-xl bg-primary px-4 py-3 text-sm font-bold text-primary-foreground sm:col-span-2">{busy?"جارٍ إنشاء الحساب...":"＋ إنشاء الحساب وإضافته للفريق"}</button></form><p className="mt-2 text-[11px] text-muted-foreground">يدخل الموظف باسم المستخدم وكلمة المرور. اسم المستخدم 3–24 حرفاً إنجليزياً أو رقماً، والبريد اختياري للتواصل. المشرف يستطيع إنشاء موظف فقط.</p></Card>}
  </section>}
 </Page>;
}

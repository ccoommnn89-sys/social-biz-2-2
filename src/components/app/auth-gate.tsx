import { useState, type FormEvent, type ReactNode } from "react";
import { Building2, LockKeyhole, Mail, UserRound, ShieldCheck, Fingerprint, BriefcaseBusiness, Users } from "lucide-react";
import { useAuth, type WorkspaceMembership } from "@/lib/auth";
const roles: { id: WorkspaceMembership["role"]; title: string; detail: string; icon: typeof ShieldCheck }[] = [
 {id:"manager",title:"دخول المدير",detail:"كامل صلاحيات الشركة والإدارة",icon:ShieldCheck},
 {id:"supervisor",title:"دخول المشرف",detail:"إدارة الموظفين ومتابعة التشغيل",icon:Users},
 {id:"agent",title:"دخول الموظف",detail:"مهام الموظف والعمليات المسموحة",icon:BriefcaseBusiness},
];
export function AuthGate({children}:{children:ReactNode}){
 const {user,membership,loading,signIn,signInWithPasskey,signUp,createWorkspace}=useAuth();
 const [mode,setMode]=useState<"login"|"signup">("login");
 const [role,setRole]=useState<WorkspaceMembership["role"]>("manager");
 const [name,setName]=useState("");const [email,setEmail]=useState("");const [password,setPassword]=useState("");const [companyName,setCompanyName]=useState("");
 const [error,setError]=useState("");const [notice,setNotice]=useState("");const [busy,setBusy]=useState(false);
 async function submit(event:FormEvent){
  event.preventDefault();setError("");setNotice("");setBusy(true);
  try{
   if(user&&!membership)await createWorkspace(companyName);
   else if(mode==="signup"){const confirmation=await signUp(name,email,password,companyName);if(confirmation){setMode("login");setNotice("تم إنشاء الحساب. أكّد بريدك الإلكتروني، وبعدها سجّل دخول المدير.");}}
   else await signIn(email,password,role);
  }catch(err){setError(err instanceof Error?err.message:"تعذر إكمال العملية");}finally{setBusy(false);}
 }
 async function passkeyLogin(){setBusy(true);setError("");setNotice("");try{await signInWithPasskey(role);}catch(err){setError(err instanceof Error?err.message:"تعذر تسجيل الدخول بالبصمة");}finally{setBusy(false);}}
 if(loading)return <div className="grid min-h-screen place-items-center text-sm text-muted-foreground">جارٍ التحقق من الحساب...</div>;
 if(user&&membership)return <>{children}</>;
 const workspaceOnly=Boolean(user&&!membership);
 return <main dir="rtl" className="grid min-h-screen place-items-center bg-background px-4 py-10">
  <section className="w-full max-w-md rounded-3xl border bg-card p-6 shadow-card sm:p-8">
   <div className="mx-auto grid size-14 place-items-center rounded-2xl bg-hero text-xl font-black text-primary-foreground">S</div>
   <p dir="ltr" className="mt-4 text-center text-sm font-extrabold tracking-wide">SOCIAL BIZ IQ 2</p>
   <h1 className="mt-2 text-center text-xl font-bold">{workspaceOnly?"أنشئ مساحة شركتك":mode==="signup"?"إنشاء حساب المدير":"تسجيل الدخول"}</h1>
   <p className="mt-2 text-center text-xs leading-6 text-muted-foreground">كل شخص يدخل بحسابه وصلاحياته الحقيقية المحفوظة في النظام.</p>
   {!workspaceOnly&&mode==="login"&&<div className="mt-5 grid grid-cols-3 gap-2">{roles.map(item=><button key={item.id} type="button" onClick={()=>{setRole(item.id);setError("");}} className={`rounded-2xl border p-3 text-center transition ${role===item.id?"border-primary bg-primary/5":"bg-background hover:bg-muted"}`}>
    <item.icon className={`mx-auto size-5 ${role===item.id?"text-primary":"text-muted-foreground"}`}/><span className="mt-2 block text-xs font-bold">{item.title}</span><span className="mt-1 hidden text-[10px] leading-4 text-muted-foreground sm:block">{item.detail}</span>
   </button>)}</div>}
   <form onSubmit={submit} className="mt-5 space-y-3">
    {mode==="signup"&&!workspaceOnly&&<label className="block"><span className="mb-1.5 block text-xs font-semibold">اسم المدير</span><span className="flex items-center gap-2 rounded-xl border px-3"><UserRound className="size-4 text-muted-foreground"/><input required value={name} onChange={e=>setName(e.target.value)} placeholder="الاسم الكامل" className="min-w-0 flex-1 bg-transparent py-3 text-sm outline-none"/></span></label>}
    {!workspaceOnly&&<label className="block"><span className="mb-1.5 block text-xs font-semibold">{role === "agent" ? "اسم المستخدم للموظف أو البريد الإلكتروني" : "البريد الإلكتروني"}</span><span className="flex items-center gap-2 rounded-xl border px-3"><Mail className="size-4 text-muted-foreground"/><input required type="text" autoComplete="username" value={email} onChange={e=>setEmail(e.target.value)} placeholder="اسم المستخدم أو البريد الإلكتروني" className="min-w-0 flex-1 bg-transparent py-3 text-sm outline-none"/></span></label>}
    {!workspaceOnly&&<label className="block"><span className="mb-1.5 block text-xs font-semibold">كلمة المرور</span><span className="flex items-center gap-2 rounded-xl border px-3"><LockKeyhole className="size-4 text-muted-foreground"/><input required minLength={8} type="password" value={password} onChange={e=>setPassword(e.target.value)} placeholder="٨ أحرف على الأقل" className="min-w-0 flex-1 bg-transparent py-3 text-sm outline-none"/></span></label>}
    {(mode==="signup"||workspaceOnly)&&<label className="block"><span className="mb-1.5 block text-xs font-semibold">اسم الشركة أو المتجر</span><span className="flex items-center gap-2 rounded-xl border px-3"><Building2 className="size-4 text-muted-foreground"/><input required minLength={2} value={companyName} onChange={e=>setCompanyName(e.target.value)} placeholder="اسم الشركة أو المتجر" className="min-w-0 flex-1 bg-transparent py-3 text-sm outline-none"/></span></label>}
    {error&&<p role="alert" className="rounded-xl bg-destructive/10 px-3 py-2 text-xs text-destructive">{error}</p>}
    {notice&&<p role="status" className="rounded-xl bg-success-soft px-3 py-2 text-xs leading-6 text-success">{notice}</p>}
    <button disabled={busy} className="w-full rounded-xl bg-primary px-4 py-3 text-sm font-bold text-primary-foreground disabled:opacity-60">{busy?"جارٍ التنفيذ...":workspaceOnly?"إنشاء مساحة الشركة":mode==="signup"?"إنشاء حساب المدير":"تسجيل الدخول"}</button>
   </form>
   {!workspaceOnly&&mode==="login"&&<button type="button" disabled={busy} onClick={()=>void passkeyLogin()} className="mt-3 flex w-full items-center justify-center gap-2 rounded-xl border px-4 py-3 text-sm font-bold hover:bg-muted disabled:opacity-50"><Fingerprint className="size-5"/> دخول بالبصمة / مفتاح المرور</button>}
   {!user&&<button type="button" onClick={()=>{setMode(mode==="signup"?"login":"signup");setError("");setNotice("");}} className="mt-4 w-full py-2 text-xs font-semibold text-primary">{mode==="signup"?"عندي حساب — تسجيل الدخول":"إنشاء حساب مدير جديد"}</button>}
   <p className="mt-5 text-center text-[11px] leading-5 text-muted-foreground">اختيار نوع الدخول لا يمنح صلاحيات إضافية؛ النظام يتحقق من دور الحساب المسجل.</p>
  </section>
 </main>;
}

import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { supabase } from "@/lib/supabase";
import { Building2, LockKeyhole, Mail, UserRound, ShieldCheck, BriefcaseBusiness, Users, CheckCircle2, Sparkles, BrainCircuit } from "lucide-react";
import { useAuth, type WorkspaceMembership } from "@/lib/auth";
import { getArabicErrorMessage } from "@/lib/error-messages";
import { LanguageSwitcher, useLanguage } from "@/lib/i18n";
const businessActivities = [
 {code:"food_restaurants",label:"المطاعم والأغذية",subtypes:["مطعم","وجبات سريعة","كافيه","مقهى","مخبز","حلويات","عصائر ومثلجات","مطبخ سحابي","تموين وتجهيز مناسبات"]},
 {code:"grocery_retail",label:"الأغذية والتجزئة",subtypes:["بقالة","سوبر ماركت","ميني ماركت","مواد غذائية","مياه ومشروبات"]},
 {code:"fashion",label:"الأزياء والموضة",subtypes:["ملابس","أحذية","حقائب","أقمشة","إكسسوارات","ملابس أطفال","خياطة وتفصيل"]},
 {code:"beauty",label:"الجمال والعناية الشخصية",subtypes:["مستحضرات تجميل","عطور","صالون","حلاقة","عناية بالبشرة","مركز تجميل"]},
 {code:"electronics",label:"الإلكترونيات والاتصالات",subtypes:["موبايلات","حاسبات","أجهزة كهربائية","إكسسوارات تقنية","اتصالات","صيانة أجهزة"]},
 {code:"home_furniture",label:"المنزل والأثاث",subtypes:["أثاث","مفروشات","أدوات منزلية","ديكور","إنارة","مطابخ وتجهيزات"]},
 {code:"healthcare",label:"الصحة والرعاية",subtypes:["صيدلية","عيادة","مختبر","مركز أسنان","بصريات","علاج وتأهيل","خدمات بيطرية"]},
 {code:"automotive",label:"السيارات والنقل",subtypes:["معرض سيارات","قطع غيار","زيوت","إطارات","ورشة صيانة","غسيل سيارات","تأجير سيارات"]},
 {code:"construction",label:"البناء والمقاولات",subtypes:["مواد بناء","أدوات صحية","أدوات كهربائية","مقاولات","تشطيبات","صيانة منزلية"]},
 {code:"education",label:"التعليم والتدريب",subtypes:["مدرسة","معهد","مركز تدريب","دورات"]},
 {code:"sports_entertainment",label:"الرياضة والترفيه",subtypes:["نادي رياضي","جيم","ملعب","مركز ترفيه","ألعاب"]},
 {code:"hospitality_tourism",label:"السياحة والضيافة",subtypes:["فندق","شقق فندقية","مكتب سفر وسياحة","حجوزات"]},
 {code:"daily_services",label:"الخدمات اليومية",subtypes:["مغسلة ملابس","تنظيف","تصوير","طباعة","دعاية وإعلان","تنظيم مناسبات","توصيل"]},
 {code:"ecommerce_wholesale",label:"التجارة الإلكترونية والبيع بالجملة",subtypes:["متجر إلكتروني","بيع عبر السوشيال","موزع","وكيل","تجارة جملة"]},
 {code:"real_estate",label:"العقارات",subtypes:["مكتب عقاري","تسويق عقاري","بيع عقارات","تأجير عقارات","إدارة عقارات"]},
 {code:"professional_services",label:"الخدمات المهنية والشركات",subtypes:["مكتب محاسبة","استشارات","وكالة تسويق","شركة تقنية","خدمات أعمال"]},
 {code:"other",label:"نشاط آخر",subtypes:["نشاط عام"]},
] as const;
const roles: { id: WorkspaceMembership["role"]; employeeType?: "electronic" | "onsite"; title: string; detail: string; icon: typeof ShieldCheck }[] = [
 {id:"manager",title:"دخول المدير",detail:"كامل صلاحيات الشركة والإدارة",icon:ShieldCheck},
 {id:"supervisor",title:"دخول المشرف",detail:"إدارة الموظفين ومتابعة التشغيل",icon:Users},
 {id:"agent",employeeType:"electronic",title:"موظف أونلاين",detail:"إدارة الصفحات عن بُعد",icon:BriefcaseBusiness},
 {id:"agent",employeeType:"onsite",title:"موظف حضوري",detail:"دوام داخل الشركة أو المتجر — متابعة بالموقع",icon:BriefcaseBusiness},
];
export function AuthGate({children}:{children:ReactNode}){
 const {user,membership,loading,signIn,signUp,createWorkspace}=useAuth();
 const {t,direction}=useLanguage();
 const [mode,setMode]=useState<"login"|"signup">("login");
 const [role,setRole]=useState<WorkspaceMembership["role"]>("manager");const [employeeType,setEmployeeType]=useState<"electronic"|"onsite">("onsite");
 const [name,setName]=useState("");const [email,setEmail]=useState("");const [password,setPassword]=useState("");const [companyName,setCompanyName]=useState("");
 const [businessCategory,setBusinessCategory]=useState("food_restaurants");const [businessSubtype,setBusinessSubtype]=useState("");const [customActivityName,setCustomActivityName]=useState("");
 const selectedActivity=businessActivities.find(item=>item.code===businessCategory)??businessActivities[0];
 const [error,setError]=useState("");const [notice,setNotice]=useState("");const [busy,setBusy]=useState(false);
 const [introVisible,setIntroVisible]=useState(false);const [introStage,setIntroStage]=useState(0);
 const [recoveryMode,setRecoveryMode]=useState(()=>typeof window!=="undefined"&&window.location.hash.includes("type=recovery"));
 const [newPassword,setNewPassword]=useState("");const [confirmNewPassword,setConfirmNewPassword]=useState("");
 useEffect(()=>{
  const {data:{subscription}}=supabase.auth.onAuthStateChange((event)=>{
   if(event==="PASSWORD_RECOVERY"){setRecoveryMode(true);setError("");setNotice("");}
  });
  return ()=>subscription.unsubscribe();
 },[]);
 useEffect(()=>{
  if(loading||!user||!membership||recoveryMode)return;
  setIntroStage(0);
  setIntroVisible(true);
 },[loading,user?.id,membership?.companyId,recoveryMode]);
 useEffect(()=>{
  if(!introVisible||!user||!membership)return;
  const timers=[
   window.setTimeout(()=>setIntroStage(1),650),
   window.setTimeout(()=>setIntroStage(2),1350),
   window.setTimeout(()=>setIntroStage(3),2050),
   window.setTimeout(()=>setIntroVisible(false),4200),
  ];
  return ()=>timers.forEach(window.clearTimeout);
 },[introVisible,user?.id,membership?.companyId]);
 async function requestPasswordReset(){
  setError("");setNotice("");
  if(role!=="manager"){setError("استعادة حساب الموظف أو المشرف تتم عن طريق المدير.");return;}
  if(!email.trim().includes("@")){setError("اكتب البريد الإلكتروني المسجل لحساب المدير أولاً.");return;}
  setBusy(true);
  try{
   const {error:resetError}=await supabase.auth.resetPasswordForEmail(email.trim().toLowerCase(),{redirectTo:window.location.origin});
   if(resetError)throw resetError;
   setNotice("إذا كان البريد مسجلاً، ستصلك رسالة استعادة. افتح الرابط من نفس الجهاز لإدخال كلمة مرور جديدة.");
  }catch(err){setError(getArabicErrorMessage(err));}finally{setBusy(false);}
 }
 async function saveRecoveredPassword(event:FormEvent){
  event.preventDefault();setError("");setNotice("");
  if(newPassword.length<12||!/[A-Z]/.test(newPassword)||!/[a-z]/.test(newPassword)||!/[0-9]/.test(newPassword)||!/[^A-Za-z0-9]/.test(newPassword)){setError("كلمة المرور تحتاج 12 حرفاً على الأقل، وحرفاً كبيراً وصغيراً ورقماً ورمزاً.");return;}
  if(newPassword!==confirmNewPassword){setError("تأكيد كلمة المرور غير مطابق.");return;}
  setBusy(true);
  try{
   const {error:updateError}=await supabase.auth.updateUser({password:newPassword});
   if(updateError)throw updateError;
   await supabase.auth.signOut();
   window.history.replaceState({},document.title,window.location.pathname+window.location.search);
   setRecoveryMode(false);setNewPassword("");setConfirmNewPassword("");setPassword("");
   setNotice("تم تغيير كلمة المرور. سجّل الدخول بكلمتك الجديدة.");
  }catch(err){setError(getArabicErrorMessage(err));}finally{setBusy(false);}
 }
 async function submit(event:FormEvent){
  event.preventDefault();setError("");setNotice("");setBusy(true);
  try{
   if(user&&!membership)await createWorkspace(companyName,businessCategory,businessSubtype||undefined,businessCategory==="other"?customActivityName:undefined);
   else if(mode==="signup"){const confirmation=await signUp(name,email,password,companyName,businessCategory,businessSubtype||undefined,businessCategory==="other"?customActivityName:undefined);if(confirmation){setMode("login");setNotice("تم إنشاء الحساب. أكّد بريدك الإلكتروني، وبعدها سجّل دخول المدير.");}}
   else await signIn(email,password,role,role==="agent"?employeeType:undefined);
  }catch(err){setError(getArabicErrorMessage(err));}finally{setBusy(false);}
 }
 if(loading)return <main dir="rtl" className="fixed inset-0 z-[100] grid min-h-[100dvh] w-full place-items-center overflow-hidden bg-[#07110F] px-6 text-white"><div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_48%_32%,rgba(16,185,129,0.20),transparent_58%)]"/><div className="relative z-10 w-full max-w-sm text-center"><div className="mx-auto grid size-24 place-items-center rounded-[2rem] border border-emerald-300/20 bg-emerald-400/10 p-4 shadow-[0_0_70px_rgba(16,185,129,0.16)]"><img src="/madarik-logo.svg" alt="مدارك" className="size-full object-contain drop-shadow-[0_0_18px_rgba(52,211,153,0.35)]"/></div><p dir="ltr" className="mt-6 text-xs font-bold tracking-[0.38em] text-emerald-300">MADARIK</p><h1 className="mt-3 text-2xl font-extrabold tracking-tight">مدارك</h1><p className="mt-2 text-sm text-emerald-50/65">ذكاء يدير أعمالك</p><div className="mx-auto mt-8 h-1.5 w-40 overflow-hidden rounded-full bg-white/10"><div className="h-full w-1/2 animate-pulse rounded-full bg-gradient-to-r from-emerald-500 to-teal-200"/></div><p className="mt-4 text-xs text-emerald-100/65">تهيئة تجربة العمل الذكية</p></div></main>;
 if(recoveryMode)return <main dir={direction} className="grid min-h-[100dvh] w-full place-items-center overflow-y-auto bg-background px-3 py-3 sm:px-4 sm:py-8"><section className="w-full max-w-md max-h-[calc(100dvh-1.5rem)] overflow-y-auto rounded-3xl border bg-card p-4 shadow-card sm:max-h-[calc(100dvh-4rem)] sm:p-8"><h1 className="text-center text-xl font-bold">تعيين كلمة مرور جديدة</h1><p className="mt-1.5 text-center text-[11px] leading-5 text-muted-foreground">أنشئ كلمة مرور قوية لحساب المدير.</p><form onSubmit={saveRecoveredPassword} className="mt-4 space-y-2.5"><label className="block text-xs font-semibold">كلمة المرور الجديدة<input required minLength={12} type="password" autoComplete="new-password" value={newPassword} onChange={e=>setNewPassword(e.target.value)} className="mt-2 w-full rounded-xl border bg-background px-3 py-3 text-sm" placeholder="12 حرفاً على الأقل"/></label><label className="block text-xs font-semibold">تأكيد كلمة المرور<input required minLength={12} type="password" autoComplete="new-password" value={confirmNewPassword} onChange={e=>setConfirmNewPassword(e.target.value)} className="mt-2 w-full rounded-xl border bg-background px-3 py-3 text-sm"/></label>{error&&<p role="alert" className="rounded-xl bg-destructive/10 p-3 text-xs text-destructive">{error}</p>}<button disabled={busy} className="w-full rounded-xl bg-primary px-4 py-3 text-sm font-bold text-primary-foreground disabled:opacity-60">{busy?"جارٍ الحفظ...":"حفظ كلمة المرور الجديدة"}</button></form></section></main>;
 if(user&&membership)return <>{children}{introVisible&&<div role="dialog" aria-modal="true" aria-live="polite" aria-label="مرحباً بك في مدارك" className="fixed inset-0 z-[100] grid place-items-center overflow-hidden bg-[#07110F] px-6 text-white">
  <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_48%_32%,rgba(16,185,129,0.20),transparent_58%)]"/>
  <div className="relative z-10 w-full max-w-sm text-center">
   <div className="mx-auto grid size-24 place-items-center rounded-[2rem] border border-emerald-300/20 bg-emerald-400/10 p-4 shadow-[0_0_70px_rgba(16,185,129,0.16)]">
    <img src="/madarik-logo.svg" alt="مدارك" className="size-full object-contain drop-shadow-[0_0_18px_rgba(52,211,153,0.35)]"/>
   </div>
   <p dir="ltr" className="mt-6 text-xs font-bold tracking-[0.38em] text-emerald-300">MADARIK</p>
   <h1 className="mt-3 text-2xl font-extrabold tracking-tight">مرحباً بعودتك</h1>
   <p className="mt-2 text-sm text-emerald-50/65">ذكاء يدير أعمالك</p>
   <div className="mt-8 rounded-2xl border border-white/10 bg-white/[0.045] p-4 text-right backdrop-blur-xl">
    <div className="mb-4 flex items-center justify-between gap-3">
     <div><p className="text-sm font-bold text-white">{membership.companyName}</p><p className="mt-1 text-[11px] text-emerald-100/55">مساحة العمل النشطة</p></div>
     <Sparkles className="size-5 shrink-0 text-emerald-300"/>
    </div>
    <div className="space-y-3">
     {[{label:"تم التحقق من الحساب",icon:ShieldCheck,stage:1},{label:"تم تحميل مساحة الشركة",icon:Building2,stage:2},{label:"تم تحديد الصلاحيات",icon:CheckCircle2,stage:3}].map(item=><div key={item.label} className="flex items-center gap-3">
      <span className="grid size-8 shrink-0 place-items-center rounded-xl bg-emerald-400/10 text-emerald-300"><item.icon className="size-4"/></span>
      <span className="flex-1 text-xs font-semibold text-white/85">{item.label}</span>
      <CheckCircle2 className={`size-[18px] shrink-0 transition-all duration-500 ${introStage>=item.stage?"scale-100 text-emerald-300 opacity-100":"scale-75 text-white/15 opacity-30"}`}/>
     </div>)}
    </div>
    <div className="mt-5 h-1.5 overflow-hidden rounded-full bg-white/10"><div className="h-full rounded-full bg-gradient-to-r from-emerald-500 to-teal-200 transition-all duration-700 ease-out" style={{width:`${Math.max(12,introStage/3*100)}%`}}/></div>
    <div className="mt-4 flex items-center gap-2 text-[11px] text-emerald-100/65"><BrainCircuit className="size-4 text-emerald-300"/><span>{introStage>=3?"مدارك جاهز لإدارة أعمالك":"تهيئة تجربة العمل الذكية"}</span></div>
   </div>
   <button type="button" onClick={()=>setIntroVisible(false)} className="mt-6 rounded-full border border-white/15 px-5 py-2.5 text-xs font-semibold text-white/65 transition-colors hover:border-emerald-300/50 hover:text-white">تخطي والدخول الآن</button>
  </div>
 </div>}</>;
 const workspaceOnly=Boolean(user&&!membership);
 const compactLogin=mode==="login"&&!workspaceOnly;
 return <main dir={direction} className="fixed inset-0 z-50 grid place-items-center overflow-hidden bg-background bg-[radial-gradient(ellipse_at_top,hsl(var(--primary)/0.12),transparent_58%)] px-5 py-4">
  <section className={`relative translate-y-[1cm] w-full max-h-[calc(100dvh-2rem)] overflow-y-auto overscroll-contain rounded-3xl border border-primary/10 bg-card shadow-xl shadow-primary/5 ${compactLogin ? "max-w-[calc(19rem+0.5cm)] p-4" : "max-w-lg p-6 sm:p-8"}`} style={{ WebkitOverflowScrolling: "touch" }}>
   <div className="mb-3 flex justify-end"><LanguageSwitcher/></div><div className="mx-auto grid size-14 place-items-center overflow-hidden rounded-2xl bg-primary/10 p-1 shadow-sm ring-1 ring-primary/10"><img src="/bizora-logo.svg" alt="BIZORA" className="size-full object-contain" /></div>
   <p className="mt-3 text-center text-base font-extrabold">مدارك</p>
   <p dir="ltr" className="mt-1 text-center text-xs font-bold tracking-wider text-muted-foreground">MADARIK</p>
   <h1 className="mt-1.5 text-center text-lg font-bold">{workspaceOnly?t("أنشئ مساحة شركتك"):mode==="signup"?t("إنشاء حساب المدير"):t("تسجيل الدخول")}</h1>
   <p className="mt-2 text-center text-xs leading-6 text-muted-foreground">{t("كل شخص يدخل بحسابه وصلاحياته الحقيقية المحفوظة في النظام.")}</p>
   {!workspaceOnly&&mode==="login"&&<div className="mt-4 grid grid-cols-2 gap-1.5 sm:grid-cols-4">{roles.map(item=><button key={`${item.id}-${item.employeeType??"role"}`} type="button" onClick={()=>{setRole(item.id);setEmployeeType(item.employeeType??"onsite");setError("");}} className={`rounded-xl border p-2 text-center shadow-sm transition-all duration-200 hover:-translate-y-0.5 hover:shadow-md ${role===item.id&&(item.id!=="agent"||employeeType===item.employeeType)?"border-primary bg-primary/5 ring-1 ring-primary/20":"bg-background hover:bg-muted"}`}>
    <item.icon className={`mx-auto size-5 ${role===item.id&&(item.id!=="agent"||employeeType===item.employeeType)?"text-primary":"text-muted-foreground"}`}/><span className="mt-2 block text-xs font-bold">{t(item.title)}</span><span className="mt-1 hidden text-[10px] leading-4 text-muted-foreground sm:block">{t(item.detail)}</span>
   </button>)}</div>}
   <form onSubmit={submit} className="mt-5 space-y-3">
    {mode==="signup"&&!workspaceOnly&&<label className="block"><span className="mb-1.5 block text-xs font-semibold">اسم المدير</span><span className="flex items-center gap-2 rounded-xl border px-3"><UserRound className="size-4 text-muted-foreground"/><input required value={name} onChange={e=>setName(e.target.value)} placeholder={t("الاسم الكامل")} className="min-w-0 flex-1 bg-transparent py-2.5 text-sm outline-none"/></span></label>}
    {!workspaceOnly&&<label className="block"><span className="mb-1.5 block text-xs font-semibold">{role === "agent" ? t("اسم المستخدم للموظف") : t("البريد الإلكتروني")}</span><span className="flex items-center gap-2 rounded-xl border px-3"><Mail className="size-4 text-muted-foreground"/><input required type="text" autoComplete="username" value={email} onChange={e=>setEmail(e.target.value)} placeholder={t("اسم المستخدم أو البريد الإلكتروني")} className="min-w-0 flex-1 bg-transparent py-3 text-sm outline-none"/></span></label>}
    {!workspaceOnly&&<label className="block"><span className="mb-1.5 block text-xs font-semibold">كلمة المرور</span><span className="flex items-center gap-2 rounded-xl border px-3"><LockKeyhole className="size-4 text-muted-foreground"/><input required minLength={8} type="password" value={password} onChange={e=>setPassword(e.target.value)} placeholder={t("٨ أحرف على الأقل")} className="min-w-0 flex-1 bg-transparent py-3 text-sm outline-none"/></span></label>}
    {!workspaceOnly&&mode==="login"&&role==="manager"&&<button type="button" disabled={busy} onClick={()=>void requestPasswordReset()} className="w-full text-end text-xs font-semibold text-primary disabled:opacity-50">نسيت كلمة المرور؟ أرسل رابط الاستعادة إلى بريدي</button>}
    {(mode==="signup"||workspaceOnly)&&<>
     <label className="block"><span className="mb-1.5 block text-xs font-semibold">اسم الشركة أو المتجر</span><span className="flex items-center gap-2 rounded-xl border px-3"><Building2 className="size-4 text-muted-foreground"/><input required minLength={2} value={companyName} onChange={e=>setCompanyName(e.target.value)} placeholder={t("اسم الشركة أو المتجر")} className="min-w-0 flex-1 bg-transparent py-3 text-sm outline-none"/></span></label>
     <label className="block"><span className="mb-1.5 block text-xs font-semibold">اختر نشاطك التجاري — 17 نشاطاً</span><select required value={businessCategory} onChange={e=>{setBusinessCategory(e.target.value);setBusinessSubtype("");}} className="w-full rounded-xl border bg-background px-3 py-3 text-sm">{businessActivities.map(item=><option key={item.code} value={item.code}>{t(item.label)}</option>)}</select></label>
     {businessCategory!=="other"&&<label className="block"><span className="mb-1.5 block text-xs font-semibold">التخصص أو نوع المتجر</span><select value={businessSubtype} onChange={e=>setBusinessSubtype(e.target.value)} className="w-full rounded-xl border bg-background px-3 py-3 text-sm"><option value="">اختر النوع (اختياري)</option>{selectedActivity.subtypes.map(item=><option key={item} value={item}>{item}</option>)}</select></label>}
     {businessCategory==="other"&&<label className="block"><span className="mb-1.5 block text-xs font-semibold">اكتب اسم النشاط</span><input required minLength={2} maxLength={120} value={customActivityName} onChange={e=>setCustomActivityName(e.target.value)} placeholder={t("اسم النشاط التجاري")} className="w-full rounded-xl border bg-background px-3 py-3 text-sm"/></label>}
    </>}
    {error&&<p role="alert" className="rounded-xl bg-destructive/10 px-3 py-2 text-xs text-destructive">{error}</p>}
    {notice&&<p role="status" className="rounded-xl bg-success-soft px-3 py-2 text-xs leading-6 text-success">{notice}</p>}
    <button disabled={busy} className="w-full rounded-xl border border-primary/15 bg-primary px-4 py-3 text-sm font-bold text-primary-foreground shadow-sm transition-all duration-200 hover:-translate-y-0.5 hover:shadow-md active:scale-[0.99] disabled:opacity-60">{busy?"جارٍ التنفيذ...":workspaceOnly?"إنشاء مساحة الشركة":mode==="signup"?t("إنشاء حساب المدير"):t("تسجيل الدخول")}</button>
   </form>
   {!user&&<button type="button" onClick={()=>{setMode(mode==="signup"?"login":"signup");setError("");setNotice("");}} className="mt-4 w-full rounded-xl border border-border bg-background py-2.5 text-xs font-semibold text-primary shadow-sm transition-all hover:bg-muted hover:shadow-md">{mode==="signup"?"عندي حساب — تسجيل الدخول":"إنشاء حساب مدير جديد"}</button>}
   <p className="mt-3 text-center text-[10px] leading-4 text-muted-foreground">اختيار نوع الدخول لا يمنح صلاحيات إضافية؛ النظام يتحقق من دور الحساب المسجل.</p>
  </section>
 </main>;
}

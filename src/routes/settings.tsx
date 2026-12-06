import { createFileRoute } from "@tanstack/react-router";
import { getArabicErrorMessage } from "@/lib/error-messages";
import { useCallback, useEffect, useState } from "react";
import { Card, Page, PageHeader, Pill, SectionTitle } from "@/components/app/ui";
import { Fingerprint } from "lucide-react";
import { useAuth } from "@/lib/auth";
import { useRole } from "@/lib/role";
import { supabase } from "@/lib/supabase";
import { recordAudit } from "@/lib/audit";
import { pageHead } from "@/lib/seo";

export const Route = createFileRoute("/settings")({
  head: () => pageHead("الإعدادات", "إعدادات مساحة الشركة والصلاحيات."),
  component: SettingsPage,
});

type Settings = { ai_enabled: boolean; auto_close_hours: number; complaint_alerts: boolean; response_tone: "friendly"|"formal"|"iraqi"|"concise" };
type Appearance = { fontSize: number; primary: string; background: string; logoUrl: string; sounds: boolean };
const defaultAppearance: Appearance = { fontSize: 16, primary: "#6d28d9", background: "#fafafa", logoUrl: "", sounds: true };

function SettingsPage() {
  const { membership, user } = useAuth();
  const { role } = useRole();
  const [settings,setSettings] = useState<Settings>({ai_enabled:false,auto_close_hours:24,complaint_alerts:true,response_tone:"iraqi"});
  const [loading,setLoading] = useState(true);
  const [saving,setSaving] = useState(false);
  const [error,setError] = useState("");
  const [notice,setNotice] = useState("");
  const [passkeyBusy,setPasskeyBusy] = useState(false);
  const [passkeyMessage,setPasskeyMessage] = useState("");
  const [appearance,setAppearance] = useState<Appearance>(defaultAppearance);
  const [appearanceNotice,setAppearanceNotice] = useState("");
  const appearanceKey = `socialbiz.appearance.${user?.id ?? "guest"}`;
  useEffect(() => {
    try {
      const saved = localStorage.getItem(appearanceKey);
      const next = saved ? { ...defaultAppearance, ...JSON.parse(saved) } as Appearance : defaultAppearance;
      setAppearance(next);
      document.documentElement.style.fontSize = `${next.fontSize}px`;
      document.documentElement.style.setProperty("--primary", next.primary);
      document.documentElement.style.setProperty("--background", next.background);
    } catch { /* Keep the default appearance if local preferences are unreadable. */ }
  }, [appearanceKey]);
  function saveAppearance() {
    localStorage.setItem(appearanceKey, JSON.stringify(appearance));
    document.documentElement.style.fontSize = `${appearance.fontSize}px`;
    document.documentElement.style.setProperty("--primary", appearance.primary);
    document.documentElement.style.setProperty("--background", appearance.background);
    window.dispatchEvent(new Event("socialbiz-appearance-change"));
    setAppearanceNotice("تم حفظ مظهر هذا الحساب على هذا الجهاز.");
  }
  function previewSound() {
    try {
      const context = new window.AudioContext();
      const oscillator = context.createOscillator();
      const gain = context.createGain();
      oscillator.type = "sine";
      oscillator.frequency.value = 660;
      gain.gain.value = 0.06;
      oscillator.connect(gain); gain.connect(context.destination);
      oscillator.start(); oscillator.stop(context.currentTime + 0.18);
      oscillator.onended = () => void context.close();
    } catch { setAppearanceNotice("المتصفح لا يدعم معاينة الصوت."); }
  }
  const canEdit = role === "manager";
  const load = useCallback(async()=>{
    if(!membership)return;
    const {data,error:err}=await supabase.from("company_settings").select("ai_enabled,auto_close_hours,complaint_alerts,response_tone").eq("company_id",membership.companyId).maybeSingle();
    if(err)setError(getArabicErrorMessage(err));
    else if(data)setSettings(data as Settings);
    setLoading(false);
  },[membership]);
  useEffect(()=>{void load()},[load]);
  async function save(patch:Partial<Settings>){
    if(!membership||!canEdit)return;
    const next={...settings,...patch};setSettings(next);setSaving(true);setError("");setNotice("");
    const {error:err}=await supabase.from("company_settings").upsert({company_id:membership.companyId,...next,updated_at:new Date().toISOString()});
    if(err){setError(getArabicErrorMessage(err));await load()}else {await recordAudit(membership.companyId,"تعديل إعدادات الشركة","company_settings");setNotice("تم حفظ الإعدادات.");}
    setSaving(false);
  }
  const switches:[string,keyof Pick<Settings,"ai_enabled"|"complaint_alerts">,string][]=[
    ["تفعيل المساعد الذكي","ai_enabled","يظل متوقفاً حتى ربط مزود الذكاء الاصطناعي واختباره."],
    ["تنبيه المشرف عند الشكاوى","complaint_alerts","إعداد محفوظ، ويحتاج ربط نظام التنبيهات."],
  ];
  return <Page>
    <PageHeader title="الإعدادات" subtitle={membership?.companyName+" · الإعدادات محفوظة لكل شركة بشكل مستقل"}/>
    {error&&<p role="alert" className="rounded-xl bg-destructive/10 p-3 text-xs text-destructive">{error}</p>}
    {notice&&<p role="status" className="rounded-xl bg-success-soft p-3 text-xs text-success">{notice}</p>}
    <section><SectionTitle title="تفضيلات مساحة العمل" hint={canEdit?"تحكم المدير":"عرض فقط"}/>
      <Card className="divide-y p-0 sm:p-0">
        {loading?<p className="p-5 text-sm text-muted-foreground">جارٍ التحميل...</p>:switches.map(([label,key,desc])=><div key={key} className="flex items-center justify-between gap-4 px-4 py-4">
          <div><p className="text-sm font-semibold">{label}</p><p className="mt-1 text-xs text-muted-foreground">{desc}</p></div>
          <button disabled={!canEdit||saving} onClick={()=>void save({[key]:!settings[key]})} aria-pressed={settings[key]} className={`h-7 w-12 shrink-0 rounded-full p-1 transition ${settings[key]?"bg-primary":"bg-muted"} disabled:opacity-50`}><span className={`block size-5 rounded-full bg-white shadow transition ${settings[key]?"translate-x-5":"translate-x-0"}`}/></button>
        </div>)}
        <div className="flex items-center justify-between gap-4 px-4 py-4"><div><p className="text-sm font-semibold">إغلاق المحادثة الخاملة بعد</p><p className="text-xs text-muted-foreground">عدد الساعات قبل الإغلاق التلقائي (الإعداد محفوظ، التنفيذ لاحقاً).</p></div><select disabled={!canEdit||saving} value={settings.auto_close_hours} onChange={e=>void save({auto_close_hours:Number(e.target.value)})} className="rounded-xl border bg-background px-3 py-2 text-sm"><option value={12}>12 ساعة</option><option value={24}>24 ساعة</option><option value={48}>48 ساعة</option><option value={72}>72 ساعة</option></select></div>
        <div className="flex items-center justify-between gap-4 px-4 py-4"><div><p className="text-sm font-semibold">نبرة الرد المعتمدة</p><p className="text-xs text-muted-foreground">تُستخدم لاحقاً عند ربط المساعد الذكي.</p></div><select disabled={!canEdit||saving} value={settings.response_tone} onChange={e=>void save({response_tone:e.target.value as Settings["response_tone"]})} className="rounded-xl border bg-background px-3 py-2 text-sm"><option value="iraqi">عراقي ودود</option><option value="friendly">ودود</option><option value="formal">رسمي</option><option value="concise">مختصر</option></select></div>
      </Card>
    </section>
    <section><SectionTitle title="تخصيص المظهر" hint="إعدادات خاصة بحسابك وعلى هذا الجهاز"/>
      <Card className="space-y-4">
        <div>
          <div className="flex items-center justify-between gap-3"><label htmlFor="font-size" className="text-sm font-semibold">تكبير وتصغير الكتابة</label><span className="text-xs tabular-nums text-muted-foreground">{appearance.fontSize}px</span></div>
          <input id="font-size" type="range" min="14" max="22" step="1" value={appearance.fontSize} onChange={e=>setAppearance(v=>({...v,fontSize:Number(e.target.value)}))} className="mt-3 w-full"/>
          <p className="mt-1 text-xs text-muted-foreground">يتغير حجم النصوص في واجهة التطبيق.</p>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="grid gap-2 text-sm font-semibold">لون الواجهة الرئيسية
            <input type="color" value={appearance.primary} onChange={e=>setAppearance(v=>({...v,primary:e.target.value}))} className="h-11 w-full rounded-lg border bg-background p-1"/>
          </label>
          <label className="grid gap-2 text-sm font-semibold">لون خلفية التطبيق
            <input type="color" value={appearance.background} onChange={e=>setAppearance(v=>({...v,background:e.target.value}))} className="h-11 w-full rounded-lg border bg-background p-1"/>
          </label>
        </div>
        <label className="grid gap-2 text-sm font-semibold">رابط شعار الشركة أو المتجر
          <input type="url" value={appearance.logoUrl} onChange={e=>setAppearance(v=>({...v,logoUrl:e.target.value}))} placeholder="https://example.com/logo.png" className="rounded-xl border bg-background px-3 py-3 text-sm font-normal"/>
        </label>
        {appearance.logoUrl && <img src={appearance.logoUrl} alt="معاينة الشعار" className="size-16 rounded-xl border bg-white object-contain p-1"/>}
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-secondary/50 p-3">
          <div><p className="text-sm font-semibold">التنبيهات الصوتية</p><p className="mt-1 text-xs text-muted-foreground">تفضيل الصوت محفوظ، مع زر لتجربة النغمة.</p></div>
          <input aria-label="تفعيل التنبيهات الصوتية" type="checkbox" checked={appearance.sounds} onChange={e=>setAppearance(v=>({...v,sounds:e.target.checked}))} className="size-5"/>
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={previewSound} className="rounded-xl border px-4 py-2.5 text-sm font-semibold">تجربة الصوت</button>
          <button type="button" onClick={saveAppearance} className="rounded-xl bg-primary px-4 py-2.5 text-sm font-bold text-primary-foreground">حفظ المظهر</button>
        </div>
        {appearanceNotice && <p role="status" className="text-xs text-success">{appearanceNotice}</p>}
        <p className="text-[11px] leading-5 text-muted-foreground">إعدادات المظهر والشعار تحفظ على جهازك لهذا الحساب. ربط نغمات كل أنواع التنبيهات داخل التطبيق ما زال يحتاج اختباراً مستقلاً.</p>
      </Card>
    </section>
    <section><SectionTitle title="الدخول بالبصمة" hint="Face ID / Touch ID / مفتاح مرور"/>
      <Card>
        <div className="flex items-start gap-3"><div className="grid size-11 shrink-0 place-items-center rounded-xl bg-secondary text-primary"><Fingerprint className="size-6"/></div><div className="min-w-0 flex-1"><p className="font-semibold">تسجيل بصمة هذا الجهاز لحسابك</p><p className="mt-1 text-xs leading-6 text-muted-foreground">يسجل الجهاز مفتاح مرور آمن لحسابك. عند الدخول لاحقاً يطلب الجهاز Face ID أو Touch ID أو رمز قفل الجهاز حسب دعمه. لا يتم إرسال صورة بصمتك إلى التطبيق.</p></div></div>
        {passkeyMessage&&<p role="status" className="mt-3 rounded-xl bg-secondary p-3 text-xs leading-5">{passkeyMessage}</p>}
        <button disabled={passkeyBusy||!user} onClick={async()=>{setPasskeyBusy(true);setPasskeyMessage("");try{const {data,error}=await supabase.auth.registerPasskey();if(error)throw error;setPasskeyMessage("تم تسجيل مفتاح المرور لهذا الحساب على الجهاز.");}catch(err){setPasskeyMessage(err instanceof Error?err.message:"تعذر تسجيل البصمة. تأكد من تفعيل Passkeys في إعدادات Supabase Auth وأن الموقع يعمل عبر HTTPS.");}finally{setPasskeyBusy(false);}}} className="mt-4 flex w-full items-center justify-center gap-2 rounded-xl bg-primary px-4 py-3 text-sm font-bold text-primary-foreground disabled:opacity-50"><Fingerprint className="size-5"/>{passkeyBusy?"جارٍ تسجيل البصمة...":"تسجيل البصمة لهذا الحساب"}</button>
        <p className="mt-2 text-[11px] leading-5 text-muted-foreground">ميزة Passkeys تجريبية حالياً في Supabase وتتطلب تفعيلها مرة واحدة من إعدادات Authentication قبل أن تعمل.</p>
      </Card>
    </section>
    <Card><div className="flex items-center justify-between gap-3"><div><p className="font-semibold">حالة المساعد الذكي</p><p className="mt-1 text-xs text-muted-foreground">تفعيل الإعداد لا يعني أن الرد الآلي يعمل قبل ربط مزود الذكاء الاصطناعي.</p></div><Pill tone="warning">غير مربوط</Pill></div></Card>
    {!canEdit&&<p className="text-xs text-muted-foreground">التعديل متاح للمدير فقط.</p>}
  </Page>;
}

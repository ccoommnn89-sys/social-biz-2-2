import { createFileRoute } from "@tanstack/react-router";
import { getArabicErrorMessage } from "@/lib/error-messages";
import { useCallback, useEffect, useState } from "react";
import { Card, Page, PageHeader, Pill, SectionTitle } from "@/components/app/ui";
import { useAuth } from "@/lib/auth";
import { useRole } from "@/lib/role";
import { supabase } from "@/lib/supabase";
import { recordAudit } from "@/lib/audit";
import { pageHead } from "@/lib/seo";
import { notificationSoundOptions, playNotificationSound, type NotificationSoundType } from "@/lib/notification-sound";

export const Route = createFileRoute("/settings")({
  head: () => pageHead("الإعدادات", "إعدادات مساحة الشركة والصلاحيات."),
  component: SettingsPage,
});

type Settings = { ai_enabled: boolean; auto_close_hours: number; complaint_alerts: boolean; response_tone: "friendly"|"formal"|"iraqi"|"concise" };
type Appearance = { fontSize: number; palette: string; logoUrl: string; sounds: boolean; soundType: NotificationSoundType };
const palettes = [
  { id: "green", label: "أخضر مدارك", swatch: "#24966b", primary: "oklch(0.58 0.16 155)", background: "oklch(0.985 0.012 155)" },
  { id: "blue", label: "أزرق", swatch: "#3478c8", primary: "oklch(0.56 0.16 255)", background: "oklch(0.985 0.012 255)" },
  { id: "purple", label: "بنفسجي", swatch: "#8055b8", primary: "oklch(0.56 0.16 295)", background: "oklch(0.985 0.012 295)" },
  { id: "cyan", label: "سماوي", swatch: "#168eae", primary: "oklch(0.58 0.13 220)", background: "oklch(0.985 0.012 220)" },
  { id: "teal", label: "تركوازي", swatch: "#168f91", primary: "oklch(0.57 0.13 190)", background: "oklch(0.985 0.012 190)" },
  { id: "orange", label: "برتقالي", swatch: "#c87528", primary: "oklch(0.62 0.16 55)", background: "oklch(0.99 0.012 75)" },
  { id: "red", label: "أحمر", swatch: "#c94d4d", primary: "oklch(0.57 0.18 25)", background: "oklch(0.99 0.012 25)" },
  { id: "pink", label: "وردي", swatch: "#c65389", primary: "oklch(0.59 0.16 350)", background: "oklch(0.99 0.012 350)" },
  { id: "gold", label: "ذهبي", swatch: "#a88927", primary: "oklch(0.62 0.13 85)", background: "oklch(0.99 0.012 85)" },
  { id: "gray", label: "رمادي", swatch: "#64748b", primary: "oklch(0.52 0.035 255)", background: "oklch(0.985 0.006 255)" },
] as const;
const defaultAppearance: Appearance = { fontSize: 16, palette: "green", logoUrl: "", sounds: true, soundType: "chime" };

function applyPalette(paletteId: string) {
  const palette = palettes.find((item) => item.id === paletteId) ?? palettes[0];
  const root = document.documentElement.style;
  const primary = palette.primary;
  const mix = (amount: number, other: string) => `color-mix(in oklab, ${primary} ${amount}%, ${other})`;

  // Apply one coordinated set of semantic tokens so old green tints cannot remain
  // mixed with the newly selected palette.
  root.setProperty("--primary", primary);
  root.setProperty("--primary-foreground", "oklch(0.99 0 0)");
  root.setProperty("--primary-glow", mix(72, "white"));
  root.setProperty("--background", palette.background);
  root.setProperty("--foreground", "oklch(0.22 0.015 250)");
  root.setProperty("--card", "oklch(1 0 0)");
  root.setProperty("--card-foreground", "oklch(0.22 0.015 250)");
  root.setProperty("--popover", "oklch(1 0 0)");
  root.setProperty("--popover-foreground", "oklch(0.22 0.015 250)");
  root.setProperty("--secondary", mix(10, "white"));
  root.setProperty("--secondary-foreground", mix(78, "black"));
  root.setProperty("--muted", mix(6, "oklch(0.96 0.006 250)"));
  root.setProperty("--muted-foreground", "oklch(0.48 0.015 250)");
  root.setProperty("--accent", mix(14, "white"));
  root.setProperty("--accent-foreground", mix(82, "black"));
  root.setProperty("--border", mix(16, "oklch(0.90 0.006 250)"));
  root.setProperty("--input", mix(18, "oklch(0.89 0.006 250)"));
  root.setProperty("--ring", primary);
  root.setProperty("--sidebar", palette.background);
  root.setProperty("--sidebar-foreground", "oklch(0.24 0.015 250)");
  root.setProperty("--sidebar-primary", primary);
  root.setProperty("--sidebar-primary-foreground", "oklch(0.99 0 0)");
  root.setProperty("--sidebar-accent", mix(11, "white"));
  root.setProperty("--sidebar-accent-foreground", mix(82, "black"));
  root.setProperty("--sidebar-border", mix(16, "oklch(0.90 0.006 250)"));
  root.setProperty("--sidebar-ring", primary);
  root.setProperty("--chart-1", primary);
  root.setProperty("--chart-2", mix(72, "oklch(0.64 0.09 175)"));
  root.setProperty("--chart-3", mix(48, "oklch(0.68 0.13 75)"));
  root.setProperty("--chart-4", mix(38, "oklch(0.58 0.08 225)"));
  root.setProperty("--chart-5", mix(28, "oklch(0.73 0.11 90)"));
}

function SettingsPage() {
  const { membership, user } = useAuth();
  const { role } = useRole();
  const [settings,setSettings] = useState<Settings>({ai_enabled:false,auto_close_hours:24,complaint_alerts:true,response_tone:"iraqi"});
  const [loading,setLoading] = useState(true);
  const [saving,setSaving] = useState(false);
  const [error,setError] = useState("");
  const [notice,setNotice] = useState("");
  const [appearance,setAppearance] = useState<Appearance>(defaultAppearance);
  const [appearanceNotice,setAppearanceNotice] = useState("");
  const appearanceKey = `socialbiz.appearance.${user?.id ?? "guest"}`;
  useEffect(() => {
    try {
      const saved = localStorage.getItem(appearanceKey);
      const parsed = saved ? JSON.parse(saved) as Partial<Appearance> : {};
      const next: Appearance = {
        ...defaultAppearance,
        ...parsed,
        palette: palettes.some((item) => item.id === parsed.palette) ? parsed.palette! : "green",
        soundType: notificationSoundOptions.some((item) => item.value === parsed.soundType) ? parsed.soundType as NotificationSoundType : "chime",
      };
      setAppearance(next);
      document.documentElement.style.fontSize = `${next.fontSize}px`;
      applyPalette(next.palette);
    } catch { /* Keep the default appearance if local preferences are unreadable. */ }
  }, [appearanceKey]);
  function saveAppearance() {
    localStorage.setItem(appearanceKey, JSON.stringify(appearance));
    document.documentElement.style.fontSize = `${appearance.fontSize}px`;
    applyPalette(appearance.palette);
    window.dispatchEvent(new Event("socialbiz-appearance-change"));
    setAppearanceNotice("تم حفظ المظهر المختار لهذا الحساب على هذا الجهاز.");
  }
  function previewSound() {
    if (typeof window.AudioContext === "undefined") {
      setAppearanceNotice("المتصفح لا يدعم معاينة الصوت.");
      return;
    }
    playNotificationSound(appearance.soundType);
    setAppearanceNotice("تم تشغيل معاينة النغمة المختارة.");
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
        <div className="space-y-3">
          <div><p className="text-sm font-semibold">لون التطبيق</p><p className="mt-1 text-xs text-muted-foreground">اختر واحداً من 10 ألوان متناسقة؛ لون الواجهة والخلفية يتغيران معاً حتى لا تتعارض الألوان.</p></div>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
            {palettes.map((palette) => <button key={palette.id} type="button" aria-pressed={appearance.palette === palette.id}
              onClick={() => { setAppearance(v => ({ ...v, palette: palette.id })); applyPalette(palette.id); }}
              className={`flex items-center gap-2 rounded-xl border px-3 py-3 text-xs font-bold transition ${appearance.palette === palette.id ? "border-primary bg-primary/10 ring-2 ring-primary/30" : "bg-background hover:bg-muted"}`}>
              <span className="size-5 shrink-0 rounded-full border border-black/10" style={{ backgroundColor: palette.swatch }}/>
              <span>{palette.label}</span>
              {appearance.palette === palette.id && <span className="ms-auto text-primary">✓</span>}
            </button>)}
          </div>
        </div>
        <label className="grid gap-2 text-sm font-semibold">رابط شعار الشركة أو المتجر
          <input type="url" value={appearance.logoUrl} onChange={e=>setAppearance(v=>({...v,logoUrl:e.target.value}))} placeholder="https://example.com/logo.png" className="rounded-xl border bg-background px-3 py-3 text-sm font-normal"/>
        </label>
        {appearance.logoUrl && <img src={appearance.logoUrl} alt="معاينة الشعار" className="size-16 rounded-xl border bg-white object-contain p-1"/>}
        <div className="space-y-3 rounded-xl bg-secondary/50 p-3">
          <div className="flex items-center justify-between gap-4">
            <div><p className="text-sm font-semibold">التنبيهات الصوتية</p><p className="mt-1 text-xs text-muted-foreground">فعّل الصوت واختر النغمة التي تسمعها عند وصول تنبيه جديد.</p></div>
            <input aria-label="تفعيل التنبيهات الصوتية" type="checkbox" checked={appearance.sounds} onChange={e=>setAppearance(v=>({...v,sounds:e.target.checked}))} className="size-5"/>
          </div>
          <label className="grid gap-2 text-sm font-semibold">نغمة الإشعار
            <select value={appearance.soundType} onChange={e=>setAppearance(v=>({...v,soundType:e.target.value as NotificationSoundType}))} disabled={!appearance.sounds} className="rounded-xl border bg-background px-3 py-2.5 text-sm font-normal disabled:opacity-50">
              {notificationSoundOptions.map(option=><option key={option.value} value={option.value}>{option.label}</option>)}
            </select>
          </label>
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={previewSound} className="rounded-xl border px-4 py-2.5 text-sm font-semibold">تجربة الصوت</button>
          <button type="button" onClick={saveAppearance} className="rounded-xl bg-primary px-4 py-2.5 text-sm font-bold text-primary-foreground">حفظ المظهر</button>
        </div>
        {appearanceNotice && <p role="status" className="text-xs text-success">{appearanceNotice}</p>}
        <p className="text-[11px] leading-5 text-muted-foreground">إعدادات المظهر والشعار تحفظ على جهازك لهذا الحساب. ربط نغمات كل أنواع التنبيهات داخل التطبيق ما زال يحتاج اختباراً مستقلاً.</p>
      </Card>
    </section>
    <Card><div className="flex items-center justify-between gap-3"><div><p className="font-semibold">حالة المساعد الذكي</p><p className="mt-1 text-xs text-muted-foreground">تفعيل الإعداد لا يعني أن الرد الآلي يعمل قبل ربط مزود الذكاء الاصطناعي.</p></div><Pill tone="warning">غير مربوط</Pill></div></Card>
    {!canEdit&&<p className="text-xs text-muted-foreground">التعديل متاح للمدير فقط.</p>}
  </Page>;
}

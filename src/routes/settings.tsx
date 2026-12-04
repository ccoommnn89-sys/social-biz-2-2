import { createFileRoute } from "@tanstack/react-router";
import { useCallback, useEffect, useState } from "react";
import { Card, Page, PageHeader, Pill, SectionTitle } from "@/components/app/ui";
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

function SettingsPage() {
  const { membership } = useAuth();
  const { role } = useRole();
  const [settings,setSettings] = useState<Settings>({ai_enabled:false,auto_close_hours:24,complaint_alerts:true,response_tone:"iraqi"});
  const [loading,setLoading] = useState(true);
  const [saving,setSaving] = useState(false);
  const [error,setError] = useState("");
  const [notice,setNotice] = useState("");
  const canEdit = role === "manager";
  const load = useCallback(async()=>{
    if(!membership)return;
    const {data,error:err}=await supabase.from("company_settings").select("ai_enabled,auto_close_hours,complaint_alerts,response_tone").eq("company_id",membership.companyId).maybeSingle();
    if(err)setError(err.message);
    else if(data)setSettings(data as Settings);
    setLoading(false);
  },[membership]);
  useEffect(()=>{void load()},[load]);
  async function save(patch:Partial<Settings>){
    if(!membership||!canEdit)return;
    const next={...settings,...patch};setSettings(next);setSaving(true);setError("");setNotice("");
    const {error:err}=await supabase.from("company_settings").upsert({company_id:membership.companyId,...next,updated_at:new Date().toISOString()});
    if(err){setError(err.message);await load()}else {await recordAudit(membership.companyId,"تعديل إعدادات الشركة","company_settings");setNotice("تم حفظ الإعدادات.");}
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
    <Card><div className="flex items-center justify-between gap-3"><div><p className="font-semibold">حالة المساعد الذكي</p><p className="mt-1 text-xs text-muted-foreground">تفعيل الإعداد لا يعني أن الرد الآلي يعمل قبل ربط مزود الذكاء الاصطناعي.</p></div><Pill tone="warning">غير مربوط</Pill></div></Card>
    {!canEdit&&<p className="text-xs text-muted-foreground">التعديل متاح للمدير فقط.</p>}
  </Page>;
}

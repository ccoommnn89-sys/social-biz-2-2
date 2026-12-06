import { createFileRoute } from "@tanstack/react-router";
import { getArabicErrorMessage } from "@/lib/error-messages";
import { useCallback, useEffect, useState } from "react";
import { Card, Page, PageHeader, Pill, SectionTitle } from "@/components/app/ui";
import { useAuth } from "@/lib/auth";
import { supabase } from "@/lib/supabase";
import { recordAudit } from "@/lib/audit";
import { pageHead } from "@/lib/seo";

export const Route = createFileRoute("/notifications")({
  head: () => pageHead("التنبيهات", "تنبيهات المهام والطلبات والرسائل الجديدة."),
  component: NotificationsPage,
});

type Notification = {
  id: string; company_id: string; notification_type: string; title: string;
  body: string; entity_id: string | null; created_at: string; read_at: string | null;
};
const typeLabel = (value: string) => value === "task" ? "مهمة" : value === "order" ? "طلب" : value === "message" ? "رسالة" : "تنبيه";
const typeTone = (value: string): "primary" | "success" | "warning" | "muted" =>
  value === "message" ? "primary" : value === "order" ? "success" : value === "task" ? "warning" : "muted";

function NotificationsPage() {
  const { membership, user } = useAuth();
  const [items, setItems] = useState<Notification[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);
  const load = useCallback(async () => {
    if (!membership || !user) return;
    const { data, error: fetchError } = await supabase.from("notifications")
      .select("id,company_id,notification_type,title,body,entity_id,created_at,read_at")
      .eq("company_id", membership.companyId)
      .eq("recipient_user_id", user.id)
      .order("created_at", { ascending: false }).limit(150);
    if (fetchError) setError(getArabicErrorMessage(fetchError));
    else { setItems((data ?? []) as Notification[]); setError(""); }
    setLoading(false);
  }, [membership, user]);

  useEffect(() => { void load(); }, [load]);
  useEffect(() => {
    if (!membership || !user) return;
    const channel = supabase.channel("notifications-" + user.id)
      .on("postgres_changes", {
        event: "INSERT", schema: "public", table: "notifications",
        filter: "recipient_user_id=eq." + user.id,
      }, () => {
        try {
          const prefs = JSON.parse(localStorage.getItem(`socialbiz.appearance.${user.id}`) ?? "{}");
          if (prefs.sounds !== false && typeof window.AudioContext !== "undefined") {
            const context = new window.AudioContext();
            const oscillator = context.createOscillator();
            const gain = context.createGain();
            oscillator.type = "sine"; oscillator.frequency.value = 740;
            gain.gain.value = 0.045;
            oscillator.connect(gain); gain.connect(context.destination);
            oscillator.start(); oscillator.stop(context.currentTime + 0.16);
            oscillator.onended = () => void context.close();
          }
        } catch { /* Sound is optional; notification delivery must continue if audio is unavailable. */ }
        void load();
      })
      .subscribe();
    return () => { void supabase.removeChannel(channel); };
  }, [membership, user, load]);

  async function markRead(item: Notification) {
    if (!membership || item.read_at) return;
    setBusyId(item.id); setError("");
    const { data, error: updateError } = await supabase.rpc("mark_notification_read", { p_notification_id: item.id });
    if (updateError) setError(getArabicErrorMessage(updateError));
    else if (!data) setError("لم نتمكن من تحديث التنبيه.");
    else {
      await recordAudit(membership.companyId, "قراءة تنبيه", "notification", item.id);
      setItems((rows) => rows.map((row) => row.id === item.id ? { ...row, read_at: new Date().toISOString() } : row));
    }
    setBusyId(null);
  }

  const unread = items.filter((item) => !item.read_at).length;
  return <Page>
    <div className="flex items-start justify-between gap-3">
      <PageHeader title="التنبيهات" subtitle="تصل هنا إشعارات إسناد المهام والطلبات والرسائل الجديدة." />
      <Pill tone={unread ? "warning" : "success"}>{unread} غير مقروء</Pill>
    </div>
    {error && <p role="alert" className="rounded-xl bg-destructive/10 px-3 py-2 text-xs text-destructive">{error}</p>}
    <div className="flex items-center justify-between gap-3">
      <SectionTitle title="آخر التنبيهات" hint={loading ? "جارٍ التحميل..." : items.length + " تنبيه"} />
      <button onClick={() => void load()} className="rounded-xl border px-3 py-2 text-xs font-semibold">تحديث</button>
    </div>
    <div className="space-y-2">
      {items.map((item) => <Card key={item.id} className={item.read_at ? "opacity-75" : "border-primary/30"}>
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2"><p className="font-bold">{item.title}</p><Pill tone={typeTone(item.notification_type)}>{typeLabel(item.notification_type)}</Pill>{!item.read_at && <Pill tone="warning">جديد</Pill>}</div>
            {item.body && <p className="mt-2 whitespace-pre-wrap text-sm text-muted-foreground">{item.body}</p>}
            <p className="mt-2 text-[11px] text-muted-foreground">{new Date(item.created_at).toLocaleString("ar-IQ")}</p>
          </div>
          {!item.read_at && <button disabled={busyId === item.id} onClick={() => void markRead(item)} className="shrink-0 rounded-lg border px-3 py-2 text-xs font-semibold disabled:opacity-50">{busyId === item.id ? "..." : "تحديد كمقروء"}</button>}
        </div>
      </Card>)}
      {!loading && !items.length && <Card><p className="py-6 text-center text-sm text-muted-foreground">ما عندك تنبيهات حالياً. راح تظهر هنا عند إسناد مهمة أو طلب أو وصول رسالة جديدة.</p></Card>}
    </div>
    <Card><p className="text-sm font-semibold">التنبيهات الفورية</p><p className="mt-2 text-xs leading-6 text-muted-foreground">التنبيهات تُنشأ من أحداث قاعدة البيانات وتصل مباشرة عند تفعيل اتصال Realtime. إشعارات الرسائل الخارجية تعتمد على وصول الرسائل إلى النظام عبر الربط الرسمي للمنصة.</p></Card>
  </Page>;
}

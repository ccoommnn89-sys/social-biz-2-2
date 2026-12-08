import { createFileRoute } from "@tanstack/react-router";
import { getArabicErrorMessage } from "@/lib/error-messages";
import { useCallback, useEffect, useState } from "react";
import { Card, Page, PageHeader, Pill } from "@/components/app/ui";
import { useAuth } from "@/lib/auth";
import { useRole } from "@/lib/role";
import { supabase } from "@/lib/supabase";
import { pageHead } from "@/lib/seo";

export const Route = createFileRoute("/subscription")({
  head: () => pageHead("الاشتراك", "حالة اشتراك الشركة وطلبات التجديد."),
  component: SubscriptionPage,
});

type Subscription = { plan_code: string; status: string; amount_iqd: number; starts_at: string; ends_at: string | null; trial_ends_at: string | null };
type Plan = { code: string; name: string; amount_iqd: number; max_channels: number; max_members: number; max_monthly_posts: number; description: string; features: string[] };
type PaymentRequest = { id: string; plan_code: string; amount_iqd: number; payment_reference: string | null; status: string; created_at: string; admin_note: string | null };
const dateLabel = (value?: string | null) => value ? new Date(value).toLocaleDateString("ar-IQ", { year: "numeric", month: "long", day: "numeric" }) : "—";

function SubscriptionPage() {
  const { membership, user } = useAuth();
  const { role } = useRole();
  const [subscription, setSubscription] = useState<Subscription | null>(null);
  const [plans, setPlans] = useState<Plan[]>([]);
  const [selectedPlanCode, setSelectedPlanCode] = useState("launch");
  const [requests, setRequests] = useState<PaymentRequest[]>([]);
  const [branchFeeTotal, setBranchFeeTotal] = useState(0);
  const [additionalBranchCount, setAdditionalBranchCount] = useState(0);
  const [reference, setReference] = useState("");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const load = useCallback(async () => {
    if (!membership) return;
    setLoading(true);
    const [subResult, requestResult, plansResult] = await Promise.all([
      supabase.from("company_subscriptions").select("plan_code,status,amount_iqd,starts_at,ends_at,trial_ends_at").eq("company_id", membership.companyId).maybeSingle(),
      supabase.from("subscription_payment_requests").select("id,plan_code,amount_iqd,payment_reference,status,created_at,admin_note").eq("company_id", membership.companyId).order("created_at", { ascending: false }).limit(5),
      supabase.from("subscription_plans").select("code,name,amount_iqd,max_channels,max_members,max_monthly_posts,description,features").order("sort_order"),
      supabase.from("company_branches").select("id,is_default,is_active,monthly_fee_iqd").eq("company_id", membership.companyId).eq("is_active", true),
    ]);
    if (subResult.error) setError("تعذر قراءة حالة الاشتراك: " + subResult.error.message);
    else setSubscription(subResult.data as Subscription | null);
    if (requestResult.error) setError((current) => current || "تعذر قراءة طلبات التجديد: " + requestResult.error.message);
    else setRequests((requestResult.data ?? []) as PaymentRequest[]);
    if (plansResult.error) setError((current) => current || "تعذر تحميل الباقات: " + plansResult.error.message);
    else setPlans((plansResult.data ?? []) as Plan[]);
    const { data: branchRows, error: branchError } = await supabase.from("company_branches")
      .select("id,is_default,is_active,monthly_fee_iqd").eq("company_id", membership.companyId).eq("is_active", true);
    if (branchError) setError((current) => current || "تعذر حساب رسوم الفروع: " + branchError.message);
    else {
      const extraBranches = (branchRows ?? []).filter((branch) => !branch.is_default);
      setAdditionalBranchCount(extraBranches.length);
      setBranchFeeTotal(extraBranches.reduce((sum, branch) => sum + Number(branch.monthly_fee_iqd || 0), 0));
    }
    setLoading(false);
  }, [membership?.companyId]);

  useEffect(() => { void load(); }, [load]);

  async function requestRenewal() {
    if (!membership || !user || role !== "manager") return;
    setBusy(true); setError(""); setNotice("");
    const pending = requests.some((item) => item.status === "pending");
    if (pending) {
      setError("لديك طلب تجديد قيد المراجعة بالفعل.");
      setBusy(false);
      return;
    }
    if (!selectedPlan) { setError("اختر باقة متاحة أولاً."); setBusy(false); return; }
    const { error: insertError } = await supabase.from("subscription_payment_requests").insert({
      company_id: membership.companyId,
      requested_by: user.id,
      plan_code: selectedPlan.code,
      amount_iqd: selectedPlan.amount_iqd + branchFeeTotal,
      payment_reference: reference.trim() || null,
    });
    if (insertError) setError("تعذر إرسال الطلب: " + getArabicErrorMessage(insertError));
    else {
      setNotice("وصل طلبك إلى إدارة المنصة. الاشتراك لا يتفعّل إلا بعد التحقق من الدفع واعتماده.");
      setReference("");
      await load();
    }
    setBusy(false);
  }

  const now = Date.now();
  const isTrial = subscription?.status === "trial" && !!subscription.trial_ends_at && new Date(subscription.trial_ends_at).getTime() > now;
  const isPaid = subscription?.status === "active" && !!subscription.ends_at && new Date(subscription.ends_at).getTime() > now;
  const statusText = isTrial ? "فترة تجريبية" : isPaid ? "اشتراك فعال" : subscription ? "منتهي أو موقوف" : "غير مهيأ";
  const statusTone = isTrial || isPaid ? "success" : "warning";
  const expiry = isTrial ? subscription?.trial_ends_at : subscription?.ends_at;
  const hasPending = requests.some((item) => item.status === "pending");
  const selectedPlan = plans.find((plan) => plan.code === selectedPlanCode) ?? null;
  const currentPlan = plans.find((plan) => plan.code === subscription?.plan_code) ?? null;

  return (
    <Page>
      <PageHeader title="اشتراك الشركة" subtitle={"إدارة اشتراك مساحة " + (membership?.companyName ?? "") + " — الاشتراك على الشركة ويشمل موظفيها."} />
      {error && <p role="alert" className="rounded-xl bg-destructive/10 p-3 text-xs text-destructive">{error}</p>}
      {notice && <p role="status" className="rounded-xl bg-success-soft p-3 text-xs leading-6 text-success">{notice}</p>}
      {loading ? <Card><p className="text-sm text-muted-foreground">جارٍ تحميل بيانات الاشتراك...</p></Card> : (
        <>
          <Card className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div><p className="text-xs text-muted-foreground">الباقة الحالية</p><h2 className="mt-1 text-xl font-bold">{currentPlan?.name ?? "غير محددة"}</h2></div>
              <Pill tone={statusTone}>{statusText}</Pill>
            </div>
            <div className="rounded-2xl bg-secondary/60 p-4">
              <p className="text-xs text-muted-foreground">السعر الشهري للشركة</p>
              <p className="mt-1 text-3xl font-black tabular-nums">{(subscription?.amount_iqd ?? currentPlan?.amount_iqd ?? 10000).toLocaleString("en-US")} <span className="text-base font-semibold">د.ع</span></p>
              <p className="mt-1 text-xs text-muted-foreground">يشمل الباقة الأساسية ورسوم الفروع الإضافية النشطة.</p>
              <p className="mt-2 text-xs text-muted-foreground">{additionalBranchCount} فروع إضافية × رسوم شهرية {branchFeeTotal.toLocaleString("en-US")} د.ع بالمجموع.</p>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="rounded-xl border p-3"><p className="text-xs text-muted-foreground">تاريخ البداية</p><p className="mt-1 text-sm font-semibold">{dateLabel(subscription?.starts_at)}</p></div>
              <div className="rounded-xl border p-3"><p className="text-xs text-muted-foreground">{isTrial ? "نهاية الفترة التجريبية" : "تاريخ الانتهاء"}</p><p className="mt-1 text-sm font-semibold">{dateLabel(expiry)}</p></div>
            </div>
            <div className="grid gap-2 text-xs text-muted-foreground sm:grid-cols-3">
              <p className="rounded-xl border p-3">الحسابات الاجتماعية: <strong>{currentPlan?.max_channels ?? "—"}</strong></p>
              <p className="rounded-xl border p-3">الموظفون: <strong>{currentPlan?.max_members ?? "—"}</strong></p>
              <p className="rounded-xl border p-3">مسودات المحتوى شهرياً: <strong>{currentPlan?.max_monthly_posts ?? "—"}</strong></p>
            </div>
            <ul className="space-y-2 text-sm text-muted-foreground">
              {(currentPlan?.features ?? ["إدارة الموظفين والصلاحيات ضمن مساحة الشركة","مراجعة واعتماد المحتوى"]).map((feature) => <li key={feature}>• {feature}</li>)}
            </ul>
          </Card>
          <Card className="space-y-3">
            <div><h2 className="font-bold">الباقات المتاحة</h2><p className="mt-1 text-xs text-muted-foreground">اختر الباقة المناسبة لشركتك. الحدود تطبق على الحسابات والموظفين ومسودات المحتوى.</p></div>
            <div className="grid gap-3 md:grid-cols-3">
              {plans.map((plan) => <button type="button" key={plan.code} onClick={() => setSelectedPlanCode(plan.code)} className={"rounded-2xl border p-3 text-right transition " + (selectedPlanCode === plan.code ? "border-primary bg-primary/5 ring-1 ring-primary" : "hover:bg-secondary/50")}>
                <p className="font-bold">{plan.name}</p><p className="mt-2 text-xl font-black tabular-nums">{plan.amount_iqd.toLocaleString("en-US")} <span className="text-xs font-semibold">د.ع/شهر</span></p>
                <p className="mt-1 text-[11px] text-muted-foreground">{plan.description}</p>
                <p className="mt-2 text-xs">حتى {plan.max_channels} حسابات • {plan.max_members} موظفين • {plan.max_monthly_posts} مسودة/شهر</p>
                <p className="mt-2 text-xs font-semibold text-primary">{selectedPlanCode === plan.code ? "الباقة المختارة" : "اختيار الباقة"}</p>
              </button>)}
            </div>
          </Card>
          <Card className="space-y-3">
            <div><h2 className="font-bold">طلب تجديد الاشتراك</h2><p className="mt-1 text-xs leading-6 text-muted-foreground">الدفع اليدوي قيد التنظيم. أرسل طلبك بعد اختيار الباقة، وستراجع إدارة المنصة الدفع قبل تفعيلها.</p></div>
            <label className="block text-xs font-semibold">رقم وصل الدفع أو مرجع التحويل (اختياري)
              <input value={reference} onChange={(event) => setReference(event.target.value)} maxLength={120} placeholder="اكتب رقم الوصل إذا دفعت مسبقاً" className="mt-2 w-full rounded-xl border bg-background px-3 py-3 text-sm font-normal"/>
            </label>
            <button type="button" disabled={busy || role !== "manager" || hasPending || !selectedPlan} onClick={() => void requestRenewal()} className="w-full rounded-xl bg-primary px-4 py-3 text-sm font-bold text-primary-foreground disabled:opacity-50">
              {busy ? "جارٍ إرسال الطلب..." : hasPending ? "طلبك قيد المراجعة" : selectedPlan ? `طلب اشتراك ${selectedPlan.name} — ${(selectedPlan.amount_iqd + branchFeeTotal).toLocaleString("en-US")} د.ع` : "اختر باقة أولاً"}
            </button>
            {role !== "manager" && <p className="text-xs text-muted-foreground">إرسال طلب التجديد متاح لمدير الشركة فقط.</p>}
            <p className="text-[11px] leading-5 text-muted-foreground">إرسال الطلب لا يسحب أموالاً ولا يفعّل الاشتراك تلقائياً. لا توجد بوابة دفع مرتبطة حالياً.</p>
          </Card>
          <Card className="space-y-3">
            <h2 className="font-bold">سجل طلبات التجديد</h2>
            {requests.length === 0 ? <p className="text-xs text-muted-foreground">لا توجد طلبات سابقة.</p> : requests.map((item) => (
              <div key={item.id} className="flex flex-wrap items-center justify-between gap-2 border-b pb-3 last:border-0 last:pb-0">
                <div><p className="text-sm font-semibold">{plans.find((plan) => plan.code === item.plan_code)?.name ?? item.plan_code} — {item.amount_iqd.toLocaleString("en-US")} د.ع</p><p className="text-[11px] text-muted-foreground">{dateLabel(item.created_at)}{item.payment_reference ? " • " + item.payment_reference : ""}</p>{item.admin_note && <p className="mt-1 text-xs text-destructive">{item.admin_note}</p>}</div>
                <Pill tone={item.status === "approved" ? "success" : item.status === "rejected" ? "danger" : "warning"}>{item.status === "approved" ? "مقبول" : item.status === "rejected" ? "مرفوض" : "قيد المراجعة"}</Pill>
              </div>
            ))}
          </Card>
        </>
      )}
    </Page>
  );
}

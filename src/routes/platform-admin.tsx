import { createFileRoute } from "@tanstack/react-router";
import { getArabicErrorMessage } from "@/lib/error-messages";
import { useCallback, useEffect, useState } from "react";
import { Card, Page, PageHeader, Pill } from "@/components/app/ui";
import { useAuth } from "@/lib/auth";
import { supabase } from "@/lib/supabase";
import { pageHead } from "@/lib/seo";

export const Route = createFileRoute("/platform-admin")({
  head: () => pageHead("إدارة الاشتراكات", "إدارة اشتراكات الشركات وطلبات التجديد."),
  component: PlatformAdminPage,
});

type CompanyRow = { id: string; name: string; created_at: string; company_subscriptions: { plan_code: string; status: string; amount_iqd: number; ends_at: string | null; trial_ends_at: string | null } | null };
type RequestRow = { id: string; company_id: string; plan_code: string; amount_iqd: number; payment_reference: string | null; created_at: string; requested_by: string };

const dateLabel = (value?: string | null) => value ? new Date(value).toLocaleDateString("ar-IQ", { year: "numeric", month: "long", day: "numeric" }) : "—";

function PlatformAdminPage() {
  const { user } = useAuth();
  const [isAdmin, setIsAdmin] = useState(false);
  const [checked, setChecked] = useState(false);
  const [companies, setCompanies] = useState<CompanyRow[]>([]);
  const [requests, setRequests] = useState<RequestRow[]>([]);
  const [busyId, setBusyId] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const load = useCallback(async () => {
    if (!user) return;
    setError("");
    const { data: admin, error: adminError } = await supabase.from("platform_admins").select("user_id").eq("user_id", user.id).maybeSingle();
    if (adminError) { setError(getArabicErrorMessage(adminError)); setChecked(true); return; }
    setIsAdmin(Boolean(admin));
    if (!admin) { setChecked(true); return; }
    const [companyResult, requestResult] = await Promise.all([
      supabase.from("companies").select("id,name,created_at,company_subscriptions(plan_code,status,amount_iqd,ends_at,trial_ends_at)").order("created_at", { ascending: false }),
      supabase.from("subscription_payment_requests").select("id,company_id,plan_code,amount_iqd,payment_reference,created_at,requested_by").eq("status", "pending").order("created_at", { ascending: true }),
    ]);
    if (companyResult.error) setError(companyResult.error.message);
    else setCompanies((companyResult.data ?? []) as unknown as CompanyRow[]);
    if (requestResult.error) setError((current) => current || requestResult.error.message);
    else setRequests((requestResult.data ?? []) as RequestRow[]);
    setChecked(true);
  }, [user?.id]);

  useEffect(() => { void load(); }, [load]);

  async function activate(companyId: string, planCode = "launch", paymentId?: string) {
    setBusyId(paymentId ?? companyId); setError(""); setNotice("");
    const { error: rpcError } = await supabase.rpc("platform_admin_activate_subscription", { p_company_id: companyId, p_plan_code: planCode, p_months: 1, p_payment_id: paymentId ?? null });
    if (rpcError) setError("تعذر التفعيل: " + getArabicErrorMessage(rpcError));
    else { setNotice("تم اعتماد الدفع وتفعيل شهر للشركة."); await load(); }
    setBusyId("");
  }

  async function reject(paymentId: string) {
    setBusyId(paymentId); setError(""); setNotice("");
    const { error: rpcError } = await supabase.rpc("platform_admin_reject_subscription_payment", { p_payment_id: paymentId, p_note: "لم يتم تأكيد الدفع" });
    if (rpcError) setError("تعذر رفض الطلب: " + getArabicErrorMessage(rpcError));
    else { setNotice("تم رفض الطلب."); await load(); }
    setBusyId("");
  }

  if (!checked) return <Page><Card><p className="text-sm text-muted-foreground">جارٍ التحقق من صلاحية مدير المنصة...</p></Card></Page>;
  if (!isAdmin) return <Page><PageHeader title="إدارة الاشتراكات" subtitle="هذه الصفحة مخصصة لمالك المنصة فقط."/><Card><Pill tone="danger">غير مصرح</Pill><p className="mt-3 text-sm text-muted-foreground">لا يملك هذا الحساب صلاحية إدارة اشتراكات جميع الشركات.</p></Card></Page>;

  const companyNames = new Map(companies.map((company) => [company.id, company.name]));
  return (
    <Page>
      <PageHeader title="إدارة اشتراكات المنصة" subtitle="لوحة المالك لمراجعة طلبات الدفع وتفعيل اشتراكات الشركات."/>
      {error && <p role="alert" className="rounded-xl bg-destructive/10 p-3 text-xs text-destructive">{error}</p>}
      {notice && <p role="status" className="rounded-xl bg-success-soft p-3 text-xs text-success">{notice}</p>}
      <div className="grid gap-3 sm:grid-cols-3">
        <Card><p className="text-xs text-muted-foreground">عدد الشركات</p><p className="mt-1 text-2xl font-black">{companies.length}</p></Card>
        <Card><p className="text-xs text-muted-foreground">طلبات تنتظر المراجعة</p><p className="mt-1 text-2xl font-black">{requests.length}</p></Card>
        <Card><p className="text-xs text-muted-foreground">باقات الاشتراك الشهرية</p><p className="mt-1 text-sm font-bold">الإطلاق: 10,000 د.ع</p><p className="text-sm font-bold">الاحترافية: 20,000 د.ع</p><p className="text-sm font-bold">الوكالات: 35,000 د.ع</p><p className="text-[11px] text-muted-foreground">لكل شركة شهرياً</p></Card>
      </div>
      <Card className="space-y-3">
        <div><h2 className="font-bold">طلبات الدفع المعلقة</h2><p className="mt-1 text-xs leading-6 text-muted-foreground">تحقق من استلام المبلغ خارج التطبيق قبل الضغط على اعتماد وتفعيل.</p></div>
        {requests.length === 0 ? <p className="text-xs text-muted-foreground">لا توجد طلبات معلقة.</p> : requests.map((request) => (
          <div key={request.id} className="rounded-xl border p-3">
            <div className="flex flex-wrap items-center justify-between gap-2"><p className="font-semibold">{companyNames.get(request.company_id) ?? "شركة غير معروفة"}</p><Pill tone="warning">قيد المراجعة</Pill></div>
            <p className="mt-1 text-xs text-muted-foreground">{request.plan_code === "agency" ? "باقة الوكالات" : request.plan_code === "pro" ? "الباقة الاحترافية" : "باقة الإطلاق"} • {request.amount_iqd.toLocaleString("en-US")} د.ع • {dateLabel(request.created_at)}</p>
            <p className="mt-1 break-all text-xs text-muted-foreground">مرجع الدفع: {request.payment_reference || "لم يرفق مرجع"}</p>
            <div className="mt-3 flex flex-wrap gap-2">
              <button disabled={!!busyId} onClick={() => void activate(request.company_id, request.plan_code, request.id)} className="rounded-xl bg-primary px-3 py-2 text-xs font-bold text-primary-foreground disabled:opacity-50">{busyId === request.id ? "جارٍ الاعتماد..." : "تأكيد الدفع وتفعيل شهر"}</button>
              <button disabled={!!busyId} onClick={() => void reject(request.id)} className="rounded-xl border px-3 py-2 text-xs font-semibold disabled:opacity-50">رفض الطلب</button>
            </div>
          </div>
        ))}
      </Card>
      <Card className="space-y-3">
        <h2 className="font-bold">الشركات والاشتراكات</h2>
        {companies.map((company) => {
          const sub = company.company_subscriptions;
          const isActive = sub?.status === "active" && !!sub.ends_at && new Date(sub.ends_at).getTime() > Date.now();
          const isTrial = sub?.status === "trial" && !!sub.trial_ends_at && new Date(sub.trial_ends_at).getTime() > Date.now();
          return <div key={company.id} className="flex flex-wrap items-center justify-between gap-3 border-b pb-3 last:border-0 last:pb-0">
            <div className="min-w-0"><p className="truncate text-sm font-semibold">{company.name}</p><p className="mt-1 text-xs text-muted-foreground">{sub?.plan_code === "agency" ? "باقة الوكالات" : sub?.plan_code === "pro" ? "الباقة الاحترافية" : "باقة الإطلاق"} • {isActive ? "ينتهي " + dateLabel(sub?.ends_at) : isTrial ? "تجريبي حتى " + dateLabel(sub?.trial_ends_at) : "منتهي أو موقوف"}</p></div>
            <div className="flex items-center gap-2"><Pill tone={isActive || isTrial ? "success" : "warning"}>{isActive ? "فعال" : isTrial ? "تجريبي" : "منتهي"}</Pill><button disabled={!!busyId} onClick={() => void activate(company.id, sub?.plan_code ?? "launch")} className="rounded-xl border px-3 py-2 text-xs font-semibold disabled:opacity-50">تفعيل شهر</button></div>
          </div>;
        })}
      </Card>
    </Page>
  );
}

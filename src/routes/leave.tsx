import { createFileRoute } from "@tanstack/react-router";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Card, Page, PageHeader, Pill, SectionTitle } from "@/components/app/ui";
import { useAuth } from "@/lib/auth";
import { useRole } from "@/lib/role";
import { supabase } from "@/lib/supabase";
import { recordAudit } from "@/lib/audit";
import { pageHead } from "@/lib/seo";

export const Route = createFileRoute("/leave")({
  head: () => pageHead("طلبات الإجازة", "إرسال طلبات الإجازة ومتابعة موافقة الإدارة."),
  component: LeavePage,
});

type LeaveRequest = {
  id: string;
  user_id: string;
  start_date: string;
  end_date: string;
  leave_type: "annual" | "sick" | "personal" | "unpaid" | "other";
  reason: string;
  status: "pending" | "approved" | "rejected";
  created_at: string;
  reviewed_at: string | null;
  employee_name?: string;
};

const typeLabels: Record<LeaveRequest["leave_type"], string> = {
  annual: "إجازة اعتيادية",
  sick: "إجازة مرضية",
  personal: "إجازة خاصة",
  unpaid: "إجازة بدون راتب",
  other: "نوع آخر",
};
const statusLabels: Record<LeaveRequest["status"], string> = {
  pending: "بانتظار الموافقة",
  approved: "موافق عليها",
  rejected: "مرفوضة",
};
const statusTone: Record<LeaveRequest["status"], "warning" | "success" | "danger"> = {
  pending: "warning",
  approved: "success",
  rejected: "danger",
};

function LeavePage() {
  const { membership, user } = useAuth();
  const { role } = useRole();
  const canReview = role === "manager" || role === "supervisor";
  const [requests, setRequests] = useState<LeaveRequest[]>([]);
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [leaveType, setLeaveType] = useState<LeaveRequest["leave_type"]>("annual");
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const load = useCallback(async () => {
    if (!membership || !user) return;
    setLoading(true);
    setError("");
    const { data, error: queryError } = await supabase
      .from("leave_requests")
      .select("id,user_id,start_date,end_date,leave_type,reason,status,created_at,reviewed_at")
      .eq("company_id", membership.companyId)
      .order("created_at", { ascending: false })
      .limit(200);
    if (queryError) {
      setError(queryError.message);
      setLoading(false);
      return;
    }
    const rows = (data ?? []) as LeaveRequest[];
    const ids = [...new Set(rows.map((item) => item.user_id))];
    const { data: profiles, error: profileError } = ids.length
      ? await supabase.from("profiles").select("id,display_name").in("id", ids)
      : { data: [], error: null };
    if (profileError) setError(profileError.message);
    setRequests(rows.map((item) => ({
      ...item,
      employee_name: profiles?.find((profile) => profile.id === item.user_id)?.display_name
        || (item.user_id === user.id ? "أنت" : "موظف"),
    })));
    setLoading(false);
  }, [membership, user]);

  useEffect(() => { void load(); }, [load]);

  const pendingCount = useMemo(() => requests.filter((item) => item.status === "pending").length, [requests]);

  async function submitRequest(event: React.FormEvent) {
    event.preventDefault();
    if (!membership || !user) return;
    if (!startDate || !endDate || endDate < startDate) {
      setError("تأكد من تاريخ بداية الإجازة ونهايتها.");
      return;
    }
    if (reason.trim().length < 3) {
      setError("اكتب سبب الإجازة بشكل مختصر.");
      return;
    }
    setBusy(true);
    setError("");
    setNotice("");
    const { error: insertError } = await supabase.from("leave_requests").insert({
      company_id: membership.companyId,
      user_id: user.id,
      start_date: startDate,
      end_date: endDate,
      leave_type: leaveType,
      reason: reason.trim(),
    });
    if (insertError) setError(insertError.message);
    else {
      await recordAudit(membership.companyId, "إرسال طلب إجازة", "leave_request");
      setStartDate("");
      setEndDate("");
      setReason("");
      setNotice("تم إرسال طلب الإجازة إلى الإدارة.");
      await load();
    }
    setBusy(false);
  }

  async function reviewRequest(item: LeaveRequest, status: "approved" | "rejected") {
    if (!membership || !user || !canReview || item.status !== "pending") return;
    setBusy(true);
    setError("");
    setNotice("");
    const { error: updateError } = await supabase.from("leave_requests")
      .update({ status, reviewed_by: user.id, reviewed_at: new Date().toISOString() })
      .eq("id", item.id)
      .eq("company_id", membership.companyId)
      .eq("status", "pending");
    if (updateError) setError(updateError.message);
    else {
      await recordAudit(membership.companyId, status === "approved" ? "الموافقة على إجازة" : "رفض طلب إجازة", "leave_request", item.id);
      setNotice(status === "approved" ? "تمت الموافقة على طلب الإجازة." : "تم رفض طلب الإجازة.");
      await load();
    }
    setBusy(false);
  }

  const visible = canReview ? requests : requests.filter((item) => item.user_id === user?.id);

  return <Page>
    <PageHeader
      title="طلبات الإجازة"
      subtitle={canReview ? "راجع طلبات الفريق ووافق عليها أو ارفضها." : "قدّم طلب إجازتك وتابع حالة الموافقة من الإدارة."}
    />
    {error && <p role="alert" className="rounded-xl bg-destructive/10 p-3 text-xs text-destructive">{error}</p>}
    {notice && <p role="status" className="rounded-xl bg-success-soft p-3 text-xs text-success">{notice}</p>}

    {!canReview && <Card>
      <SectionTitle title="إرسال طلب إجازة" hint="يصل الطلب إلى المدير والمشرف"/>
      <form onSubmit={(event) => void submitRequest(event)} className="grid gap-3 sm:grid-cols-2">
        <label className="grid gap-1 text-xs text-muted-foreground">نوع الإجازة
          <select value={leaveType} onChange={(event) => setLeaveType(event.target.value as LeaveRequest["leave_type"])} className="rounded-xl border bg-background px-3 py-3 text-sm text-foreground">
            {Object.entries(typeLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
        </label>
        <div className="hidden sm:block"/>
        <label className="grid gap-1 text-xs text-muted-foreground">من تاريخ
          <input required type="date" value={startDate} onChange={(event) => setStartDate(event.target.value)} className="rounded-xl border bg-background px-3 py-3 text-sm text-foreground"/>
        </label>
        <label className="grid gap-1 text-xs text-muted-foreground">إلى تاريخ
          <input required type="date" min={startDate || undefined} value={endDate} onChange={(event) => setEndDate(event.target.value)} className="rounded-xl border bg-background px-3 py-3 text-sm text-foreground"/>
        </label>
        <label className="grid gap-1 text-xs text-muted-foreground sm:col-span-2">سبب الإجازة
          <textarea required minLength={3} maxLength={1000} rows={3} value={reason} onChange={(event) => setReason(event.target.value)} placeholder="اكتب سبب طلب الإجازة..." className="resize-y rounded-xl border bg-background px-3 py-3 text-sm text-foreground"/>
        </label>
        <button disabled={busy} className="rounded-xl bg-primary px-4 py-3 text-sm font-bold text-primary-foreground disabled:opacity-50 sm:col-span-2">
          {busy ? "جارٍ الإرسال..." : "إرسال طلب الإجازة"}
        </button>
      </form>
    </Card>}

    <section>
      <SectionTitle title={canReview ? "طلبات إجازة الفريق" : "طلباتي السابقة"} hint={loading ? "جارٍ التحميل..." : canReview ? `${pendingCount} طلب بانتظار المراجعة` : `${visible.length} طلب`}/>
      {loading ? <Card><p className="text-sm text-muted-foreground">جارٍ تحميل الطلبات...</p></Card>
        : visible.length ? <div className="grid gap-3">{visible.map((item) => <Card key={item.id}>
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              {canReview && <p className="text-sm font-bold">{item.employee_name}</p>}
              <p className="text-sm font-semibold">{typeLabels[item.leave_type]}</p>
              <p className="mt-1 text-xs text-muted-foreground">{item.start_date} إلى {item.end_date}</p>
            </div>
            <Pill tone={statusTone[item.status]}>{statusLabels[item.status]}</Pill>
          </div>
          <p className="mt-3 whitespace-pre-wrap text-sm leading-6">{item.reason}</p>
          <p className="mt-2 text-[11px] text-muted-foreground">تاريخ الإرسال: {new Date(item.created_at).toLocaleDateString("ar-IQ")}</p>
          {canReview && item.status === "pending" && <div className="mt-4 flex flex-wrap gap-2">
            <button disabled={busy} onClick={() => void reviewRequest(item, "approved")} className="rounded-xl bg-primary px-4 py-2.5 text-xs font-bold text-primary-foreground disabled:opacity-50">موافقة</button>
            <button disabled={busy} onClick={() => void reviewRequest(item, "rejected")} className="rounded-xl border border-destructive/40 px-4 py-2.5 text-xs font-bold text-destructive disabled:opacity-50">رفض</button>
          </div>}
        </Card>)}</div>
        : <Card><p className="py-3 text-center text-sm text-muted-foreground">{canReview ? "ماكو طلبات إجازة حالياً." : "ما عندك طلبات إجازة بعد."}</p></Card>}
    </section>
  </Page>;
}

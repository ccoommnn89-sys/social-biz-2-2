import { createFileRoute } from "@tanstack/react-router";
import { getArabicErrorMessage } from "@/lib/error-messages";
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
  status: "pending" | "pending_manager" | "approved" | "rejected";
  supervisor_recommendation?: boolean | null;
  supervisor_note?: string | null;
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
  pending: "بانتظار مراجعة المشرف",
  pending_manager: "مرفوعة للمدير — القرار النهائي",
  approved: "موافق عليها من المدير",
  rejected: "مرفوضة من المدير",
};
const statusTone: Record<LeaveRequest["status"], "warning" | "success" | "danger"> = {
  pending: "warning",
  pending_manager: "warning",
  approved: "success",
  rejected: "danger",
};

export function LeavePage() {
  const { membership, user } = useAuth();
  const { role } = useRole();
  const isManager = role === "manager";
  const isSupervisor = role === "supervisor";
  const canReview = isManager || isSupervisor;
  const [requests, setRequests] = useState<LeaveRequest[]>([]);
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [leaveType, setLeaveType] = useState<LeaveRequest["leave_type"]>("annual");
  const [reason, setReason] = useState("");
  const [reviewNote, setReviewNote] = useState("");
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
      .select("id,user_id,start_date,end_date,leave_type,reason,status,created_at,reviewed_at,supervisor_recommendation,supervisor_note")
      .eq("company_id", membership.companyId)
      .order("created_at", { ascending: false })
      .limit(200);
    if (queryError) {
      setError(getArabicErrorMessage(queryError));
      setLoading(false);
      return;
    }
    const rows = (data ?? []) as LeaveRequest[];
    const ids = [...new Set(rows.map((item) => item.user_id))];
    const { data: profiles, error: profileError } = ids.length
      ? await supabase.from("profiles").select("id,display_name").in("id", ids)
      : { data: [], error: null };
    if (profileError) setError(getArabicErrorMessage(profileError));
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
    if (insertError) setError(getArabicErrorMessage(insertError));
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

  async function supervisorReview(item: LeaveRequest, recommendation: boolean) {
    if (!membership || !user || !isSupervisor || item.status !== "pending") return;
    setBusy(true); setError(""); setNotice("");
    const { error: reviewError } = await supabase.rpc("supervisor_review_leave_request", {
      p_request_id: item.id, p_recommendation: recommendation, p_note: reviewNote.trim(),
    });
    if (reviewError) setError(getArabicErrorMessage(reviewError));
    else {
      await recordAudit(membership.companyId, recommendation ? "رفع إجازة بتوصية المشرف" : "رفع إجازة دون توصية المشرف", "leave_request", item.id);
      setReviewNote(""); setNotice("تم رفع الطلب إلى المدير، والقرار النهائي بيده."); await load();
    }
    setBusy(false);
  }

  async function managerDecision(item: LeaveRequest, approved: boolean) {
    if (!membership || !user || !isManager || item.status !== "pending_manager") return;
    setBusy(true); setError(""); setNotice("");
    const { error: decisionError } = await supabase.rpc("manager_decide_leave_request", {
      p_request_id: item.id, p_approved: approved, p_note: reviewNote.trim(),
    });
    if (decisionError) setError(getArabicErrorMessage(decisionError));
    else {
      await recordAudit(membership.companyId, approved ? "قرار المدير بالموافقة على إجازة" : "قرار المدير برفض إجازة", "leave_request", item.id);
      setReviewNote(""); setNotice(approved ? "صدر قرار المدير بالموافقة النهائية على الإجازة." : "صدر قرار المدير برفض الإجازة."); await load();
    }
    setBusy(false);
  }

  const visible = isManager ? requests : isSupervisor ? requests.filter((item) => item.status === "pending") : requests.filter((item) => item.user_id === user?.id);

  return <Page>
    <PageHeader
      title="طلبات الإجازة"
      subtitle={isManager ? "اتخذ القرار النهائي للطلبات التي رفعها المشرف." : isSupervisor ? "راجع الاستحقاق وضغط العمل، ثم ارفع توصيتك للمدير. لا تملك الموافقة النهائية." : "قدّم طلب إجازتك وتابع مراحل المراجعة والقرار."}
    />
    {error && <p role="alert" className="rounded-xl bg-destructive/10 p-3 text-xs text-destructive">{error}</p>}
    {notice && <p role="status" className="rounded-xl bg-success-soft p-3 text-xs text-success">{notice}</p>}

    {!canReview && <Card>
      <SectionTitle title="إرسال طلب إجازة" hint="يصل أولاً إلى المشرف للمراجعة ثم إلى المدير للقرار النهائي"/>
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
      <SectionTitle title={isManager ? "طلبات بانتظار قرارك النهائي" : isSupervisor ? "طلبات بانتظار مراجعتك" : "طلباتي السابقة"} hint={loading ? "جارٍ التحميل..." : canReview ? `${visible.length} طلب ضمن مرحلتك` : `${visible.length} طلب`}/>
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
          {isSupervisor && item.status === "pending" && <div className="mt-4 space-y-2">
            <label className="grid gap-1 text-xs text-muted-foreground">ملاحظات المشرف عن الاستحقاق وضغط العمل
              <textarea rows={2} maxLength={1000} value={reviewNote} onChange={(event) => setReviewNote(event.target.value)} placeholder="اكتب هل يوجد ضغط عمل أو تغطية بديلة..." className="rounded-xl border bg-background px-3 py-2 text-sm text-foreground"/>
            </label>
            <div className="flex flex-wrap gap-2">
              <button disabled={busy} onClick={() => void supervisorReview(item, true)} className="rounded-xl bg-primary px-4 py-2.5 text-xs font-bold text-primary-foreground disabled:opacity-50">أوصي بالموافقة وارفع للمدير</button>
              <button disabled={busy} onClick={() => void supervisorReview(item, false)} className="rounded-xl border border-destructive/40 px-4 py-2.5 text-xs font-bold text-destructive disabled:opacity-50">لا أوصي وارفع للمدير</button>
            </div>
          </div>}
          {isManager && item.status === "pending_manager" && <div className="mt-4 space-y-2">
            <p className="text-xs text-muted-foreground">توصية المشرف: {item.supervisor_recommendation === true ? "يوصي بالموافقة" : item.supervisor_recommendation === false ? "لا يوصي بالموافقة" : "لم تسجل"}{item.supervisor_note ? ` — ${item.supervisor_note}` : ""}</p>
            <label className="grid gap-1 text-xs text-muted-foreground">ملاحظة قرار المدير (اختياري)
              <textarea rows={2} maxLength={1000} value={reviewNote} onChange={(event) => setReviewNote(event.target.value)} placeholder="ملاحظة للموظف..." className="rounded-xl border bg-background px-3 py-2 text-sm text-foreground"/>
            </label>
            <div className="flex flex-wrap gap-2">
              <button disabled={busy} onClick={() => void managerDecision(item, true)} className="rounded-xl bg-primary px-4 py-2.5 text-xs font-bold text-primary-foreground disabled:opacity-50">موافقة نهائية</button>
              <button disabled={busy} onClick={() => void managerDecision(item, false)} className="rounded-xl border border-destructive/40 px-4 py-2.5 text-xs font-bold text-destructive disabled:opacity-50">رفض نهائي</button>
            </div>
          </div>}
        </Card>)}</div>
        : <Card><p className="py-3 text-center text-sm text-muted-foreground">{canReview ? "ماكو طلبات إجازة حالياً." : "ما عندك طلبات إجازة بعد."}</p></Card>}
    </section>
  </Page>;
}

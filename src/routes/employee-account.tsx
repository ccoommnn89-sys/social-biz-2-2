import { createFileRoute, Link } from "@tanstack/react-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { Camera, WalletCards, HandCoins, ShieldAlert, Gift, CalendarCheck, Trash2, Clock3, RefreshCw, UserRound, ImagePlus } from "lucide-react";
import { Card, Page, PageHeader } from "@/components/app/ui";
import { useAuth } from "@/lib/auth";
import { useRole } from "@/lib/role";
import { supabase } from "@/lib/supabase";
import { getArabicErrorMessage } from "@/lib/error-messages";
import { pageHead } from "@/lib/seo";

export const Route = createFileRoute("/employee-account")({
  head: () => pageHead("حساب الموظف", "كشف الراتب والمكافآت والعقوبات وطلبات السلف والدوام."),
  component: EmployeeAccountPage,
});

type Account = { display_name: string; username: string; branch_name: string; monthly_salary: number; currency_code: string; avatar_path: string | null; avatar_url: string | null };
type FinancialRecord = { id: string; record_type: "salary" | "penalty" | "deduction" | "reward"; title: string; amount: number; currency_code: string; period_month: string | null; paid_at: string | null; notes: string | null; created_at: string; deleted_at: string | null };
type Loan = { id: string; amount: number; currency_code: string; reason: string; requested_installments: number; status: string; manager_note: string | null; created_at: string };
type Attendance = { id: string; work_date: string; check_in_at: string; check_out_at: string | null; worked_minutes: number | null; earned_amount: number | null; currency_code: string; late_minutes: number; late_deduction_amount: number };
const input = "min-w-0 rounded-xl border bg-background px-3 py-3 text-sm";
const money = (n: number, c: string) => `${Number(n || 0).toLocaleString("en-US")} ${c === "USD" ? "USD" : "د.ع"}`;
const statusLabel: Record<string, string> = { pending: "قيد المراجعة", approved: "موافق عليها", rejected: "مرفوضة", paid_back: "تم التسديد" };
const sections = [
  { id: "payroll", label: "كشف راتبي", hint: "راتبي وسجل الاستلام", icon: WalletCards },
  { id: "loans", label: "طلب سلفة", hint: "إرسال ومتابعة الطلبات", icon: HandCoins },
  { id: "penalties", label: "الخصومات والعقوبات", hint: "كل ما تم تسجيله عليك", icon: ShieldAlert },
  { id: "rewards", label: "المكافآت", hint: "سجل المكافآت", icon: Gift },
  { id: "attendance", label: "الدوام", hint: "الحضور والانصراف", icon: CalendarCheck },
  { id: "deleted", label: "المحذوفات", hint: "السجلات المؤرشفة", icon: Trash2 },
];

function EmployeeAccountPage() {
  const { membership, user } = useAuth();
  const { role } = useRole();
  const [account, setAccount] = useState<Account | null>(null);
  const [records, setRecords] = useState<FinancialRecord[]>([]);
  const [loans, setLoans] = useState<Loan[]>([]);
  const [attendance, setAttendance] = useState<Attendance[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [amount, setAmount] = useState("");
  const [currency, setCurrency] = useState("IQD");
  const [reason, setReason] = useState("");
  const [installments, setInstallments] = useState("1");
  const [photoBusy, setPhotoBusy] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);

  const load = useCallback(async () => {
    if (!membership || !user) { setLoading(false); return; }
    setLoading(true);
    setError("");
    const [{ data: profile, error: profileError }, { data: memberData, error: memberError }, { data: salary, error: salaryError }, { data: financial, error: financialError }, { data: loanRows, error: loanError }, { data: attendanceRows, error: attendanceError }] = await Promise.all([
      supabase.from("profiles").select("display_name,username,avatar_path").eq("id", user.id).maybeSingle(),
      supabase.from("company_members").select("branch_id,role").eq("company_id", membership.companyId).eq("user_id", user.id).maybeSingle(),
      supabase.from("employee_account_salary").select("monthly_salary,currency_code").eq("company_id", membership.companyId).eq("employee_user_id", user.id).maybeSingle(),
      supabase.from("employee_financial_records").select("id,record_type,title,amount,currency_code,period_month,paid_at,notes,created_at,deleted_at").eq("company_id", membership.companyId).eq("employee_user_id", user.id).order("created_at", { ascending: false }),
      supabase.from("employee_loan_requests").select("id,amount,currency_code,reason,requested_installments,status,manager_note,created_at").eq("company_id", membership.companyId).eq("employee_user_id", user.id).order("created_at", { ascending: false }),
      supabase.from("attendance_records").select("id,work_date,check_in_at,check_out_at,worked_minutes,earned_amount,currency_code,late_minutes,late_deduction_amount").eq("company_id", membership.companyId).eq("user_id", user.id).order("work_date", { ascending: false }).limit(100),
    ]);
    const loadError = profileError || memberError || salaryError || financialError || loanError || attendanceError;
    if (loadError) { setError(getArabicErrorMessage(loadError)); setLoading(false); return; }
    let branchName = "—";
    if (memberData?.branch_id) {
      const { data: branch, error: branchError } = await supabase.from("company_branches").select("name").eq("company_id", membership.companyId).eq("id", memberData.branch_id).maybeSingle();
      if (branchError) setError(getArabicErrorMessage(branchError));
      branchName = branch?.name || "—";
    }
    const avatarPath = profile?.avatar_path || null;
    let avatarUrl: string | null = null;
    if (avatarPath) {
      const { data: signed } = await supabase.storage.from("employee-photos").createSignedUrl(avatarPath, 3600);
      avatarUrl = signed?.signedUrl || null;
    }
    setAccount(profile && memberData ? {
      display_name: profile.display_name || "الموظف",
      username: profile.username || "",
      branch_name: branchName,
      monthly_salary: Number(salary?.monthly_salary || 0),
      currency_code: salary?.currency_code || "IQD",
      avatar_path: avatarPath,
      avatar_url: avatarUrl,
    } : null);
    setRecords((financial ?? []) as FinancialRecord[]);
    setLoans((loanRows ?? []) as Loan[]);
    setAttendance((attendanceRows ?? []) as Attendance[]);
    setLoading(false);
  }, [membership, user]);

  useEffect(() => { void load(); }, [load]);

  async function uploadPhoto(file?: File) {
    if (!membership || !user || !file) return;
    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type) || file.size > 5 * 1024 * 1024) {
      setError("اختر صورة JPG أو PNG أو WebP، وحجمها لا يتجاوز 5 ميغابايت.");
      return;
    }
    setPhotoBusy(true); setError(""); setNotice("");
    const extension = file.type === "image/png" ? "png" : file.type === "image/webp" ? "webp" : "jpg";
    const path = `${membership.companyId}/${user.id}/profile.${extension}`;
    const { error: uploadError } = await supabase.storage.from("employee-photos").upload(path, file, { upsert: true, contentType: file.type });
    if (uploadError) {
      setError(getArabicErrorMessage(uploadError));
      setPhotoBusy(false);
      return;
    }
    const { error: profileError } = await supabase.from("profiles").update({ avatar_path: path }).eq("id", user.id);
    if (profileError) setError(getArabicErrorMessage(profileError));
    else { setNotice("تم تحديث صورتك الشخصية."); await load(); }
    setPhotoBusy(false);
  }

  async function submitLoan(e: React.FormEvent) {
    e.preventDefault();
    if (!membership || !user) return;
    const branchResult = await supabase.from("company_members").select("branch_id").eq("company_id", membership.companyId).eq("user_id", user.id).single();
    if (branchResult.error) { setError(getArabicErrorMessage(branchResult.error)); return; }
    setBusy(true); setError(""); setNotice("");
    const { error: insertError } = await supabase.from("employee_loan_requests").insert({
      company_id: membership.companyId, branch_id: branchResult.data.branch_id, employee_user_id: user.id,
      amount: Number(amount), currency_code: currency, reason: reason.trim(), requested_installments: Number(installments), status: "pending",
    });
    if (insertError) setError(getArabicErrorMessage(insertError));
    else { setNotice("تم إرسال طلب السلفة إلى المدير الرئيسي."); setAmount(""); setReason(""); setInstallments("1"); await load(); }
    setBusy(false);
  }

  if (role !== "agent" && role !== "supervisor") return <Page><PageHeader title="حساب الموظف" subtitle="هذه الصفحة مخصصة لحسابات الموظفين والمشرفين." /><Card>لا تتوفر هذه الصفحة لهذا الحساب.</Card></Page>;

  const activeRecords = records.filter((r) => !r.deleted_at);
  const deletedRecords = records.filter((r) => Boolean(r.deleted_at));
  const salaryRecords = activeRecords.filter((r) => r.record_type === "salary");
  const penalties = activeRecords.filter((r) => r.record_type === "penalty" || r.record_type === "deduction");
  const rewards = activeRecords.filter((r) => r.record_type === "reward");
  const currentBaghdadMonth = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Baghdad", year: "numeric", month: "2-digit" }).format(new Date());
  const currentMonthAttendance = attendance.filter((r) => r.work_date.startsWith(currentBaghdadMonth));
  const currentMonthAttendanceEarned = currentMonthAttendance.reduce((sum, r) => sum + (r.earned_amount == null ? 0 : Number(r.earned_amount)), 0);
  const currentMonthLateDeduction = currentMonthAttendance.reduce((sum, r) => sum + Number(r.late_deduction_amount || 0), 0);

  return <Page>
    <PageHeader title="حساب الموظف" subtitle="حسابك الوظيفي والمالي وسجل دوامك." />
    {error && <p role="alert" className="rounded-xl bg-destructive/10 p-3 text-sm text-destructive">{error}</p>}
    {notice && <p role="status" className="rounded-xl bg-success-soft p-3 text-sm text-success">{notice}</p>}
    {loading ? <Card><p className="text-sm text-muted-foreground">جارٍ تحميل الحساب...</p></Card> : <>
      <Card>
        <div className="flex flex-wrap items-center gap-4">
          <button type="button" onClick={() => fileInput.current?.click()} disabled={photoBusy} aria-label="تغيير الصورة الشخصية" className="group relative size-24 shrink-0 overflow-hidden rounded-full border-2 border-primary/20 bg-primary/10">
            {account?.avatar_url ? <img src={account.avatar_url} alt="الصورة الشخصية للموظف" className="size-full object-cover" /> : <span className="grid size-full place-items-center text-3xl font-black text-primary">{(account?.display_name || "م").slice(0, 1)}</span>}
            <span className="absolute inset-x-0 bottom-0 flex items-center justify-center gap-1 bg-black/60 py-1.5 text-[10px] font-bold text-white"><Camera className="size-3" /> تعديل</span>
          </button>
          <input ref={fileInput} type="file" accept="image/jpeg,image/png,image/webp" className="hidden" onChange={(e) => void uploadPhoto(e.target.files?.[0])} />
          <div className="min-w-0 flex-1">
            <p className="text-lg font-extrabold">{account?.display_name || "حساب الموظف"}</p>
            <p className="mt-1 text-xs text-muted-foreground">@{account?.username || "—"} · {account?.branch_name || "—"}</p>
            <button type="button" onClick={() => fileInput.current?.click()} disabled={photoBusy} className="mt-2 inline-flex items-center gap-2 rounded-lg border px-3 py-2 text-xs font-semibold disabled:opacity-50">
              {photoBusy ? <RefreshCw className="size-3 animate-spin" /> : <ImagePlus className="size-3" />}
              {photoBusy ? "جارٍ رفع الصورة..." : "تغيير الصورة"}
            </button>
            <p className="mt-2 text-[10px] text-muted-foreground">صورة JPG أو PNG أو WebP بحجم أقصى 5MB.</p>
          </div>
        </div>
        <div className="mt-4 rounded-2xl bg-primary/5 p-4">
          <p className="text-xs text-muted-foreground">راتبك الشهري المسجل</p>
          <p className="mt-1 text-2xl font-black tabular-nums">{money(Number(account?.monthly_salary || 0), account?.currency_code || "IQD")}</p>
          <p className="mt-2 text-[11px] text-muted-foreground">تظهر هنا بياناتك الوظيفية والمالية المسموح بها فقط، دون تفاصيل ملفك الإداري الخاص.</p>
        </div>
      </Card>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        {sections.map((section) => {
          const Icon = section.icon;
          return <a key={section.id} href={`#${section.id}`} className="flex min-h-28 flex-col items-start justify-between rounded-2xl border bg-card p-4 shadow-sm transition hover:border-primary/40 hover:bg-primary/5">
            <span className="grid size-10 place-items-center rounded-xl bg-primary/10 text-primary"><Icon className="size-5" /></span>
            <span><b className="block text-sm">{section.label}</b><span className="mt-1 block text-[10px] text-muted-foreground">{section.hint}</span></span>
          </a>;
        })}
      </div>

      <Card>
        <section id="payroll" className="scroll-mt-24">
          <div className="flex items-center justify-between gap-2"><div><h2 className="font-bold">كشف راتبي</h2><p className="mt-1 text-xs text-muted-foreground">الراتب الشهري وسجلات الرواتب التي سجلتها الإدارة.</p></div><span className="rounded-full bg-secondary px-3 py-1 text-xs">{salaryRecords.length} سجل</span></div>
          <div className="mt-4 rounded-xl border border-primary/20 bg-primary/5 p-4">
            <div className="flex items-center justify-between gap-2"><p className="text-sm font-bold">مستحقات البصمة لهذا الشهر</p><b className="text-lg tabular-nums">{money(currentMonthAttendanceEarned, currentMonthAttendance[0]?.currency_code || account?.currency_code || "IQD")}</b></div>
            <p className="mt-1 text-[11px] text-muted-foreground">{currentMonthAttendance.filter((r) => r.check_out_at && r.earned_amount != null).length} يوم مكتمل بالبصمة · خصم التأخير: {money(currentMonthLateDeduction, currentMonthAttendance[0]?.currency_code || account?.currency_code || "IQD")}</p>
            <p className="mt-2 text-[10px] leading-5 text-muted-foreground">هذا المبلغ محسوب من سجلات الدخول والخروج المكتملة، وليس بديلاً عن سجل الراتب الشهري الذي تعتمده الإدارة.</p>
          </div>
          {salaryRecords.length === 0 ? <p className="mt-4 rounded-xl bg-muted/40 p-4 text-center text-xs text-muted-foreground">لا توجد رواتب مسجلة حتى الآن.</p> : <div className="mt-3 divide-y">{salaryRecords.map((r) => <div key={r.id} className="flex items-center justify-between gap-3 py-3"><div><p className="text-sm font-semibold">{r.title}</p><p className="mt-1 text-[11px] text-muted-foreground">{r.period_month ? new Date(r.period_month).toLocaleDateString("ar-IQ", { month: "long", year: "numeric" }) : r.paid_at || new Date(r.created_at).toLocaleDateString("ar-IQ")}</p>{r.notes && <p className="mt-1 text-xs text-muted-foreground">{r.notes}</p>}</div><p className="shrink-0 font-bold tabular-nums">{money(Number(r.amount), r.currency_code)}</p></div>)}</div>}<div className="mt-5 border-t pt-4"><div className="flex items-center justify-between gap-2"><h3 className="text-sm font-bold">الخصومات والعقوبات المسجلة عليك</h3><span className="rounded-full bg-secondary px-2.5 py-1 text-[11px]">{penalties.length} سجل</span></div><p className="mt-1 text-[11px] text-muted-foreground">للعلم والتوثيق فقط؛ لا يتم طرح هذه المبالغ تلقائياً من راتبك الشهري.</p>{penalties.length === 0 ? <p className="mt-3 rounded-xl bg-muted/40 p-3 text-center text-xs text-muted-foreground">لا توجد خصومات أو عقوبات مسجلة.</p> : <div className="mt-3 divide-y">{penalties.map((r) => <div key={r.id} className="flex items-start justify-between gap-3 py-3"><div className="min-w-0"><p className="text-sm font-semibold">{r.title}</p><p className="mt-1 text-[11px] text-muted-foreground">{r.record_type === "deduction" ? "خصم مسجل" : "عقوبة مسجلة"} · {new Date(r.created_at).toLocaleDateString("ar-IQ")}</p>{r.period_month && <p className="mt-1 text-[11px] text-muted-foreground">الشهر: {new Date(r.period_month).toLocaleDateString("ar-IQ", { month: "long", year: "numeric" })}</p>}{r.notes && <p className="mt-1 text-xs text-muted-foreground">{r.notes}</p>}</div><p className="shrink-0 font-bold tabular-nums text-destructive">{money(Number(r.amount), r.currency_code)}</p></div>)}</div>}</div>
        </section>
      </Card>

      <Card>
        <section id="loans" className="scroll-mt-24">
          <h2 className="font-bold">طلب سلفة</h2><p className="mt-1 text-xs text-muted-foreground">أرسل طلبك إلى المدير الرئيسي، وتابع الموافقة أو الرفض من هنا.</p>
          <form onSubmit={(e) => void submitLoan(e)} className="mt-4 grid gap-3 sm:grid-cols-2">
            <label className="grid gap-1.5 text-xs font-semibold">مبلغ السلفة<input required type="number" min="1" step="1" value={amount} onChange={(e) => setAmount(e.target.value)} className={input} placeholder="المبلغ المطلوب" /></label>
            <label className="grid gap-1.5 text-xs font-semibold">العملة<select value={currency} onChange={(e) => setCurrency(e.target.value)} className={input}><option value="IQD">دينار عراقي</option><option value="USD">دولار</option></select></label>
            <label className="grid gap-1.5 text-xs font-semibold">عدد أشهر التسديد<select value={installments} onChange={(e) => setInstallments(e.target.value)} className={input}>{Array.from({ length: 36 }, (_, i) => i + 1).map((n) => <option key={n} value={n}>{n} شهر</option>)}</select></label>
            <label className="grid gap-1.5 text-xs font-semibold sm:col-span-2">سبب طلب السلفة<textarea required minLength={5} maxLength={500} rows={3} value={reason} onChange={(e) => setReason(e.target.value)} className={input} placeholder="اكتب سبب طلب السلفة..." /></label>
            <button disabled={busy} className="rounded-xl bg-primary px-4 py-3 text-sm font-bold text-primary-foreground disabled:opacity-50 sm:col-span-2">{busy ? "جارٍ إرسال الطلب..." : "إرسال طلب السلفة"}</button>
          </form>
          {loans.length > 0 && <div className="mt-5 border-t pt-4"><h3 className="text-sm font-bold">طلبات السلف السابقة</h3><div className="mt-2 space-y-2">{loans.map((l) => <div key={l.id} className="rounded-xl border p-3"><div className="flex flex-wrap items-center justify-between gap-2"><b className="text-sm">{money(Number(l.amount), l.currency_code)}</b><span className="rounded-full bg-secondary px-2.5 py-1 text-[11px]">{statusLabel[l.status] || l.status}</span></div><p className="mt-1 text-xs text-muted-foreground">{l.reason}</p><p className="mt-1 text-[11px] text-muted-foreground">التسديد على {l.requested_installments} شهر · {new Date(l.created_at).toLocaleDateString("ar-IQ")}</p>{l.manager_note && <p className="mt-2 rounded-lg bg-muted/50 p-2 text-xs">ملاحظة الإدارة: {l.manager_note}</p>}</div>)}</div></div>}
        </section>
      </Card>

      <div className="grid gap-3 sm:grid-cols-2">
        <Card><section id="penalties" className="scroll-mt-24"><h2 className="font-bold">الخصومات والعقوبات</h2><div className="mt-3 space-y-3">{penalties.length === 0 ? <p className="text-xs text-muted-foreground">لا توجد عقوبات مسجلة.</p> : penalties.map((r) => <div key={r.id} className="rounded-xl bg-muted/40 p-3"><div className="flex justify-between gap-2"><p className="text-sm font-semibold">{r.title}</p><b className="shrink-0 text-sm">{money(Number(r.amount), r.currency_code)}</b></div>{r.notes && <p className="mt-2 text-xs text-muted-foreground">{r.notes}</p>}<p className="mt-2 text-[10px] text-muted-foreground">{new Date(r.created_at).toLocaleDateString("ar-IQ")}</p></div>)}</div></section></Card>
        <Card><section id="rewards" className="scroll-mt-24"><h2 className="font-bold">المكافآت</h2><div className="mt-3 space-y-3">{rewards.length === 0 ? <p className="text-xs text-muted-foreground">لا توجد مكافآت مسجلة.</p> : rewards.map((r) => <div key={r.id} className="rounded-xl bg-muted/40 p-3"><div className="flex justify-between gap-2"><p className="text-sm font-semibold">{r.title}</p><b className="shrink-0 text-sm">{money(Number(r.amount), r.currency_code)}</b></div>{r.notes && <p className="mt-2 text-xs text-muted-foreground">{r.notes}</p>}<p className="mt-2 text-[10px] text-muted-foreground">{new Date(r.created_at).toLocaleDateString("ar-IQ")}</p></div>)}</div></section></Card>
      </div>

      <Card>
        <section id="attendance" className="scroll-mt-24">
          <div className="flex flex-wrap items-center justify-between gap-2"><div><h2 className="font-bold">الدوام والحضور</h2><p className="mt-1 text-xs text-muted-foreground">آخر سجلات دخولك وانصرافك.</p></div><Link to="/attendance" className="rounded-xl bg-primary px-3 py-2 text-xs font-bold text-primary-foreground">تسجيل الدوام</Link></div>
          {attendance.length === 0 ? <p className="mt-4 text-center text-xs text-muted-foreground">لا توجد سجلات دوام بعد.</p> : <div className="mt-3 divide-y">{attendance.map((r) => <div key={r.id} className="flex flex-wrap items-center justify-between gap-3 py-3"><div><p className="text-sm font-semibold">{new Date(r.work_date + "T12:00:00").toLocaleDateString("ar-IQ", { weekday: "long", day: "numeric", month: "long", year: "numeric" })}</p><p className="mt-1 text-[11px] text-muted-foreground">دخول: {new Date(r.check_in_at).toLocaleTimeString("ar-IQ", { timeZone: "Asia/Baghdad", hour: "2-digit", minute: "2-digit" })} · خروج: {r.check_out_at ? new Date(r.check_out_at).toLocaleTimeString("ar-IQ", { timeZone: "Asia/Baghdad", hour: "2-digit", minute: "2-digit" }) : "لم يسجل بعد"}</p>{r.late_minutes > 0 && <p className="mt-1 text-[11px] text-warning">تأخير: {r.late_minutes} دقيقة</p>}</div><div className="text-end"><b className="text-sm">{r.worked_minutes == null ? "جارٍ الدوام" : `${Math.floor(r.worked_minutes / 60)} س ${r.worked_minutes % 60} د`}</b>{r.earned_amount != null && <p className="mt-1 text-[11px] text-muted-foreground">{money(Number(r.earned_amount), r.currency_code)}</p>}{r.late_deduction_amount > 0 && <p className="mt-1 text-[11px] text-destructive">خصم: {money(Number(r.late_deduction_amount), r.currency_code)}</p>}</div></div>)}</div>}
        </section>
      </Card>

      <Card>
        <section id="deleted" className="scroll-mt-24">
          <div className="flex items-center gap-2"><Trash2 className="size-5 text-muted-foreground" /><h2 className="font-bold">المحذوفات</h2></div>
          <p className="mt-1 text-xs text-muted-foreground">السجلات المالية التي أرشفتها الإدارة. لا تُحذف نهائياً من هنا.</p>
          {deletedRecords.length === 0 ? <p className="mt-4 rounded-xl bg-muted/40 p-4 text-center text-xs text-muted-foreground">سلة المحذوفات فارغة.</p> : <div className="mt-3 space-y-2">{deletedRecords.map((r) => <div key={r.id} className="rounded-xl border border-dashed p-3 opacity-80"><div className="flex flex-wrap items-center justify-between gap-2"><div><p className="text-sm font-semibold">{r.title}</p><p className="mt-1 text-[11px] text-muted-foreground">{r.record_type === "salary" ? "راتب" : r.record_type === "penalty" ? "عقوبة" : r.record_type === "deduction" ? "خصم" : "مكافأة"} · أرشف بتاريخ {new Date(r.deleted_at!).toLocaleDateString("ar-IQ")}</p></div><b className="text-sm">{money(Number(r.amount), r.currency_code)}</b></div></div>)}</div>}
        </section>
      </Card>
      <div className="flex justify-center"><button type="button" onClick={() => void load()} className="inline-flex items-center gap-2 rounded-xl border px-4 py-2 text-xs font-semibold"><RefreshCw className="size-3" /> تحديث الحساب</button></div>
    </>}
  </Page>;
}

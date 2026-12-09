import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { Card, Page, PageHeader } from "@/components/app/ui";
import { useAuth } from "@/lib/auth";
import { useRole } from "@/lib/role";
import { getArabicErrorMessage } from "@/lib/error-messages";
import { pageHead } from "@/lib/seo";
import { supabase } from "@/lib/supabase";
import { BadgeDollarSign, CalendarDays, FileSpreadsheet, Search, ShieldCheck, UserRound, WalletCards } from "lucide-react";

type PayrollEmployee = {
  user_id: string; role: "agent" | "supervisor"; employee_type: "electronic" | "onsite";
  created_at: string; branch_id: string; branch_name: string;
  display_name: string; username: string; contact_email: string | null;
  phone: string | null; job_title: string | null; start_date: string | null;
  monthly_salary: number | null; currency_code: string; photo_path: string | null;
};
type PayrollRecord = {
  id: string; record_type: "salary" | "penalty" | "deduction" | "reward";
  title: string; amount: number; currency_code: string; period_month: string | null;
  paid_at: string | null; notes: string | null; created_at: string;
  settled_in_payroll_id: string | null; settled_at: string | null; deleted_at: string | null;
};
const inputClass = "min-w-0 rounded-xl border bg-background px-3 py-3 text-sm";
const currentMonth = new Date().toISOString().slice(0, 7);
const money = (amount: number | null | undefined, currency: string) =>
  amount == null ? "غير محدد" : `${Number(amount).toLocaleString("en-US")} ${currency}`;
const csvCell = (value: unknown) => { const raw = String(value ?? ""); const safe = /^[=+@-]/.test(raw) ? "'" + raw : raw; return `"${safe.replace(/"/g, '""')}"`; };
function downloadCsv(filename: string, rows: unknown[][]) {
  const csv = "\uFEFF" + rows.map((row) => row.map(csvCell).join(",")).join("\r\n");
  const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8;" }));
  const anchor = document.createElement("a");
  anchor.href = url; anchor.download = filename;
  document.body.appendChild(anchor); anchor.click(); anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export const Route = createFileRoute("/payroll")({
  head: () => pageHead("إدارة الرواتب", "صرف رواتب الموظفين وسجل الرواتب والعقوبات والخصومات."),
  component: PayrollPage,
});

function PayrollPage() {
  const { membership } = useAuth();
  const { role } = useRole();
  const [employees, setEmployees] = useState<PayrollEmployee[]>([]);
  const [selected, setSelected] = useState<PayrollEmployee | null>(null);
  const [records, setRecords] = useState<PayrollRecord[]>([]);
  const [paidEmployeeIds, setPaidEmployeeIds] = useState<string[]>([]);
  const [month, setMonth] = useState(currentMonth);
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(false);
  const [ledgerLoading, setLedgerLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [kind, setKind] = useState<"penalty" | "deduction">("deduction");
  const [title, setTitle] = useState("");
  const [amount, setAmount] = useState("");
  const [notes, setNotes] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  async function loadEmployees() {
    if (!membership || role !== "manager") return;
    setLoading(true); setError("");
    const [{ data: memberRows, error: memberError }, { data: branchRows, error: branchError }] = await Promise.all([
      supabase.from("company_members").select("user_id,role,employee_type,created_at,branch_id")
        .eq("company_id", membership.companyId).in("role", ["agent", "supervisor"]).order("created_at"),
      supabase.from("company_branches").select("id,name").eq("company_id", membership.companyId).eq("is_active", true),
    ]);
    if (memberError || branchError) {
      setError(getArabicErrorMessage(memberError || branchError, "تعذر تحميل قائمة الموظفين."));
      setLoading(false); return;
    }
    const accessibleBranchIds = new Set((branchRows ?? []).map((branch) => branch.id));
    const rows = (memberRows ?? []).filter((row) => accessibleBranchIds.has(row.branch_id));
    if (!rows.length) { setEmployees([]); setLoading(false); return; }
    const ids = rows.map((row) => row.user_id);
    const [{ data: profiles, error: profileError }, { data: hrRows, error: hrError }] = await Promise.all([
      supabase.from("profiles").select("id,display_name,username,contact_email").in("id", ids),
      supabase.from("employee_hr_profiles").select("user_id,phone,job_title,start_date,monthly_salary,currency_code,photo_path")
        .eq("company_id", membership.companyId).in("user_id", ids),
    ]);
    if (profileError || hrError) {
      setError(getArabicErrorMessage(profileError || hrError, "تعذر تحميل الملفات الوظيفية."));
      setLoading(false); return;
    }
    const profileMap = new Map((profiles ?? []).map((row) => [row.id, row]));
    const hrMap = new Map((hrRows ?? []).map((row) => [row.user_id, row]));
    const branchMap = new Map((branchRows ?? []).map((row) => [row.id, row.name]));
    const mapped = rows.map((row) => {
      const p = profileMap.get(row.user_id);
      const h = hrMap.get(row.user_id);
      return {
        ...row, display_name: p?.display_name || "بدون اسم", username: p?.username || "غير مسجل",
        contact_email: p?.contact_email || null, phone: h?.phone || null, job_title: h?.job_title || null,
        start_date: h?.start_date || null, monthly_salary: h?.monthly_salary == null ? null : Number(h.monthly_salary),
        currency_code: h?.currency_code || "IQD", photo_path: h?.photo_path || null,
        branch_name: branchMap.get(row.branch_id) || "فرع غير محدد",
      } as PayrollEmployee;
    });
    setEmployees(mapped);
    setSelected((current) => current ? mapped.find((item) => item.user_id === current.user_id) || null : null);
    setLoading(false);
  }

  async function loadLedger(employee: PayrollEmployee) {
    if (!membership) return;
    setSelected(employee); setRecords([]); setLedgerLoading(true); setError("");
    const { data, error: loadError } = await supabase.from("employee_financial_records")
      .select("id,record_type,title,amount,currency_code,period_month,paid_at,notes,created_at,settled_in_payroll_id,settled_at,deleted_at")
      .eq("company_id", membership.companyId).eq("employee_user_id", employee.user_id)
      .order("created_at", { ascending: false });
    if (loadError) setError(getArabicErrorMessage(loadError, "تعذر تحميل سجل الرواتب."));
    setRecords((data ?? []) as PayrollRecord[]);
    setLedgerLoading(false);
  }

  useEffect(() => { void loadEmployees(); }, [membership?.companyId, role]);

  useEffect(() => {
    if (!membership || role !== "manager") return;
    const [year, monthNumber] = month.split("-").map(Number);
    const nextMonth = monthNumber === 12 ? `${year + 1}-01-01` : `${year}-${String(monthNumber + 1).padStart(2, "0")}-01`;
    void supabase.from("employee_financial_records").select("employee_user_id")
      .eq("company_id", membership.companyId).eq("record_type", "salary")
      .gte("period_month", `${month}-01`).lt("period_month", nextMonth).is("deleted_at", null)
      .then(({ data, error: countError }) => {
        if (countError) { setError(getArabicErrorMessage(countError)); return; }
        setPaidEmployeeIds([...new Set((data ?? []).map((row) => row.employee_user_id))]);
      });
  }, [membership?.companyId, role, month]);

  const filteredEmployees = useMemo(() => employees.filter((employee) =>
    `${employee.display_name} ${employee.username} ${employee.phone || ""}`.toLowerCase().includes(search.toLowerCase())
  ), [employees, search]);
  const pendingDeductions = records.filter((record) =>
    (record.record_type === "penalty" || record.record_type === "deduction") &&
    !record.settled_in_payroll_id && !record.deleted_at
  );
  const monthPayrolls = records.filter((record) =>
    record.record_type === "salary" && record.period_month?.slice(0, 7) === month && !record.deleted_at
  );

  async function addDeduction(event: React.FormEvent) {
    event.preventDefault();
    if (!membership || !selected || role !== "manager") return;
    const value = Number(amount);
    if (!title.trim() || !Number.isFinite(value) || value <= 0) {
      setError("أدخل وصفاً ومبلغاً صحيحاً للعقوبة أو الخصم."); return;
    }
    setBusy(true); setError(""); setNotice("");
    const { error: insertError } = await supabase.from("employee_financial_records").insert({
      company_id: membership.companyId, branch_id: selected.branch_id, employee_user_id: selected.user_id,
      record_type: kind, title: title.trim(), amount: value, currency_code: selected.currency_code,
      period_month: `${month}-01`, notes: notes.trim() || null,
    });
    if (insertError) setError(getArabicErrorMessage(insertError, "تعذر حفظ العقوبة أو الخصم."));
    else {
      setNotice(kind === "penalty" ? "تم تسجيل العقوبة، ولم تؤثر على مبلغ الراتب." : "تم تسجيل الخصم بشكل منفصل دون تغيير الراتب.");
      setTitle(""); setAmount(""); setNotes("");
      await loadLedger(selected);
    }
    setBusy(false);
  }

  async function paySalary() {
    if (!membership || !selected || role !== "manager") return;
    if (!selected.monthly_salary || selected.monthly_salary <= 0) {
      setError("حدد الراتب الشهري للموظف من ملفه الوظيفي أولاً."); return;
    }
    if (monthPayrolls.length) {
      setError("هذا الراتب مسجل كمصروف لهذا الشهر مسبقاً."); return;
    }
    const accepted = window.confirm(
      `تأكيد صرف راتب ${selected.display_name} عن شهر ${month} بمبلغ ${money(selected.monthly_salary, selected.currency_code)}؟

سيتم تسجيل الراتب وإقفال العقوبات والخصومات الحالية في السجل التاريخي دون خصمها من الراتب.`
    );
    if (!accepted) return;
    setBusy(true); setError(""); setNotice("");
    const { data, error: payError } = await supabase.rpc("record_employee_payroll_payment", {
      p_company_id: membership.companyId, p_employee_user_id: selected.user_id,
      p_period_month: `${month}-01`, p_notes: null,
    });
    if (payError) setError(getArabicErrorMessage(payError, "تعذر تسجيل صرف الراتب."));
    else {
      const result = Array.isArray(data) ? data[0] : data;
      setNotice(`تم تسجيل صرف الراتب بمبلغ ${money(result?.amount ?? selected.monthly_salary, result?.currency_code ?? selected.currency_code)}. تم نقل العقوبات والخصومات إلى السجل التاريخي.`);
      await loadLedger(selected);
    }
    setBusy(false);
  }

  async function exportMonth() {
    if (!membership) return;
    setError("");
    const visibleIds = employees.map((employee) => employee.user_id);
    if (!visibleIds.length) { setError("لا توجد أسماء موظفين للتصدير."); return; }
    const [year, monthNumber] = month.split("-").map(Number);
    const nextMonth = monthNumber === 12 ? `${year + 1}-01-01` : `${year}-${String(monthNumber + 1).padStart(2, "0")}-01`;
    const { data, error: exportError } = await supabase.from("employee_financial_records")
      .select("employee_user_id,title,amount,currency_code,period_month,paid_at,created_at,notes")
      .eq("company_id", membership.companyId).eq("record_type", "salary")
      .gte("period_month", `${month}-01`).lt("period_month", nextMonth).is("deleted_at", null)
      .in("employee_user_id", visibleIds).order("created_at", { ascending: true });
    if (exportError) { setError(getArabicErrorMessage(exportError, "تعذر تجهيز كشف الرواتب.")); return; }
    const names = new Map(employees.map((employee) => [employee.user_id, employee]));
    const rows: unknown[][] = [
      ["اسم الموظف", "اسم المستخدم", "الفرع", "الشهر", "تاريخ الصرف", "الراتب المصروف", "العملة", "ملاحظات"],
      ...(data ?? []).map((record) => {
        const employee = names.get(record.employee_user_id);
        return [employee?.display_name || "", employee?.username || "", employee?.branch_name || "",
          record.period_month || "", record.paid_at || "", record.amount, record.currency_code, record.notes || ""];
      }),
    ];
    downloadCsv(`مدارك-كشف-الرواتب-${month}.csv`, rows);
    setNotice("تم تجهيز كشف الرواتب بصيغة CSV المتوافقة مع Excel.");
  }

  if (role !== "manager") return <Page><PageHeader title="إدارة الرواتب" subtitle="هذه الصفحة متاحة لمدير الشركة فقط."/><Card>لا تملك صلاحية عرض الرواتب أو صرفها.</Card></Page>;
  if (!membership) return <Page><PageHeader title="إدارة الرواتب" subtitle="لا توجد مساحة عمل محددة."/><Card>اختر مساحة العمل أولاً.</Card></Page>;

  return <Page>
    <PageHeader title="إدارة الرواتب" subtitle="ملفات الرواتب، العقوبات، الخصومات، وصرف الرواتب وسجلها."/>
    {error && <p role="alert" className="rounded-xl bg-destructive/10 p-3 text-sm text-destructive">{error}</p>}
    {notice && <p role="status" className="rounded-xl bg-success-soft p-3 text-sm text-success">{notice}</p>}
    <div className="grid gap-3 sm:grid-cols-3">
      <Card><div className="flex items-center gap-2 text-muted-foreground"><UserRound className="size-4"/><span className="text-xs">عدد الموظفين</span></div><p className="mt-2 text-2xl font-extrabold">{employees.length}</p></Card>
      <Card><div className="flex items-center gap-2 text-muted-foreground"><WalletCards className="size-4"/><span className="text-xs">رواتب مسجلة لهذا الشهر</span></div><p className="mt-2 text-2xl font-extrabold">{paidEmployeeIds.length}</p></Card>
      <Card><div className="flex items-center gap-2 text-muted-foreground"><ShieldCheck className="size-4"/><span className="text-xs">الصلاحية</span></div><p className="mt-2 text-sm font-bold">مدير الشركة فقط</p></Card>
    </div>
    <Card className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div><h2 className="font-bold">قائمة الموظفين</h2><p className="mt-1 text-xs text-muted-foreground">اختر الموظف لعرض ملفه وراتبه والعقوبات والخصومات وسجل الصرف.</p></div>
        <button type="button" onClick={() => void exportMonth()} className="inline-flex items-center gap-2 rounded-xl border px-3 py-2 text-xs font-bold"><FileSpreadsheet className="size-4"/>تصدير كشف الشهر إلى Excel</button>
      </div>
      <div className="grid gap-2 sm:grid-cols-2">
        <label className="relative"><Search className="absolute right-3 top-3 size-4 text-muted-foreground"/><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="ابحث عن موظف..." className={inputClass + " w-full pr-9"}/></label>
        <label className="flex items-center gap-2 rounded-xl border px-3"><CalendarDays className="size-4 text-muted-foreground"/><span className="text-xs text-muted-foreground">شهر الراتب</span><input type="month" value={month} onChange={(event) => setMonth(event.target.value)} className="min-w-0 flex-1 bg-transparent py-2 text-sm"/></label>
      </div>
      {loading ? <p className="py-6 text-center text-sm text-muted-foreground">جارٍ تحميل الموظفين...</p> :
        filteredEmployees.length === 0 ? <p className="py-6 text-center text-sm text-muted-foreground">لا توجد نتائج.</p> :
        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">{filteredEmployees.map((employee) =>
          <button key={employee.user_id} type="button" onClick={() => void loadLedger(employee)}
            className={`rounded-2xl border p-3 text-right transition-colors ${selected?.user_id === employee.user_id ? "border-primary bg-primary/5" : "bg-card hover:bg-muted/50"}`}>
            <div className="flex items-center justify-between gap-2"><span className="font-bold">{employee.display_name}</span><span className="text-[10px] text-muted-foreground">{employee.branch_name}</span></div>
            <p className="mt-1 text-xs text-muted-foreground">{employee.job_title || "بدون مسمى وظيفي"} · {employee.username}</p>
            <div className="mt-2 flex items-center justify-between gap-2"><p className="text-sm font-extrabold text-primary">{money(employee.monthly_salary, employee.currency_code)}</p><span className={`rounded-full px-2 py-1 text-[10px] font-bold ${paidEmployeeIds.includes(employee.user_id) ? "bg-emerald-500/10 text-emerald-700" : "bg-amber-500/10 text-amber-700"}`}>{paidEmployeeIds.includes(employee.user_id) ? "مصروف" : "مستحق"}</span></div>
          </button>
        )}</div>}
    </Card>

    {selected && <Card className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div><h2 className="text-lg font-extrabold">{selected.display_name}</h2><p className="mt-1 text-xs text-muted-foreground">الملف الوظيفي · {selected.job_title || "بدون مسمى"} · {selected.branch_name}</p></div>
        <button type="button" onClick={() => setSelected(null)} className="rounded-lg border px-3 py-2 text-xs">إغلاق الملف</button>
      </div>
      <div className="grid gap-2 rounded-xl bg-muted/40 p-3 text-xs sm:grid-cols-2 lg:grid-cols-4">
        <p>اسم المستخدم: <b dir="ltr">{selected.username}</b></p>
        <p>الهاتف: <b dir="ltr">{selected.phone || "غير مسجل"}</b></p>
        <p>تاريخ المباشرة: <b>{selected.start_date || "غير مسجل"}</b></p>
        <p>البريد: <b>{selected.contact_email || "غير مسجل"}</b></p>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-primary/20 bg-primary/[0.035] p-4">
        <div><p className="text-xs text-muted-foreground">الراتب الشهري الثابت · {month}</p><p className="mt-1 text-2xl font-black">{money(selected.monthly_salary, selected.currency_code)}</p><p className="mt-1 text-[11px] text-muted-foreground">العقوبات والخصومات لا تغيّر هذا المبلغ.</p></div>
        <button type="button" disabled={busy || ledgerLoading || monthPayrolls.length > 0 || !selected.monthly_salary}
          onClick={() => void paySalary()} className="inline-flex items-center gap-2 rounded-xl bg-primary px-4 py-3 text-sm font-bold text-primary-foreground disabled:opacity-45">
          <BadgeDollarSign className="size-5"/>{monthPayrolls.length ? "تم صرف راتب هذا الشهر" : "تصفير الراتب وتسجيل الصرف"}
        </button>
      </div>
      {ledgerLoading ? <p className="py-4 text-center text-sm text-muted-foreground">جارٍ تحميل سجل الموظف...</p> : <>
        <section className="space-y-3">
          <div><h3 className="font-bold">العقوبات والخصومات الحالية</h3><p className="mt-1 text-xs text-muted-foreground">تظهر منفصلة ولا تُخصم من الراتب. تختفي من القائمة الحالية بعد تسجيل صرف الراتب وتبقى محفوظة في التاريخ.</p></div>
          {pendingDeductions.length ? <div className="space-y-2">{pendingDeductions.map((record) =>
            <div key={record.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border p-3">
              <div><p className="text-sm font-semibold">{record.title}</p><p className="mt-1 text-[11px] text-muted-foreground">{record.record_type === "penalty" ? "عقوبة" : "خصم"} · {record.created_at.slice(0,10)}</p></div>
              <b className="text-sm">{money(record.amount, record.currency_code)}</b>
            </div>
          )}</div> : <p className="rounded-xl bg-muted/40 p-4 text-center text-xs text-muted-foreground">لا توجد عقوبات أو خصومات معلقة.</p>}
          <form onSubmit={(event) => void addDeduction(event)} className="grid gap-2 rounded-xl border p-3 sm:grid-cols-2">
            <label className="grid gap-1 text-xs font-semibold">نوع السجل<select value={kind} onChange={(event) => setKind(event.target.value as "penalty" | "deduction")} className={inputClass}><option value="deduction">خصم</option><option value="penalty">عقوبة</option></select></label>
            <label className="grid gap-1 text-xs font-semibold">المبلغ<input required min="0.01" step="0.01" type="number" value={amount} onChange={(event) => setAmount(event.target.value)} className={inputClass} placeholder="المبلغ"/></label>
            <label className="grid gap-1 text-xs font-semibold sm:col-span-2">السبب أو الوصف<input required maxLength={160} value={title} onChange={(event) => setTitle(event.target.value)} className={inputClass} placeholder="سبب العقوبة أو الخصم"/></label>
            <label className="grid gap-1 text-xs font-semibold sm:col-span-2">ملاحظات (اختياري)<input maxLength={500} value={notes} onChange={(event) => setNotes(event.target.value)} className={inputClass} placeholder="تفاصيل إضافية"/></label>
            <button disabled={busy} className="rounded-xl border border-primary/30 px-4 py-3 text-sm font-bold text-primary disabled:opacity-50 sm:col-span-2">{busy ? "جارٍ الحفظ..." : "حفظ العقوبة أو الخصم بشكل منفصل"}</button>
          </form>
        </section>
        <section className="space-y-2">
          <div className="flex items-center gap-2"><FileSpreadsheet className="size-4 text-primary"/><h3 className="font-bold">سجل الرواتب والعقوبات</h3></div>
          {records.length ? <div className="space-y-2">{records.map((record) =>
            <div key={record.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border p-3">
              <div><p className="text-sm font-semibold">{record.title}</p><p className="mt-1 text-[11px] text-muted-foreground">{record.record_type === "salary" ? "راتب مصروف" : record.record_type === "penalty" ? "عقوبة" : record.record_type === "deduction" ? "خصم" : "مكافأة"} · {record.paid_at || record.created_at.slice(0,10)}{record.settled_in_payroll_id ? " · تمت تسويته مع راتب" : record.deleted_at ? " · مؤرشف" : ""}</p></div>
              <b className="text-sm">{money(record.amount, record.currency_code)}</b>
            </div>
          )}</div> : <p className="rounded-xl bg-muted/40 p-4 text-center text-xs text-muted-foreground">لا توجد سجلات مالية لهذا الموظف.</p>}
        </section>
      </>}
    </Card>}
  </Page>;
}

import { createFileRoute } from "@tanstack/react-router";
import { getArabicErrorMessage } from "@/lib/error-messages";
import { useEffect, useMemo, useState } from "react";
import { Card, Page, PageHeader } from "@/components/app/ui";
import { useAuth } from "@/lib/auth";
import { getRoleLabel, useRole } from "@/lib/role";
import { pageHead } from "@/lib/seo";
import { supabase } from "@/lib/supabase";

type Member = {
  user_id: string; role: "manager" | "supervisor" | "agent"; employee_type: "electronic" | "onsite"; created_at: string; branch_id: string; branch_name?: string;
  display_name: string; username: string; contact_email: string | null;
  phone?: string | null; job_title?: string | null; start_date?: string | null; monthly_salary?: number | null;
  currency_code?: string; cv_summary?: string | null; experience?: string | null; education?: string | null;
  skills?: string | null; manager_notes?: string | null; photo_path?: string | null; photo_url?: string | null;
};
type Branch = { id: string; name: string; is_default: boolean; is_active: boolean; monthly_fee_iqd: number };
type FinanceRecord={id:string;record_type:"salary"|"penalty"|"reward";title:string;amount:number;currency_code:string;period_month:string|null;paid_at:string|null;notes:string|null;created_at:string;deleted_at:string|null;deleted_by:string|null};
type LoanRequest={id:string;employee_user_id:string;amount:number;currency_code:string;reason:string;requested_installments:number;status:string;manager_note:string|null;created_at:string};
type PayrollAttendance={id:string;work_date:string;check_out_at:string|null;earned_amount:number|null;currency_code:string;late_minutes:number;late_deduction_amount:number};
const inputClass = "min-w-0 rounded-xl border bg-background px-3 py-3 text-sm";
const today = new Date().toISOString().slice(0, 10);
const csvCell = (value: unknown) => `"${String(value ?? "").replace(/"/g, '""')}"`;
function downloadCsv(filename: string, rows: unknown[][]) {
  const csv = "\uFEFF" + rows.map((row) => row.map(csvCell).join(",")).join("\r\n");
  const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8;" }));
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export const Route = createFileRoute("/employees")({
  head: () => pageHead("ملف الموظفين", "إدارة ملفات الموظفين والمشرفين والرواتب."),
  component: AddEmployeePage,
});

export function AddEmployeePage() {
  const { membership } = useAuth();
  const { role } = useRole();
  const [name, setName] = useState("");
  const [username, setUsername] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [accountType, setAccountType] = useState<"electronic" | "onsite" | "supervisor">("onsite");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const [members, setMembers] = useState<Member[]>([]);
  const [branches, setBranches] = useState<Branch[]>([]);
  const [branchFilter, setBranchFilter] = useState("all");
  const [newEmployeeBranchId, setNewEmployeeBranchId] = useState("");
  const [counts, setCounts] = useState({ employees: 0, supervisors: 0 });
  const [loadingDirectory, setLoadingDirectory] = useState(false);
  const [vaultUnlocked] = useState(true);
  const [search, setSearch] = useState("");
  const [editing, setEditing] = useState<Member | null>(null);
  const [hr, setHr] = useState({ phone: "", job_title: "", start_date: today, monthly_salary: "", currency_code: "IQD", cv_summary: "", experience: "", education: "", skills: "", manager_notes: "" });
  const [savingHr, setSavingHr] = useState(false);
  const [photoFile, setPhotoFile] = useState<File | null>(null);
  const [resetTarget, setResetTarget] = useState<Member | null>(null);
  const [resetPassword, setResetPassword] = useState("");
  const [resetBusy, setResetBusy] = useState(false);
  const [financeMember,setFinanceMember]=useState<Member|null>(null);
  const [financeRecords,setFinanceRecords]=useState<FinanceRecord[]>([]);
  const [financeAttendance,setFinanceAttendance]=useState<PayrollAttendance[]>([]);
  const [financeLoans,setFinanceLoans]=useState<LoanRequest[]>([]);
  const [financeType,setFinanceType]=useState<"salary"|"penalty"|"reward">("salary");
  const [financeTitle,setFinanceTitle]=useState("");
  const [financeAmount,setFinanceAmount]=useState("");
  const [financeCurrency,setFinanceCurrency]=useState("IQD");
  const [financePeriod,setFinancePeriod]=useState(today.slice(0,7)+"-01");
  const [financeNotes,setFinanceNotes]=useState("");
  const [financeBusy,setFinanceBusy]=useState(false);

  useEffect(() => {
    if (!editing) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { document.body.style.overflow = previousOverflow; };
  }, [editing]);

  async function loadCounts() {
    if (!membership) return;
    const { data, error: e } = await supabase.from("company_members").select("role").eq("company_id", membership.companyId);
    if (e) { setError(getArabicErrorMessage(e)); return; }
    const rows = data ?? [];
    setCounts({ employees: rows.filter((x) => x.role === "agent").length, supervisors: rows.filter((x) => x.role === "supervisor").length });
  }

  async function loadDirectory() {
    if (!membership || role !== "manager") return;
    setLoadingDirectory(true);
    const [{ data: branchRows, error: branchError }, { data: memberRows, error: memberError }] = await Promise.all([
      supabase.from("company_branches").select("id,name,is_default,is_active,monthly_fee_iqd").eq("company_id", membership.companyId).eq("is_active", true).order("is_default", { ascending: false }).order("name"),
      supabase.from("company_members").select("user_id,role,employee_type,created_at,branch_id").eq("company_id", membership.companyId)
        .in("role", ["agent", "supervisor"]).order("created_at", { ascending: true }),
    ]);
    if (branchError) { setError(getArabicErrorMessage(branchError)); setLoadingDirectory(false); return; }
    const availableBranches = (branchRows ?? []) as Branch[];
    setBranches(availableBranches);
    if (!newEmployeeBranchId && availableBranches.length) setNewEmployeeBranchId(availableBranches.find((b) => b.is_default)?.id ?? availableBranches[0].id);
    if (memberError) { setError(getArabicErrorMessage(memberError)); setLoadingDirectory(false); return; }
    /* member rows are scoped to this company; the branch id is the employee's assigned branch. */
    const selectedMemberRows = memberRows ?? [];
    const memberRowsForDirectory = selectedMemberRows;
    const ids = memberRowsForDirectory.map((x) => x.user_id);
    if (!ids.length) { setMembers([]); setLoadingDirectory(false); return; }
    const [{ data: profiles, error: profileError }, { data: hrRows, error: hrError }] = await Promise.all([
      supabase.from("profiles").select("id,display_name,username,contact_email").in("id", ids),
      supabase.from("employee_hr_profiles").select("user_id,phone,job_title,start_date,monthly_salary,currency_code,cv_summary,experience,education,skills,manager_notes,photo_path").eq("company_id", membership.companyId).in("user_id", ids),
    ]);
    if (profileError || hrError) setError(profileError?.message || hrError?.message || "تعذر تحميل ملفات الفريق.");
    const profileMap = new Map((profiles ?? []).map((p) => [p.id, p]));
    const hrMap = new Map((hrRows ?? []).map((p) => [p.user_id, p]));
    const branchNames = new Map(availableBranches.map((branch) => [branch.id, branch.name]));
    const mapped = memberRowsForDirectory.map((m) => {
      const p = profileMap.get(m.user_id) as any;
      const h = hrMap.get(m.user_id) as any;
      return { ...m, branch_name: branchNames.get(m.branch_id) || "فرع غير محدد", display_name: p?.display_name || "بدون اسم", username: p?.username || "غير مسجل", contact_email: p?.contact_email || null, ...h };
    });
    const withPhotos = await Promise.all(mapped.map(async (member) => {
      if (!member.photo_path) return member;
      const { data } = await supabase.storage.from("employee-photos").createSignedUrl(member.photo_path, 3600);
      return { ...member, photo_url: data?.signedUrl || null };
    }));
    setMembers(withPhotos);
    setLoadingDirectory(false);
  }

  useEffect(() => {
    if (!membership || role !== "manager") return;
    void loadCounts();
    void supabase.from("company_branches").select("id,name,is_default,is_active,monthly_fee_iqd")
      .eq("company_id", membership.companyId).eq("is_active", true)
      .order("is_default", { ascending: false }).order("name")
      .then(({ data, error: branchError }) => {
        if (branchError) { setError(getArabicErrorMessage(branchError)); return; }
        const rows = (data ?? []) as Branch[];
        setBranches(rows);
        setNewEmployeeBranchId((current) => current || rows.find((branch) => branch.is_default)?.id || rows[0]?.id || "");
      });
    void loadDirectory();
  }, [membership?.companyId, role]);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!membership || role !== "manager") return;
    setBusy(true); setError(""); setNotice("");
    try {
      const { data, error: invokeError } = await supabase.functions.invoke("create-company-member", {
        body: { companyId: membership.companyId, username: username.trim().toLowerCase(), email: email.trim() || null, password, displayName: name.trim(), role: accountType === "supervisor" ? "supervisor" : "agent", employeeType: accountType === "electronic" ? "electronic" : "onsite" },
      });
      if (invokeError) {
        let message = getArabicErrorMessage(invokeError);
        const responseContext = (invokeError as unknown as { context?: Response }).context;
        if (responseContext instanceof Response) {
          try { const payload = await responseContext.clone().json() as { error?: string; message?: string }; message = payload.error || payload.message || message; } catch { /* retain original error */ }
        }
        setError(message);
      } else if (data?.error) setError(data.error);
      else {
        if (newEmployeeBranchId) {
          const { data: createdProfile, error: lookupError } = await supabase.from("profiles").select("id").eq("username", username.trim().toLowerCase()).maybeSingle();
          if (lookupError || !createdProfile?.id) throw new Error("تم إنشاء الحساب، لكن تعذر تحديد حساب الموظف لربطه بالفرع.");
          const { error: branchAssignError } = await supabase.from("company_members").update({ branch_id: newEmployeeBranchId }).eq("company_id", membership.companyId).eq("user_id", createdProfile.id);
          if (branchAssignError) throw new Error("تم إنشاء الحساب، لكن تعذر ربطه بالفرع المحدد. افتح ملف الموظفين لإعادة تعيين الفرع.");
        }
        setNotice(`تم إنشاء حساب الموظف بنجاح. اسم المستخدم: ${username.trim().toLowerCase()} — احتفظ بكلمة المرور الأولية خارج التطبيق.`);
        setName(""); setUsername(""); setEmail(""); setPassword(""); setAccountType("onsite");
        await loadCounts();
        if (vaultUnlocked) await loadDirectory();
      }
    } catch (err) { setError(getArabicErrorMessage(err, "تعذر إكمال إنشاء الحساب.")); }
    finally { setBusy(false); }
  }

  async function assignMemberBranch(member: Member, branchId: string) {
    if (!membership || role !== "manager" || !branchId || branchId === member.branch_id) return;
    setError(""); setNotice("");
    const { error: updateError } = await supabase.from("company_members").update({ branch_id: branchId }).eq("company_id", membership.companyId).eq("user_id", member.user_id);
    if (updateError) { setError(getArabicErrorMessage(updateError, "تعذر تغيير فرع الموظف.")); return; }
    setNotice(`تم نقل ${member.display_name} إلى ${branches.find((b) => b.id === branchId)?.name ?? "الفرع المحدد"}.`);
    await loadDirectory();
  }

  async function resetMemberPassword() {
    if (!membership || !resetTarget || role !== "manager") return;
    if (resetPassword.length < 12 || !/[A-Z]/.test(resetPassword) || !/[a-z]/.test(resetPassword) || !/[0-9]/.test(resetPassword) || !/[^A-Za-z0-9]/.test(resetPassword)) {
      setError("كلمة المرور تحتاج 12 حرفاً على الأقل، وحرفاً كبيراً وصغيراً ورقماً ورمزاً."); return;
    }
    setResetBusy(true); setError(""); setNotice("");
    try {
      const { data, error: invokeError } = await supabase.functions.invoke("reset-company-member-password", {
        body: { companyId: membership.companyId, memberUserId: resetTarget.user_id, password: resetPassword },
      });
      if (invokeError) {
        let message = getArabicErrorMessage(invokeError);
        const responseContext = (invokeError as unknown as { context?: Response }).context;
        if (responseContext instanceof Response) {
          try { const payload = await responseContext.clone().json() as { error?: string }; message = payload.error || message; } catch { /* keep original message */ }
        }
        throw new Error(message);
      }
      if (data?.error) throw new Error(data.error);
      setNotice(`تم تغيير كلمة مرور ${resetTarget.display_name}. سلّم كلمة المرور الجديدة له بشكل آمن.`);
      setResetTarget(null); setResetPassword("");
    } catch (err) { setError(getArabicErrorMessage(err, "تعذر تغيير كلمة مرور العضو.")); }
    finally { setResetBusy(false); }
  }

  async function openFinance(member:Member){
    if(!membership)return;setFinanceMember(member);setFinanceRecords([]);setFinanceLoans([]);setFinanceAttendance([]);setError("");
    const [{data:records,error:recordsError},{data:loans,error:loansError},{data:attendanceRows,error:attendanceError}]=await Promise.all([
      supabase.from("employee_financial_records").select("id,record_type,title,amount,currency_code,period_month,paid_at,notes,created_at,deleted_at,deleted_by").eq("company_id",membership.companyId).eq("employee_user_id",member.user_id).order("created_at",{ascending:false}),
      supabase.from("employee_loan_requests").select("id,employee_user_id,amount,currency_code,reason,requested_installments,status,manager_note,created_at").eq("company_id",membership.companyId).eq("employee_user_id",member.user_id).order("created_at",{ascending:false}),
      supabase.from("attendance_records").select("id,work_date,check_out_at,earned_amount,currency_code,late_minutes,late_deduction_amount").eq("company_id",membership.companyId).eq("user_id",member.user_id).order("work_date",{ascending:false}).limit(500)
    ]);
    if(recordsError||loansError||attendanceError)setError(getArabicErrorMessage(recordsError||loansError||attendanceError));
    setFinanceRecords((records??[]) as FinanceRecord[]);setFinanceLoans((loans??[]) as LoanRequest[]);setFinanceAttendance((attendanceRows??[]) as PayrollAttendance[]);
  }

  const financeMonth = financePeriod.slice(0,7);
  const monthAttendance = financeAttendance.filter((r) => r.work_date.startsWith(financeMonth));
  const attendancePayroll = monthAttendance.reduce((sum,r)=>sum+(r.check_out_at && r.earned_amount != null ? Number(r.earned_amount) : 0),0);
  const attendanceDeductions = monthAttendance.reduce((sum,r)=>sum+Number(r.late_deduction_amount||0),0);
  const attendanceDays = monthAttendance.filter((r)=>r.check_out_at && r.earned_amount != null).length;

  function useAttendancePayroll(){
    if(!financeMember || attendanceDays===0) return;
    setFinanceType("salary"); setFinanceAmount(String(Math.round(attendancePayroll)));
    setFinanceCurrency(monthAttendance[0]?.currency_code || financeMember.currency_code || "IQD");
    setFinanceTitle("مستحقات البصمة - "+financeMonth);
    setFinanceNotes(`محتسب من ${attendanceDays} يوم حضور مكتمل. خصومات التأخير: ${Math.round(attendanceDeductions)}.`);
    setNotice("تم نقل مستحقات البصمة إلى نموذج الراتب. راجع المبلغ ثم احفظه.");
  }

  async function addFinanceRecord(e:React.FormEvent){
    e.preventDefault();if(!membership||!financeMember)return;setFinanceBusy(true);setError("");setNotice("");
    const {error:e1}=await supabase.from("employee_financial_records").insert({company_id:membership.companyId,branch_id:financeMember.branch_id,employee_user_id:financeMember.user_id,record_type:financeType,title:financeTitle.trim(),amount:Number(financeAmount),currency_code:financeCurrency,period_month:financeType==="salary"?financePeriod:null,paid_at:financeType==="salary"?today:null,notes:financeNotes.trim()||null});
    if(e1)setError(getArabicErrorMessage(e1));else{setNotice("تمت إضافة السجل المالي.");setFinanceTitle("");setFinanceAmount("");setFinanceNotes("");await openFinance(financeMember);}
    setFinanceBusy(false);
  }

  async function reviewLoan(loan:LoanRequest,status:"approved"|"rejected"|"paid_back"){
    if(!membership||!financeMember)return;const note=window.prompt("ملاحظة الإدارة (اختياري):",loan.manager_note||"");if(note===null)return;
    const {error:e}=await supabase.from("employee_loan_requests").update({status,manager_note:note.trim()||null,reviewed_by:(await supabase.auth.getUser()).data.user?.id,reviewed_at:new Date().toISOString()}).eq("company_id",membership.companyId).eq("id",loan.id);
    if(e)setError(getArabicErrorMessage(e));else{setNotice("تم تحديث حالة طلب السلفة.");await openFinance(financeMember);}
  }

  async function archiveFinanceRecord(record: FinanceRecord) {
    if (!membership || !financeMember || role !== "manager") return;
    const userId = (await supabase.auth.getUser()).data.user?.id;
    const archived = Boolean(record.deleted_at);
    const { error: updateError } = await supabase.from("employee_financial_records").update({
      deleted_at: archived ? null : new Date().toISOString(),
      deleted_by: archived ? null : userId,
    }).eq("company_id", membership.companyId).eq("id", record.id);
    if (updateError) setError(getArabicErrorMessage(updateError));
    else { setNotice(archived ? "تمت استعادة السجل إلى كشف الموظف." : "تم نقل السجل إلى محذوفات الموظف."); await openFinance(financeMember); }
  }

  function openEditor(member: Member) {
    setEditing(member);
    setPhotoFile(null);
    setHr({
      phone: member.phone || "", job_title: member.job_title || "", start_date: member.start_date || member.created_at.slice(0, 10),
      monthly_salary: member.monthly_salary == null ? "" : String(member.monthly_salary), currency_code: member.currency_code || "IQD",
      cv_summary: member.cv_summary || "", experience: member.experience || "", education: member.education || "", skills: member.skills || "", manager_notes: member.manager_notes || "",
    });
  }

  async function saveHr(event: React.FormEvent) {
    event.preventDefault();
    if (!membership || !editing || role !== "manager") return;
    setSavingHr(true); setError("");
    let photoPath = editing.photo_path || null;
    if (photoFile) {
      const extension = photoFile.type === "image/png" ? "png" : photoFile.type === "image/webp" ? "webp" : "jpg";
      photoPath = `${membership.companyId}/${editing.user_id}/profile.${extension}`;
      const { error: uploadError } = await supabase.storage.from("employee-photos").upload(photoPath, photoFile, { upsert: true, contentType: photoFile.type });
      if (uploadError) { setError(getArabicErrorMessage(uploadError)); setSavingHr(false); return; }
    }
    const { error: e } = await supabase.from("employee_hr_profiles").upsert({
      company_id: membership.companyId, user_id: editing.user_id, photo_path: photoPath, phone: hr.phone.trim() || null, job_title: hr.job_title.trim() || null,
      start_date: hr.start_date || null, monthly_salary: hr.monthly_salary === "" ? null : Number(hr.monthly_salary),
      currency_code: hr.currency_code, cv_summary: hr.cv_summary || null, experience: hr.experience || null,
      education: hr.education || null, skills: hr.skills || null, manager_notes: hr.manager_notes || null,
      updated_by: (await supabase.auth.getUser()).data.user?.id,
    }, { onConflict: "company_id,user_id" });
    if (e) setError(getArabicErrorMessage(e));
    else {
      if (photoPath) {
        const { error: avatarError } = await supabase.from("profiles").update({ avatar_path: photoPath }).eq("id", editing.user_id);
        if (avatarError) setError(getArabicErrorMessage(avatarError));
      }
      setEditing(null); await loadDirectory();
    }
    setSavingHr(false);
  }

  const filtered = useMemo(() => members.filter((m) => (branchFilter === "all" || m.branch_id === branchFilter) && `${m.display_name} ${m.username} ${m.phone || ""}`.toLowerCase().includes(search.toLowerCase())), [members, search, branchFilter]);

  function exportBranchEmployees() {
    if (branchFilter === "all") return;
    const branch = branches.find((item) => item.id === branchFilter);
    const branchMembers = members.filter((member) => member.branch_id === branchFilter);
    const headers = ["اسم الموظف", "اسم المستخدم", "رقم الهاتف", "المسمى الوظيفي", "الصفة", "نوع الدوام", "تاريخ الانضمام", "الفرع"];
    if (vaultUnlocked) headers.push("الراتب الشهري", "العملة");
    const rows: unknown[][] = [
      headers,
      ...branchMembers.map((member) => {
        const row: unknown[] = [
          member.display_name, member.username, member.phone || "", member.job_title || "",
          getRoleLabel(member.role, member.employee_type),
          member.role === "agent" ? (member.employee_type === "electronic" ? "أونلاين" : "حضوري") : "—",
          member.start_date || member.created_at, branch?.name || member.branch_name || "",
        ];
        if (vaultUnlocked) row.push(member.monthly_salary ?? "", member.currency_code || "IQD");
        return row;
      }),
    ];
    const safeName = (branch?.name || "branch").replace(/[\\/:*?"<>|]/g, "-");
    downloadCsv(`مدارك-موظفي-${safeName}.csv`, rows);
  }

  if (role !== "manager") return <Page><PageHeader title="إدارة رواتب الموظفين" subtitle="إدارة ملفات الفريق متاحة للمدير فقط."/><Card><p className="text-sm text-muted-foreground">ليس لديك صلاحية عرض الرواتب أو الملفات الإدارية.</p></Card></Page>;
  if (!membership) return <Page><PageHeader title="إدارة رواتب الموظفين" subtitle="لا توجد مساحة عمل محددة."/><Card>اختر مساحة العمل أولاً.</Card></Page>;

  return <Page>
    <PageHeader title="إدارة رواتب الموظفين" subtitle={`إدارة رواتب ومستحقات فريق ${membership.companyName} — بيانات إدارية خاصة بالمدير`} />
    {error && <p role="alert" className="rounded-xl bg-destructive/10 p-3 text-sm text-destructive">{error}</p>}
    {notice && <p role="status" className="rounded-xl bg-success-soft p-3 text-sm text-success">{notice}</p>}
    <div className="grid gap-3 sm:grid-cols-2">
      <Card><p className="text-xs text-muted-foreground">عدد الموظفين</p><p className="mt-1 text-3xl font-extrabold">{counts.employees}</p></Card>
      <Card><p className="text-xs text-muted-foreground">عدد المشرفين</p><p className="mt-1 text-3xl font-extrabold">{counts.supervisors}</p></Card>
    </div>

    {vaultUnlocked && <Card>
      <div className="flex flex-wrap items-center justify-between gap-3"><div><p className="font-semibold">السجل الكامل للفريق</p><p className="mt-1 text-xs text-muted-foreground">الرواتب والبيانات الشخصية لا تظهر إلا بعد فتح الخزنة.</p></div><select aria-label="تصفية الموظفين حسب الفرع" value={branchFilter} onChange={(e) => setBranchFilter(e.target.value)} className={inputClass}><option value="all">كل الفروع</option>{branches.map((branch) => <option key={branch.id} value={branch.id}>{branch.name}</option>)}</select><button type="button" onClick={exportBranchEmployees} disabled={branchFilter === "all" || !members.some((member) => member.branch_id === branchFilter)} className="rounded-xl bg-primary px-3 py-2 text-xs font-bold text-primary-foreground disabled:opacity-40">تصدير ملف الفرع لـ Excel</button><input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="ابحث بالاسم أو اسم المستخدم أو الهاتف" className={inputClass + " sm:max-w-xs"}/></div>
      {loadingDirectory ? <p className="py-6 text-center text-sm text-muted-foreground">جارٍ تحميل الملفات...</p> : filtered.length === 0 ? <p className="py-6 text-center text-sm text-muted-foreground">لا توجد ملفات مطابقة.</p> : <div className="mt-4 space-y-3">{filtered.map((m) => {
        const started = new Date(m.start_date || m.created_at);
        const days = Math.max(0, Math.floor((Date.now() - started.getTime()) / 86400000));
        const tenure = days >= 365 ? `${Math.floor(days / 365)} سنة و${Math.floor((days % 365) / 30)} شهر` : days >= 30 ? `${Math.floor(days / 30)} شهر` : `${days} يوم`;
        return <div key={m.user_id} className="rounded-2xl border bg-card p-4 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex min-w-0 items-center gap-3">
              <div className="h-16 w-16 shrink-0 overflow-hidden rounded-full border bg-secondary">
                {m.photo_url ? <img src={m.photo_url} alt={`صورة ${m.display_name}`} className="h-full w-full object-cover"/> : <div className="flex h-full w-full items-center justify-center text-xl font-bold text-muted-foreground">{m.display_name.slice(0,1)}</div>}
              </div>
              <div className="min-w-0">
                <p className="font-bold">{m.display_name}</p>
                <p className="mt-1 text-xs text-muted-foreground">اسم المستخدم: <b dir="ltr">{m.username}</b></p>
                <p className="mt-1 text-xs text-muted-foreground">{getRoleLabel(m.role, m.employee_type)}</p>
                <p className="mt-1 text-xs font-semibold text-primary">الفرع: {m.branch_name || "غير محدد"}</p>
              </div>
            </div>
            <div className="flex flex-wrap gap-2"><select aria-label={`فرع الموظف ${m.display_name}`} value={m.branch_id} onChange={(e) => void assignMemberBranch(m, e.target.value)} className={inputClass + " max-w-44"}>{branches.map((branch) => <option key={branch.id} value={branch.id}>{branch.name}</option>)}</select><button onClick={() => openEditor(m)} className="rounded-lg bg-secondary px-3 py-2 text-xs font-semibold">فتح الملف وتعديله</button><button onClick={()=>void openFinance(m)} className="rounded-lg border border-primary/30 px-3 py-2 text-xs font-semibold text-primary">الراتب والعقوبات والمكافآت</button><button onClick={() => { setResetTarget(m); setResetPassword(""); setError(""); setNotice(""); }} className="rounded-lg border border-primary/30 px-3 py-2 text-xs font-semibold text-primary">إعادة تعيين كلمة المرور</button></div>
          </div>
          <div className="mt-4 grid grid-cols-2 gap-2 text-xs sm:grid-cols-3">
            <p><span className="text-muted-foreground">الهاتف:</span><br/><b dir="ltr">{m.phone || "غير مسجل"}</b></p>
            <p><span className="text-muted-foreground">مدة العمل:</span><br/><b>{tenure}</b></p>
            <p><span className="text-muted-foreground">تاريخ المباشرة:</span><br/><b>{(m.start_date || m.created_at.slice(0,10))}</b></p>
            <p><span className="text-muted-foreground">الراتب الشهري:</span><br/><b>{m.monthly_salary == null ? "غير محدد" : `${Number(m.monthly_salary).toLocaleString("en-US")} ${m.currency_code || "IQD"}`}</b></p>
            <p><span className="text-muted-foreground">البريد:</span><br/><b>{m.contact_email || "غير مسجل"}</b></p>
          </div>
          {m.cv_summary && <p className="mt-3 whitespace-pre-wrap text-xs"><b>نبذة:</b> {m.cv_summary}</p>}
        </div>;
      })}</div>}
    </Card>}

    {financeMember && <div className="fixed inset-0 z-[60] flex items-center justify-center overflow-y-auto bg-black/50 p-3"><div className="my-auto max-h-[94vh] w-full max-w-2xl overflow-y-auto rounded-2xl bg-background p-4 shadow-xl sm:p-6"><div className="flex items-center justify-between gap-3"><div><h2 className="text-lg font-bold">السجل المالي وطلبات السلف</h2><p className="mt-1 text-xs text-muted-foreground">{financeMember.display_name} · {financeMember.branch_name}</p></div><button onClick={()=>setFinanceMember(null)} className="rounded-lg border px-3 py-2 text-sm">إغلاق</button></div><form onSubmit={e=>void addFinanceRecord(e)} className="mt-4 grid gap-3 rounded-xl border p-3 sm:grid-cols-2"><label className="grid gap-1 text-xs font-semibold">نوع السجل<select value={financeType} onChange={e=>setFinanceType(e.target.value as "salary"|"penalty"|"reward")} className={inputClass}><option value="salary">راتب</option><option value="penalty">عقوبة</option><option value="reward">مكافأة</option></select></label><label className="grid gap-1 text-xs font-semibold">عنوان السجل<input required value={financeTitle} onChange={e=>setFinanceTitle(e.target.value)} className={inputClass} placeholder="مثلاً: راتب شهر كانون الأول"/></label><label className="grid gap-1 text-xs font-semibold">المبلغ<input required type="number" min="0" step="1" value={financeAmount} onChange={e=>setFinanceAmount(e.target.value)} className={inputClass}/></label><label className="grid gap-1 text-xs font-semibold">العملة<select value={financeCurrency} onChange={e=>setFinanceCurrency(e.target.value)} className={inputClass}><option value="IQD">دينار عراقي</option><option value="USD">دولار</option></select></label>{financeType==="salary"&&<label className="grid gap-1 text-xs font-semibold">شهر الراتب<input type="date" value={financePeriod} onChange={e=>setFinancePeriod(e.target.value)} className={inputClass}/></label>}<label className="grid gap-1 text-xs font-semibold sm:col-span-2">ملاحظات<textarea rows={2} value={financeNotes} onChange={e=>setFinanceNotes(e.target.value)} className={inputClass}/></label><button disabled={financeBusy} className="rounded-xl bg-primary px-4 py-3 text-sm font-bold text-primary-foreground disabled:opacity-50 sm:col-span-2">{financeBusy?"جارٍ الحفظ...":"إضافة السجل المالي"}</button></form><div className="mt-4 rounded-xl border border-primary/20 bg-primary/5 p-3"><div className="flex flex-wrap items-center justify-between gap-2"><div><p className="text-sm font-bold">مستحقات البصمة للشهر المحدد</p><p className="mt-1 text-[11px] text-muted-foreground">{attendanceDays} يوم حضور مكتمل · خصومات التأخير {Math.round(attendanceDeductions).toLocaleString("en-US")} {monthAttendance[0]?.currency_code==="USD"?"USD":"د.ع"}</p></div><b className="text-lg tabular-nums">{Math.round(attendancePayroll).toLocaleString("en-US")} {monthAttendance[0]?.currency_code==="USD"?"USD":"د.ع"}</b></div><button type="button" disabled={!attendanceDays} onClick={useAttendancePayroll} className="mt-3 w-full rounded-xl border border-primary/30 bg-background px-3 py-2.5 text-xs font-bold disabled:opacity-40">استخدام مستحقات البصمة في سجل الراتب</button><p className="mt-2 text-[10px] leading-5 text-muted-foreground">المبلغ مأخوذ من أيام البصمة المكتملة بعد خصم التأخير. لا يُحفظ راتباً إلا بعد مراجعتك والضغط على إضافة السجل المالي.</p></div><div className="mt-5"><h3 className="font-bold">السجل المالي</h3>{financeRecords.length===0?<p className="mt-2 text-xs text-muted-foreground">لا توجد سجلات بعد.</p>:<div className="mt-2 space-y-2">{financeRecords.map(r=><div key={r.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border p-3"><div><p className="text-sm font-semibold">{r.title}</p><p className="mt-1 text-[11px] text-muted-foreground">{r.record_type==="salary"?"راتب":r.record_type==="penalty"?"عقوبة":"مكافأة"} · {r.period_month||new Date(r.created_at).toLocaleDateString("ar-IQ")} {r.deleted_at?"· مؤرشف":""}</p>{r.notes&&<p className="mt-1 text-xs text-muted-foreground">{r.notes}</p>}</div><div className="flex items-center gap-2"><b className="text-sm">{Number(r.amount).toLocaleString("en-US")} {r.currency_code==="USD"?"USD":"د.ع"}</b><button type="button" onClick={()=>void archiveFinanceRecord(r)} className="rounded-lg border px-2.5 py-1.5 text-[11px] font-semibold">{r.deleted_at?"استعادة":"أرشفة"}</button></div></div>)}</div>}</div><div className="mt-5 border-t pt-4"><h3 className="font-bold">طلبات السلف</h3>{financeLoans.length===0?<p className="mt-2 text-xs text-muted-foreground">لا توجد طلبات سلف.</p>:<div className="mt-2 space-y-2">{financeLoans.map(l=><div key={l.id} className="rounded-xl border p-3"><div className="flex flex-wrap items-center justify-between gap-2"><b className="text-sm">{Number(l.amount).toLocaleString("en-US")} {l.currency_code==="USD"?"USD":"د.ع"}</b><span className="rounded-full bg-secondary px-2 py-1 text-[11px]">{l.status==="pending"?"قيد المراجعة":l.status==="approved"?"موافق عليها":l.status==="rejected"?"مرفوضة":"تم التسديد"}</span></div><p className="mt-1 text-xs text-muted-foreground">{l.reason}</p><p className="mt-1 text-[11px] text-muted-foreground">عدد أشهر التسديد: {l.requested_installments}</p>{l.manager_note&&<p className="mt-2 text-xs">ملاحظة: {l.manager_note}</p>}{l.status==="pending"&&<div className="mt-3 flex gap-2"><button onClick={()=>void reviewLoan(l,"approved")} className="rounded-lg bg-primary px-3 py-2 text-xs font-bold text-primary-foreground">موافقة</button><button onClick={()=>void reviewLoan(l,"rejected")} className="rounded-lg border px-3 py-2 text-xs font-semibold">رفض</button></div>}{l.status==="approved"&&<button onClick={()=>void reviewLoan(l,"paid_back")} className="mt-3 rounded-lg border px-3 py-2 text-xs">تأكيد التسديد</button>}</div>)}</div>}</div></div></div>}
    {resetTarget && <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/50 p-3"><div className="w-full max-w-md rounded-2xl bg-background p-5 shadow-xl"><h2 className="text-lg font-bold">إعادة تعيين كلمة المرور</h2><p className="mt-1 text-xs text-muted-foreground">{resetTarget.display_name} · {getRoleLabel(resetTarget.role, resetTarget.employee_type)}</p><label className="mt-4 grid gap-1.5 text-xs font-medium">كلمة المرور الجديدة<input type="password" autoComplete="new-password" minLength={12} value={resetPassword} onChange={event=>setResetPassword(event.target.value)} className={inputClass} placeholder="12 حرفاً: كبير وصغير ورقم ورمز"/></label><p className="mt-2 text-[11px] leading-5 text-muted-foreground">بعد الحفظ، أعطِ الموظف كلمة المرور الجديدة عبر وسيلة آمنة. لا يستطيع المدير رؤية كلمة المرور القديمة.</p><div className="mt-4 flex gap-2"><button disabled={resetBusy} onClick={()=>void resetMemberPassword()} className="flex-1 rounded-xl bg-primary px-4 py-3 text-sm font-bold text-primary-foreground disabled:opacity-50">{resetBusy?"جارٍ التغيير...":"حفظ كلمة المرور"}</button><button type="button" onClick={()=>{setResetTarget(null);setResetPassword("");}} className="rounded-xl border px-4 py-3 text-sm">إلغاء</button></div></div></div>}
    {vaultUnlocked && editing && <div className="fixed inset-0 z-[70] flex items-start justify-center bg-black/55 overscroll-contain sm:items-center sm:p-4" role="presentation" onClick={(event) => { if (event.target === event.currentTarget) setEditing(null); }}>
      <section role="dialog" aria-modal="true" aria-labelledby="employee-editor-title" className="flex h-[calc(100dvh-5.5rem-env(safe-area-inset-bottom))] w-full max-w-3xl flex-col overflow-hidden bg-background shadow-2xl sm:h-auto sm:max-h-[min(90dvh,850px)] sm:rounded-2xl sm:border">
        <header className="flex shrink-0 items-center justify-between gap-3 border-b bg-background px-4 py-3.5 sm:px-6">
          <div className="min-w-0">
            <p className="text-[10px] font-bold tracking-wide text-primary">MADARIK · الموارد البشرية</p>
            <h2 id="employee-editor-title" className="mt-0.5 truncate text-base font-extrabold sm:text-lg">الملف الوظيفي</h2>
            <p className="mt-0.5 truncate text-xs text-muted-foreground">{editing.display_name} · {getRoleLabel(editing.role, editing.employee_type)}</p>
          </div>
          <button type="button" onClick={() => setEditing(null)} aria-label="إغلاق الملف" className="grid size-10 shrink-0 place-items-center rounded-xl border bg-muted/30 text-lg hover:bg-muted">×</button>
        </header>
        <form onSubmit={(e) => void saveHr(e)} className="flex min-h-0 flex-1 flex-col">
          <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 py-4 sm:px-6" style={{ WebkitOverflowScrolling: "touch" }}>
            <div className="mb-4 rounded-xl border border-primary/15 bg-primary/[0.04] p-3">
              <p className="text-xs font-semibold">بيانات الموظف الأساسية</p>
              <p className="mt-1 text-[11px] leading-5 text-muted-foreground">حدّث المعلومات الوظيفية واحفظها من أسفل النافذة. الحقول اختيارية ما لم تكن مطلوبة بطبيعتها.</p>
            </div>
            <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
              <label className="grid min-w-0 gap-1.5 text-xs font-semibold sm:col-span-2">صورة الموظف
                <input type="file" accept="image/jpeg,image/png,image/webp" onChange={(e) => setPhotoFile(e.target.files?.[0] || null)} className={inputClass + " w-full"}/>
                <span className="text-[10px] font-normal text-muted-foreground">JPG أو PNG أو WebP · الحد الأقصى 5MB</span>
              </label>
              {photoFile && <p className="break-all text-xs text-muted-foreground sm:col-span-2">الصورة المحددة: {photoFile.name}</p>}
              <label className="grid min-w-0 gap-1.5 text-xs font-semibold">رقم الهاتف<input type="tel" inputMode="tel" value={hr.phone} onChange={(e) => setHr({...hr,phone:e.target.value})} className={inputClass + " w-full"} placeholder="07xxxxxxxxx"/></label>
              <label className="grid min-w-0 gap-1.5 text-xs font-semibold">المسمى الوظيفي<input value={hr.job_title} onChange={(e) => setHr({...hr,job_title:e.target.value})} className={inputClass + " w-full"} placeholder="مثلاً: مشرف محتوى"/></label>
              <label className="grid min-w-0 gap-1.5 text-xs font-semibold">تاريخ المباشرة<input type="date" value={hr.start_date} onChange={(e) => setHr({...hr,start_date:e.target.value})} className={inputClass + " w-full"}/></label>
              <label className="grid min-w-0 gap-1.5 text-xs font-semibold">الراتب الشهري<input type="number" min="0" step="0.01" value={hr.monthly_salary} onChange={(e) => setHr({...hr,monthly_salary:e.target.value})} className={inputClass + " w-full"} placeholder="اتركه فارغاً إذا لم يحدد"/></label>
              <label className="grid min-w-0 gap-1.5 text-xs font-semibold sm:col-span-2">العملة<select value={hr.currency_code} onChange={(e) => setHr({...hr,currency_code:e.target.value})} className={inputClass + " w-full"}><option value="IQD">دينار عراقي IQD</option><option value="USD">دولار USD</option></select></label>
              <label className="grid min-w-0 gap-1.5 text-xs font-semibold sm:col-span-2">نبذة مهنية<textarea rows={3} value={hr.cv_summary} onChange={(e) => setHr({...hr,cv_summary:e.target.value})} className={inputClass + " w-full resize-y"} placeholder="ملخص مختصر عن الموظف..."/></label>
              <label className="grid min-w-0 gap-1.5 text-xs font-semibold sm:col-span-2">الخبرات السابقة<textarea rows={4} value={hr.experience} onChange={(e) => setHr({...hr,experience:e.target.value})} className={inputClass + " w-full resize-y"} placeholder="الخبرات والأعمال السابقة..."/></label>
              <label className="grid min-w-0 gap-1.5 text-xs font-semibold sm:col-span-2">التحصيل الدراسي<textarea rows={3} value={hr.education} onChange={(e) => setHr({...hr,education:e.target.value})} className={inputClass + " w-full resize-y"} placeholder="الشهادة أو التحصيل الدراسي..."/></label>
              <label className="grid min-w-0 gap-1.5 text-xs font-semibold sm:col-span-2">المهارات<textarea rows={3} value={hr.skills} onChange={(e) => setHr({...hr,skills:e.target.value})} className={inputClass + " w-full resize-y"} placeholder="المهارات الأساسية..."/></label>
              <label className="grid min-w-0 gap-1.5 text-xs font-semibold sm:col-span-2">ملاحظات المدير<textarea rows={3} value={hr.manager_notes} onChange={(e) => setHr({...hr,manager_notes:e.target.value})} className={inputClass + " w-full resize-y"} placeholder="ملاحظات إدارية خاصة..."/></label>
            </div>
          </div>
          <footer className="flex shrink-0 flex-col-reverse gap-2 border-t bg-background px-4 py-3 pb-[max(12px,env(safe-area-inset-bottom))] sm:flex-row sm:justify-end sm:px-6">
            <button type="button" onClick={() => setEditing(null)} className="rounded-xl border px-4 py-3 text-sm font-semibold sm:min-w-28">إلغاء</button>
            <button disabled={savingHr} className="rounded-xl bg-primary px-5 py-3 text-sm font-bold text-primary-foreground disabled:opacity-50 sm:min-w-48">{savingHr ? "جارٍ الحفظ..." : "حفظ الملف الوظيفي"}</button>
          </footer>
        </form>
      </section>
    </div>}

    <Card>
      <div className="mb-4"><p className="font-semibold">إضافة موظف جديد</p><p className="mt-1 text-xs text-muted-foreground">إضافة الحسابات للمدير فقط. بعد الإنشاء افتح ملف الموظف لإكمال الهاتف والراتب والسيرة المهنية.</p></div>
      <form onSubmit={(event) => void submit(event)} className="grid gap-3 sm:grid-cols-2">
        <label className="grid gap-1.5 text-xs font-medium">الاسم الكامل<input required minLength={2} maxLength={80} value={name} onChange={(event) => setName(event.target.value)} placeholder="اسم الموظف الكامل" className={inputClass}/></label>
        <label className="grid gap-1.5 text-xs font-medium">اسم المستخدم<input required minLength={3} maxLength={24} pattern="[A-Za-z0-9][A-Za-z0-9._-]{2,23}" autoCapitalize="none" value={username} onChange={(event) => setUsername(event.target.value.toLowerCase())} placeholder="مثال: ahmed.staff" className={inputClass}/></label>
        <label className="grid gap-1.5 text-xs font-medium">البريد الإلكتروني (اختياري)<input type="email" value={email} onChange={(event) => setEmail(event.target.value)} placeholder="للتواصل فقط" className={inputClass}/></label>
        <label className="grid gap-1.5 text-xs font-medium">كلمة المرور الأولية<input required minLength={12} pattern="(?=.*[a-z])(?=.*[A-Z])(?=.*[0-9])(?=.*[^A-Za-z0-9]).{12,}" title="12 حرفاً على الأقل، مع حرف كبير وصغير ورقم ورمز" type="password" autoComplete="new-password" value={password} onChange={(event) => setPassword(event.target.value)} placeholder="12 حرفاً: كبير وصغير ورقم ورمز" className={inputClass}/></label>
        <label className="grid gap-1.5 text-xs font-medium">الفرع التابع له الموظف<select required value={newEmployeeBranchId} onChange={(event) => setNewEmployeeBranchId(event.target.value)} className={inputClass}><option value="" disabled>اختر الفرع</option>{branches.map((branch) => <option key={branch.id} value={branch.id}>{branch.name}</option>)}</select></label>
        <label className="grid gap-1.5 text-xs font-medium">نوع الحساب<select value={accountType} onChange={(event) => setAccountType(event.target.value as "electronic" | "onsite" | "supervisor")} className={inputClass}><option value="onsite">موظف حضوري</option><option value="electronic">موظف أونلاين</option><option value="supervisor">مشرف</option></select></label>
        <button disabled={busy} className="rounded-xl bg-primary px-4 py-3 text-sm font-bold text-primary-foreground disabled:opacity-50 sm:col-span-2">{busy ? "جارٍ إنشاء الحساب..." : "＋ إنشاء حساب الموظف"}</button>
      </form>
    </Card>
  </Page>;
}

import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { Card, Page, PageHeader } from "@/components/app/ui";
import { useAuth } from "@/lib/auth";
import { useRole } from "@/lib/role";
import { getArabicErrorMessage } from "@/lib/error-messages";
import { pageHead } from "@/lib/seo";
import { supabase } from "@/lib/supabase";

type Branch = { id: string; name: string; branch_code: string | null; address: string | null; phone: string | null; is_default: boolean; is_active: boolean; monthly_fee_iqd: number; created_at: string };
const inputClass = "min-w-0 rounded-xl border bg-background px-3 py-3 text-sm";

export const Route = createFileRoute("/branches")({
  head: () => pageHead("فروع الشركة", "إدارة فروع الشركة واشتراكاتها الشهرية."),
  component: BranchesPage,
});

function BranchesPage() {
  const { membership } = useAuth();
  const { role } = useRole();
  const [branches, setBranches] = useState<Branch[]>([]);
  const [name, setName] = useState("");
  const [code, setCode] = useState("");
  const [address, setAddress] = useState("");
  const [phone, setPhone] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  async function loadBranches() {
    if (!membership) return;
    setLoading(true);
    const { data, error: queryError } = await supabase.from("company_branches")
      .select("id,name,branch_code,address,phone,is_default,is_active,monthly_fee_iqd,created_at")
      .eq("company_id", membership.companyId).order("is_default", { ascending: false }).order("created_at");
    if (queryError) setError(getArabicErrorMessage(queryError));
    else setBranches((data ?? []) as Branch[]);
    setLoading(false);
  }

  useEffect(() => { void loadBranches(); }, [membership?.companyId]);

  async function createBranch(event: React.FormEvent) {
    event.preventDefault();
    if (!membership || role !== "manager") return;
    const cleanName = name.trim();
    if (cleanName.length < 2) { setError("اسم الفرع يجب أن يكون حرفين على الأقل."); return; }
    setSaving(true); setError(""); setNotice("");
    const { error: insertError } = await supabase.from("company_branches").insert({
      company_id: membership.companyId,
      name: cleanName,
      branch_code: code.trim() || null,
      address: address.trim() || null,
      phone: phone.trim() || null,
      is_default: false,
      is_active: true,
      monthly_fee_iqd: 5000,
    });
    if (insertError) setError(getArabicErrorMessage(insertError, "تعذر إضافة الفرع."));
    else {
      setNotice("تمت إضافة الفرع إلى الشركة. رسومه الشهرية 5,000 دينار.");
      setName(""); setCode(""); setAddress(""); setPhone("");
      await loadBranches();
    }
    setSaving(false);
  }

  if (!membership || role !== "manager") return <Page><PageHeader title="فروع الشركة" subtitle="إدارة الفروع متاحة للمدير الرئيسي فقط."/><Card>ليس لديك صلاحية إدارة فروع الشركة.</Card></Page>;

  return <Page>
    <PageHeader title="فروع الشركة" subtitle={`إدارة فروع ${membership.companyName} — كل فرع له فريقه الخاص.`} />
    {error && <p role="alert" className="rounded-xl bg-destructive/10 p-3 text-sm text-destructive">{error}</p>}
    {notice && <p role="status" className="rounded-xl bg-success-soft p-3 text-sm text-success">{notice}</p>}
    <Card>
      <div className="flex items-center justify-between gap-3"><div><p className="font-semibold">إضافة فرع جديد</p><p className="mt-1 text-xs text-muted-foreground">يرث نشاط الشركة الأم. الموظفون والمبيعات والمخزون والحسابات التشغيلية منفصلة لكل فرع، والمدير الرئيسي يشوف الجميع.</p></div><span className="rounded-full bg-primary/10 px-3 py-1 text-xs font-bold text-primary">5,000 د.ع / شهر</span></div>
      <form onSubmit={(event) => void createBranch(event)} className="mt-4 grid gap-3 sm:grid-cols-2">
        <label className="grid gap-1.5 text-xs font-medium">اسم الفرع<input required minLength={2} maxLength={120} value={name} onChange={(event) => setName(event.target.value)} className={inputClass} placeholder="مثلاً: فرع المنصور"/></label>
        <label className="grid gap-1.5 text-xs font-medium">رمز الفرع (اختياري)<input maxLength={32} value={code} onChange={(event) => setCode(event.target.value)} className={inputClass} placeholder="مثلاً: MNS-02"/></label>
        <label className="grid gap-1.5 text-xs font-medium">العنوان<input maxLength={240} value={address} onChange={(event) => setAddress(event.target.value)} className={inputClass} placeholder="عنوان الفرع"/></label>
        <label className="grid gap-1.5 text-xs font-medium">رقم الهاتف<input maxLength={40} value={phone} onChange={(event) => setPhone(event.target.value)} className={inputClass} placeholder="رقم التواصل"/></label>
        <button disabled={saving} className="rounded-xl bg-primary px-4 py-3 text-sm font-bold text-primary-foreground disabled:opacity-50 sm:col-span-2">{saving ? "جارٍ إضافة الفرع..." : "＋ إضافة الفرع"}</button>
      </form>
    </Card>
    <Card>
      <div className="flex items-center justify-between"><p className="font-semibold">قائمة الفروع</p><span className="text-xs text-muted-foreground">{branches.length} فروع</span></div>
      {loading ? <p className="py-6 text-center text-sm text-muted-foreground">جارٍ تحميل الفروع...</p> : <div className="mt-3 space-y-3">{branches.map((branch) => <div key={branch.id} className="rounded-xl border p-4">
        <div className="flex flex-wrap items-center justify-between gap-2"><div><p className="font-bold">{branch.name}</p><p className="mt-1 text-xs text-muted-foreground">{branch.is_default ? "الفرع الرئيسي — مشمول بالاشتراك" : branch.branch_code || "فرع إضافي"}</p></div><span className="rounded-full bg-secondary px-3 py-1 text-xs">{branch.is_active ? "نشط" : "متوقف"}</span></div>
        {branch.address && <p className="mt-2 text-xs text-muted-foreground">العنوان: {branch.address}</p>}
        {branch.phone && <p className="mt-1 text-xs text-muted-foreground">الهاتف: {branch.phone}</p>}
        <p className="mt-2 text-xs font-semibold text-primary">{branch.is_default ? "ضمن اشتراك الشركة" : `${Number(branch.monthly_fee_iqd).toLocaleString("en-US")} دينار شهرياً`}</p>
      </div>)}</div>}
    </Card>
  </Page>;
}

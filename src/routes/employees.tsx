import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { Card, Page, PageHeader } from "@/components/app/ui";
import { useAuth } from "@/lib/auth";
import { useRole } from "@/lib/role";
import { pageHead } from "@/lib/seo";
import { supabase } from "@/lib/supabase";

export const Route = createFileRoute("/employees")({
  head: () => pageHead("إضافة موظف", "إنشاء حساب دخول مستقل وربطه بفريق الشركة."),
  component: AddEmployeePage,
});

function AddEmployeePage() {
  const { membership } = useAuth();
  const { role } = useRole();
  const [name, setName] = useState("");
  const [username, setUsername] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [memberRole, setMemberRole] = useState<"agent" | "supervisor">("agent");
  const [employeeType, setEmployeeType] = useState<"electronic" | "onsite">("onsite");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!membership || !["manager", "supervisor"].includes(role)) return;
    setBusy(true); setError(""); setNotice("");
    try {
      const { data, error: invokeError } = await supabase.functions.invoke("create-company-member", {
        body: {
          companyId: membership.companyId,
          username: username.trim().toLowerCase(),
          email: email.trim() || null,
          password,
          displayName: name.trim(),
          role: memberRole,
          employeeType: memberRole === "agent" ? employeeType : "onsite",
        },
      });
      if (invokeError) {
        let message = invokeError.message;
        const responseContext = (invokeError as unknown as { context?: Response }).context;
        if (responseContext instanceof Response) {
          try {
            const payload = await responseContext.clone().json() as { error?: string; message?: string };
            message = payload.error || payload.message || message;
          } catch {
            // Keep the original network/function error if the response is not JSON.
          }
        }
        setError(message);
      } else if (data?.error) {
        setError(data.error);
      } else {
        setNotice(`تم إنشاء الحساب بنجاح (${memberRole === "supervisor" ? "مشرف" : employeeType === "electronic" ? "موظف أونلاين" : "موظف حضوري"}). اسم المستخدم: ${username.trim().toLowerCase()} — سلّم الموظف كلمة المرور بشكل آمن.`);
        setName(""); setUsername(""); setEmail(""); setPassword(""); setMemberRole("agent"); setEmployeeType("onsite");
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "تعذر إكمال إنشاء الحساب. حاول مرة أخرى.");
    } finally {
      setBusy(false);
    }
  }

  if (role === "agent") return <Page><PageHeader title="إضافة موظف" subtitle="هذه الصفحة متاحة للمدير والمشرف فقط."/><Card><p className="text-sm text-muted-foreground">ليس لديك صلاحية إنشاء حسابات الفريق.</p></Card></Page>;
  if (!membership) return <Page><PageHeader title="إضافة موظف" subtitle="إنشاء حساب جديد للفريق."/><Card><p className="text-sm text-muted-foreground">لا توجد شركة محددة لحسابك. أنشئ مساحة شركة أو اختر مساحة العمل أولاً.</p></Card></Page>;

  return <Page>
    <PageHeader title="إضافة موظف" subtitle={`إنشاء حساب جديد وربطه بمساحة العمل: ${membership.companyName}`} />
    {error && <p role="alert" className="rounded-xl bg-destructive/10 p-3 text-sm text-destructive">{error}</p>}
    {notice && <p role="status" className="rounded-xl bg-success-soft p-3 text-sm text-success">{notice}</p>}
    <Card>
      <div className="mb-4">
        <p className="font-semibold">بيانات حساب الموظف</p>
        <p className="mt-1 text-xs leading-5 text-muted-foreground">أنشئ لكل شخص حساباً مستقلاً. اسم المستخدم هو الذي سيستعمله لتسجيل الدخول، والبريد الإلكتروني اختياري.</p>
      </div>
      <form onSubmit={(event) => void submit(event)} className="grid gap-3 sm:grid-cols-2">
        <label className="grid gap-1.5 text-xs font-medium">الاسم الكامل
          <input required minLength={2} maxLength={80} value={name} onChange={(event) => setName(event.target.value)} placeholder="اسم الموظف الكامل" className="min-w-0 rounded-xl border bg-background px-3 py-3 text-sm"/>
        </label>
        <label className="grid gap-1.5 text-xs font-medium">اسم المستخدم
          <input required minLength={3} maxLength={24} pattern="[A-Za-z0-9][A-Za-z0-9._-]{2,23}" autoCapitalize="none" value={username} onChange={(event) => setUsername(event.target.value.toLowerCase())} placeholder="مثال: ahmed.staff" className="min-w-0 rounded-xl border bg-background px-3 py-3 text-sm"/>
          <span className="text-[10px] font-normal text-muted-foreground">3–24 حرفاً إنجليزياً أو رقماً، ويمكن استخدام النقطة والشرطة</span>
        </label>
        <label className="grid gap-1.5 text-xs font-medium">البريد الإلكتروني (اختياري)
          <input type="email" value={email} onChange={(event) => setEmail(event.target.value)} placeholder="للتواصل فقط" className="min-w-0 rounded-xl border bg-background px-3 py-3 text-sm"/>
        </label>
        <label className="grid gap-1.5 text-xs font-medium">كلمة المرور الأولية
          <input required minLength={12} pattern="(?=.*[a-z])(?=.*[A-Z])(?=.*[0-9])(?=.*[^A-Za-z0-9]).{12,}" title="12 حرفاً على الأقل، مع حرف كبير وصغير ورقم ورمز" type="password" autoComplete="new-password" value={password} onChange={(event) => setPassword(event.target.value)} placeholder="12 حرفاً: كبير وصغير ورقم ورمز" className="min-w-0 rounded-xl border bg-background px-3 py-3 text-sm"/>
        </label>
        <label className="grid gap-1.5 text-xs font-medium sm:col-span-2">نوع الحساب
          <select value={memberRole} onChange={(event) => setMemberRole(event.target.value as "agent" | "supervisor")} className="rounded-xl border bg-background px-3 py-3 text-sm">
            <option value="agent">موظف</option>
            {role === "manager" && <option value="supervisor">مشرف</option>}
          </select>
        </label>
        {memberRole === "agent" && <label className="grid gap-1.5 text-xs font-medium sm:col-span-2">نوع الموظف
          <select value={employeeType} onChange={(event) => setEmployeeType(event.target.value as "electronic" | "onsite")} className="rounded-xl border bg-background px-3 py-3 text-sm">
            <option value="electronic">موظف أونلاين — إدارة صفحات عن بُعد بدون GPS</option>
            <option value="onsite">موظف حضوري — دوام داخل المتجر أو الشركة مع GPS</option>
          </select>
        </label>}
        <button disabled={busy} className="rounded-xl bg-primary px-4 py-3 text-sm font-bold text-primary-foreground disabled:opacity-50 sm:col-span-2">
          {busy ? "جارٍ إنشاء الحساب..." : "＋ إنشاء حساب الموظف"}
        </button>
      </form>
    </Card>
  </Page>;
}

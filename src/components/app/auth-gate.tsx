import { useState, type FormEvent, type ReactNode } from "react";
import { Building2, LockKeyhole, Mail, UserRound } from "lucide-react";
import { useAuth } from "@/lib/auth";

export function AuthGate({ children }: { children: ReactNode }) {
  const { user, membership, loading, signIn, signUp, createWorkspace } = useAuth();
  const [mode, setMode] = useState<"login" | "signup">("signup");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [companyName, setCompanyName] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setError("");
    setNotice("");
    setBusy(true);
    try {
      if (user && !membership) {
        await createWorkspace(companyName);
      } else if (mode === "signup") {
        const confirmation = await signUp(name, email, password, companyName);
        if (confirmation) setNotice("تم إنشاء الحساب. افتح بريدك الإلكتروني وأكّد الحساب، ثم ارجع وسجّل الدخول.");
      } else {
        await signIn(email, password);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "تعذر إكمال العملية");
    } finally {
      setBusy(false);
    }
  }

  if (loading) return <div className="grid min-h-screen place-items-center text-sm text-muted-foreground">جارٍ التحقق من الحساب...</div>;
  if (user && membership) return <>{children}</>;

  const workspaceOnly = Boolean(user && !membership);
  return (
    <main dir="rtl" className="grid min-h-screen place-items-center bg-background px-4 py-10">
      <section className="w-full max-w-md rounded-3xl border bg-card p-6 shadow-card sm:p-8">
        <div className="mx-auto grid size-14 place-items-center rounded-2xl bg-hero text-xl font-black text-primary-foreground">S</div>
        <p dir="ltr" className="mt-4 text-center text-sm font-extrabold tracking-wide">SOCIAL BIZ IQ 2</p>
        <h1 className="mt-2 text-center text-xl font-bold">{workspaceOnly ? "أنشئ مساحة شركتك" : mode === "signup" ? "إنشاء حساب المدير" : "تسجيل الدخول"}</h1>
        <p className="mt-2 text-center text-xs leading-6 text-muted-foreground">حساب حقيقي وصلاحيات محفوظة. أول حساب ينشئ مساحة الشركة ويصبح مديرها.</p>
        <form onSubmit={submit} className="mt-6 space-y-3">
          {mode === "signup" && !workspaceOnly && (
            <label className="block"><span className="mb-1.5 block text-xs font-semibold">الاسم</span><span className="flex items-center gap-2 rounded-xl border px-3"><UserRound className="size-4 text-muted-foreground"/><input required value={name} onChange={e=>setName(e.target.value)} placeholder="اسمك" className="min-w-0 flex-1 bg-transparent py-3 text-sm outline-none"/></span></label>
          )}
          {!workspaceOnly && <label className="block"><span className="mb-1.5 block text-xs font-semibold">البريد الإلكتروني</span><span className="flex items-center gap-2 rounded-xl border px-3"><Mail className="size-4 text-muted-foreground"/><input required type="email" value={email} onChange={e=>setEmail(e.target.value)} placeholder="name@example.com" className="min-w-0 flex-1 bg-transparent py-3 text-sm outline-none"/></span></label>}
          {!workspaceOnly && <label className="block"><span className="mb-1.5 block text-xs font-semibold">كلمة المرور</span><span className="flex items-center gap-2 rounded-xl border px-3"><LockKeyhole className="size-4 text-muted-foreground"/><input required minLength={8} type="password" value={password} onChange={e=>setPassword(e.target.value)} placeholder="٨ أحرف على الأقل" className="min-w-0 flex-1 bg-transparent py-3 text-sm outline-none"/></span></label>}
          {(mode === "signup" || workspaceOnly) && <label className="block"><span className="mb-1.5 block text-xs font-semibold">اسم الشركة</span><span className="flex items-center gap-2 rounded-xl border px-3"><Building2 className="size-4 text-muted-foreground"/><input required minLength={2} value={companyName} onChange={e=>setCompanyName(e.target.value)} placeholder="اسم شركتك أو متجرك" className="min-w-0 flex-1 bg-transparent py-3 text-sm outline-none"/></span></label>}
          {error && <p role="alert" className="rounded-xl bg-destructive/10 px-3 py-2 text-xs text-destructive">{error}</p>}
          {notice && <p role="status" className="rounded-xl bg-success-soft px-3 py-2 text-xs leading-6 text-success">{notice}</p>}
          <button disabled={busy} className="w-full rounded-xl bg-primary px-4 py-3 text-sm font-bold text-primary-foreground disabled:opacity-60">{busy ? "جارٍ التنفيذ..." : workspaceOnly ? "إنشاء مساحة الشركة" : mode === "signup" ? "إنشاء الحساب" : "دخول"}</button>
        </form>
        {!user && <button onClick={()=>{setMode(mode==="signup"?"login":"signup");setError("");setNotice("");}} className="mt-4 w-full py-2 text-xs font-semibold text-primary">{mode==="signup"?"عندي حساب — تسجيل الدخول":"ما عندي حساب — إنشاء حساب جديد"}</button>}
        <p className="mt-5 text-center text-[11px] leading-5 text-muted-foreground">بياناتك محفوظة في قاعدة مستقلة. لا تشارك كلمة المرور مع أي شخص.</p>
      </section>
    </main>
  );
}

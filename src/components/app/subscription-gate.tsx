import { useEffect, useState, type ReactNode } from "react";
import { Link, useRouterState } from "@tanstack/react-router";
import { useAuth } from "@/lib/auth";
import { supabase } from "@/lib/supabase";

type GateState = "checking" | "allowed" | "blocked";

export function SubscriptionGate({ children }: { children: ReactNode }) {
  const { user, membership } = useAuth();
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  const [state, setState] = useState<GateState>("checking");

  useEffect(() => {
    let active = true;
    async function check() {
      if (!user || !membership) {
        if (active) setState("allowed");
        return;
      }
      if (active) setState("checking");
      const { data: admin } = await supabase
        .from("platform_admins")
        .select("user_id")
        .eq("user_id", user.id)
        .maybeSingle();
      if (!active) return;
      if (admin) {
        setState("allowed");
        return;
      }
      const { data: subscription, error } = await supabase
        .from("company_subscriptions")
        .select("status, ends_at, trial_ends_at")
        .eq("company_id", membership.companyId)
        .maybeSingle();
      if (!active) return;
      if (error || !subscription) {
        setState("blocked");
        return;
      }
      const now = Date.now();
      const trialValid = subscription.status === "trial" && !!subscription.trial_ends_at && new Date(subscription.trial_ends_at).getTime() > now;
      const paidValid = subscription.status === "active" && !!subscription.ends_at && new Date(subscription.ends_at).getTime() > now;
      setState(trialValid || paidValid ? "allowed" : "blocked");
    }
    void check();
    return () => { active = false; };
  }, [user?.id, membership?.companyId]);

  if (pathname === "/subscription" || pathname === "/platform-admin") return <>{children}</>;
  if (state === "checking") {
    return <div className="grid min-h-[100dvh] place-items-center px-4 pt-[calc(env(safe-area-inset-top)+0.75rem)] pb-[calc(env(safe-area-inset-bottom)+0.75rem)] text-sm text-muted-foreground">جارٍ التحقق من الاشتراك...</div>;
  }
  if (state === "blocked") {
    return (
      <main dir="rtl" className="grid min-h-[100dvh] place-items-center bg-background px-4 pt-[calc(env(safe-area-inset-top)+1rem)] pb-[calc(env(safe-area-inset-bottom)+1rem)]">
        <section className="w-full max-w-md max-h-[calc(100dvh-env(safe-area-inset-top)-env(safe-area-inset-bottom)-2rem)] overflow-y-auto overscroll-contain rounded-3xl border bg-card p-6 text-center shadow-card">
          <div className="mx-auto grid size-14 place-items-center rounded-2xl bg-warning-soft text-2xl">⌛</div>
          <h1 className="mt-4 text-xl font-bold">انتهت الفترة التجريبية أو الاشتراك</h1>
          <p className="mt-2 text-sm leading-7 text-muted-foreground">مساحة الشركة متوقفة مؤقتاً. افتح صفحة الاشتراك لمعرفة الحالة وإرسال طلب التجديد. لن يتم خصم أي مبلغ تلقائياً.</p>
          <Link to="/subscription" className="mt-5 inline-flex w-full items-center justify-center rounded-xl bg-primary px-4 py-3 text-sm font-bold text-primary-foreground">عرض الاشتراك وتجديده</Link>
        </section>
      </main>
    );
  }
  return <>{children}</>;
}

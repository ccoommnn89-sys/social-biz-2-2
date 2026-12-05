import { createFileRoute } from "@tanstack/react-router";
import { Package } from "lucide-react";

export const Route = createFileRoute("/debts")({
  head: () => ({ meta: [{ title: "الذمم | BIZORA" }] }),
  component: DebtsPage,
});

function DebtsPage() {
  return (
    <div className="space-y-6" dir="rtl">
      <div className="flex items-center gap-3">
        <div className="grid size-12 place-items-center rounded-2xl bg-primary/10 text-primary">
          <Package className="size-6" />
        </div>
        <div>
          <h1 className="text-2xl font-bold">الذمم</h1>
          <p className="mt-1 text-sm text-muted-foreground">متابعة المبالغ المستحقة للشركات والعملاء</p>
        </div>
      </div>
      <section className="rounded-2xl border border-dashed border-border bg-card p-6 text-center">
        <Package className="mx-auto size-9 text-muted-foreground" />
        <h2 className="mt-3 text-lg font-semibold">قسم الذمم قيد التجهيز</h2>
        <p className="mx-auto mt-2 max-w-md text-sm leading-7 text-muted-foreground">
          تم إنشاء صفحة الذمم وربطها بالتنقل. تسجيل المبالغ والمدفوعات وحساب الأرصدة يحتاج ربط قاعدة البيانات واختباره قبل تفعيل الاستخدام الفعلي.
        </p>
      </section>
    </div>
  );
}

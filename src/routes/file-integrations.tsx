import { createFileRoute } from "@tanstack/react-router";
import { useRole } from "@/lib/role";
import { Card, Page, PageHeader, Pill } from "@/components/app/ui";
import { FileSpreadsheet, FileText, HardDrive, ShieldCheck, Cloud } from "lucide-react";
import { pageHead } from "@/lib/seo";

export const Route = createFileRoute("/file-integrations")({
  head: () => pageHead("ربط الملفات", "إدارة ربط Excel وWord وGoogle Drive."),
  component: FileIntegrationsPage,
});

function FileIntegrationsPage() {
  const { role } = useRole();
  if (role !== "manager" && role !== "supervisor") {
    return <Page><PageHeader title="ربط الملفات" subtitle="هذه الصفحة متاحة للمدير والمشرف فقط." /><Card><p className="text-sm text-muted-foreground">لا تملك صلاحية إدارة ربط الملفات.</p></Card></Page>;
  }

  return (
    <Page>
      <PageHeader title="ربط الملفات" subtitle="اربط خدمات الملفات التي يستخدمها متجرك، والربط اختياري بالكامل." />
      <Card className="border-primary/20 bg-primary/[0.035]">
        <div className="flex items-start gap-3">
          <div className="grid size-11 shrink-0 place-items-center rounded-2xl bg-primary/10 text-primary"><ShieldCheck className="size-6" /></div>
          <div className="min-w-0">
            <p className="font-bold">التحكم بيد المدير والمشرف</p>
            <p className="mt-1 text-sm leading-6 text-muted-foreground">إذا ما تريد تربط أي حساب، اترك الإعدادات مثل ما هي. الطلبات تبقى داخل مدارك، وما تنتقل إلى Excel إلا بعد تأكيد الموظف تسليم الطلب واستلام المبلغ.</p>
          </div>
        </div>
      </Card>

      <div className="grid gap-4 md:grid-cols-2">
        <Card className="space-y-4">
          <div className="flex items-center justify-between gap-3">
            <div className="flex size-12 items-center justify-center rounded-2xl bg-emerald-500/10 text-emerald-600"><FileSpreadsheet className="size-7" /></div>
            <Pill tone="warning">غير مهيأ</Pill>
          </div>
          <div>
            <h2 className="text-lg font-extrabold">Microsoft Excel وWord</h2>
            <p className="mt-1 text-sm leading-6 text-muted-foreground">ربط حساب Microsoft واحد لاستخدام Excel لتصدير الطلبات المكتملة، وWord لإنشاء الفواتير والتقارير والمستندات.</p>
          </div>
          <div className="rounded-xl border bg-secondary/40 p-3 text-xs leading-6 text-muted-foreground">
            <p className="flex items-center gap-2 font-semibold text-foreground"><FileSpreadsheet className="size-4" /> Excel</p>
            <p>تصدير الطلبات التي تم تسليمها وتأكيد استلام قيمتها فقط.</p>
            <p className="mt-2 flex items-center gap-2 font-semibold text-foreground"><FileText className="size-4" /> Word</p>
            <p>إعداد مستندات المتجر وفواتيره وتقاريره.</p>
          </div>
          <button type="button" disabled className="w-full cursor-not-allowed rounded-xl bg-muted px-4 py-3 text-sm font-bold text-muted-foreground">الربط يتطلب إعداد حساب Microsoft للتطبيق</button>
        </Card>

        <Card className="space-y-4">
          <div className="flex items-center justify-between gap-3">
            <div className="flex size-12 items-center justify-center rounded-2xl bg-blue-500/10 text-blue-600"><HardDrive className="size-7" /></div>
            <Pill tone="warning">غير مهيأ</Pill>
          </div>
          <div>
            <h2 className="text-lg font-extrabold">Google Drive</h2>
            <p className="mt-1 text-sm leading-6 text-muted-foreground">حفظ ملفات المتجر ومستنداته على مساحة Google Drive الخاصة بالمدير، مع إمكانية تنظيمها لاحقاً حسب نوع الملف.</p>
          </div>
          <div className="rounded-xl border bg-secondary/40 p-3 text-xs leading-6 text-muted-foreground">
            <p className="flex items-center gap-2 font-semibold text-foreground"><Cloud className="size-4" /> مساحة ملفات المتجر</p>
            <p>يكون حساب Google مستقلاً عن حساب Microsoft، ويمكن تركه غير مرتبط.</p>
          </div>
          <button type="button" disabled className="w-full cursor-not-allowed rounded-xl bg-muted px-4 py-3 text-sm font-bold text-muted-foreground">الربط يتطلب إعداد Google OAuth للتطبيق</button>
        </Card>
      </div>

      <Card>
        <p className="font-bold">ملاحظة حول حالة الربط</p>
        <p className="mt-1 text-sm leading-6 text-muted-foreground">هذه واجهة إعداد أولية. الاتصال الخارجي لم يُفعّل بعد؛ نحتاج تسجيل مدارك كتطبيق لدى Microsoft وGoogle وإعداد مفاتيح OAuth الآمنة على الخادم. لن نطلب منك كلمة مرور حسابك، ولن نعرض أي خدمة على أنها متصلة قبل نجاح تسجيل الدخول والاختبار.</p>
      </Card>
    </Page>
  );
}

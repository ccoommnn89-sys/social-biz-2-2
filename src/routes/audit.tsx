import { createFileRoute } from "@tanstack/react-router";
import { Card, DemoNotice, Page, PageHeader, Pill } from "@/components/app/ui";
import { auditLog } from "@/lib/demo-data";
import { useRole } from "@/lib/role";
import { pageHead } from "@/lib/seo";

export const Route = createFileRoute("/audit")({
  head: () => pageHead("سجل المراقبة", "إشراف المدير وسجل كل إجراء قام به الفريق (عرض تجريبي)."),
  component: AuditPage,
});

function AuditPage() {
  const { role } = useRole();
  if (role === "agent") {
    return (
      <Page>
        <PageHeader title="سجل المراقبة" subtitle="متاح للمدير والمشرف فقط" />
        <Card><p className="text-sm text-muted-foreground">هذه الصفحة غير متاحة لدور موظف الخدمة. بدّل الدور من الأعلى لعرضها (محاكاة صلاحيات فقط).</p></Card>
      </Page>
    );
  }
  return (
    <Page>
      <PageHeader title="سجل المراقبة" subtitle="كل إجراء للفريق والمساعد الذكي بترتيب زمني" />
      <Card className="p-0 sm:p-0">
        <ul className="divide-y">
          {auditLog.map((e, i) => (
            <li key={i} className="grid grid-cols-[minmax(0,1fr)_auto] gap-3 px-4 py-3.5 sm:px-5">
              <div className="min-w-0">
                <p className="text-sm"><span className="font-semibold">{e.who}</span> <span className="text-muted-foreground">— {e.action}</span></p>
                <p className="mt-0.5 truncate text-xs text-muted-foreground">{e.target}</p>
              </div>
              <div className="flex flex-col items-end gap-1">
                <Pill tone={e.role === "مدير" ? "primary" : e.role === "نظام" ? "muted" : "success"}>{e.role}</Pill>
                <span className="text-[11px] text-muted-foreground">{e.time}</span>
              </div>
            </li>
          ))}
        </ul>
      </Card>
      <DemoNotice>السجل يعرض أحداثاً تجريبية ولا يسجّل أي نشاط حقيقي.</DemoNotice>
    </Page>
  );
}
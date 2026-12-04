import { createFileRoute } from "@tanstack/react-router";
import { Card, DemoNotice, Page, PageHeader, Pill, SectionTitle } from "@/components/app/ui";
import { roleLabels, useRole, type Role } from "@/lib/role";
import { pageHead } from "@/lib/seo";

export const Route = createFileRoute("/settings")({
  head: () => pageHead("الإعدادات", "إعدادات مساحة العمل والأدوار والصلاحيات (عرض تجريبي)."),
  component: SettingsPage,
});

const perms: [string, Record<Role, boolean>][] = [
  ["الرد على المحادثات", { manager: true, supervisor: true, agent: true }],
  ["إسناد المحادثات للموظفين", { manager: true, supervisor: true, agent: false }],
  ["إدارة الورديات", { manager: true, supervisor: true, agent: false }],
  ["مراجعة التعليقات وإخفاؤها", { manager: true, supervisor: true, agent: false }],
  ["عرض سجل المراقبة", { manager: true, supervisor: true, agent: false }],
  ["إضافة شركات وتعديل الأسعار", { manager: true, supervisor: false, agent: false }],
  ["إدارة الربط مع المنصات", { manager: true, supervisor: false, agent: false }],
];

function SettingsPage() {
  const { role } = useRole();
  const toggles = ["تفعيل المساعد الذكي للرد الأول", "تنبيه المشرف عند الشكاوى", "إغلاق المحادثات الخاملة بعد ٢٤ ساعة"];
  return (
    <Page>
      <PageHeader title="الإعدادات" subtitle={`الدور الحالي: ${roleLabels[role]}`} />
      <section>
        <SectionTitle title="الأدوار والصلاحيات" hint="محاكاة فقط" />
        <Card className="overflow-x-auto p-0 sm:p-0">
          <table className="w-full min-w-[480px] text-sm">
            <thead><tr className="border-b text-xs text-muted-foreground"><th className="px-4 py-3 text-start font-medium">الصلاحية</th>{(Object.keys(roleLabels) as Role[]).map((r) => <th key={r} className={`px-3 py-3 font-medium ${r === role ? "text-primary" : ""}`}>{roleLabels[r]}</th>)}</tr></thead>
            <tbody className="divide-y">
              {perms.map(([label, m]) => (
                <tr key={label}><td className="px-4 py-3">{label}</td>{(Object.keys(roleLabels) as Role[]).map((r) => <td key={r} className="px-3 py-3 text-center">{m[r] ? <Pill tone="success">✓</Pill> : <Pill tone="muted">—</Pill>}</td>)}</tr>
              ))}
            </tbody>
          </table>
        </Card>
      </section>
      <section>
        <SectionTitle title="تفضيلات مساحة العمل" />
        <Card className="divide-y p-0 sm:p-0">
          {toggles.map((t, i) => (
            <div key={t} className="flex items-center justify-between gap-3 px-4 py-3.5">
              <span className="min-w-0 text-sm">{t}</span>
              <span className={`relative h-6 w-11 shrink-0 rounded-full ${i !== 2 ? "bg-primary" : "bg-muted"}`}><span className={`absolute top-0.5 size-5 rounded-full bg-card shadow-card ${i !== 2 ? "start-0.5" : "end-0.5"}`} /></span>
            </div>
          ))}
        </Card>
      </section>
      <DemoNotice>الإعدادات لا تُحفظ. لا يوجد تسجيل دخول أو صلاحيات حقيقية بعد.</DemoNotice>
    </Page>
  );
}
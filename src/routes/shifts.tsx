import { createFileRoute } from "@tanstack/react-router";
import { Card, DemoButton, DemoNotice, Page, PageHeader, Pill, SectionTitle } from "@/components/app/ui";
import { staff } from "@/lib/demo-data";
import { useRole } from "@/lib/role";
import { pageHead } from "@/lib/seo";

export const Route = createFileRoute("/shifts")({
  head: () => pageHead("الورديات والتوزيع", "ورديات الموظفين وتوزيع المحادثات عليهم (عرض تجريبي)."),
  component: ShiftsPage,
});

const statusTone = { online: ["متصل", "success"], break: ["استراحة", "warning"], offline: ["خارج الوردية", "muted"] } as const;
const days = ["السبت", "الأحد", "الاثنين", "الثلاثاء", "الأربعاء", "الخميس", "الجمعة"];

function ShiftsPage() {
  const { role } = useRole();
  return (
    <Page>
      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-end gap-3">
        <PageHeader title="الورديات والتوزيع" subtitle="من يعمل الآن، وكم محادثة لدى كل موظف" />
        {role !== "agent" && <DemoButton variant="solid">＋ وردية جديدة</DemoButton>}
      </div>
      <section>
        <SectionTitle title="فريق اليوم" hint={role === "agent" ? "عرض فقط" : "يمكنك إعادة التوزيع"} />
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {staff.map((s) => {
            const [label, tone] = statusTone[s.status as keyof typeof statusTone];
            return (
              <Card key={s.name}>
                <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-2">
                  <div className="min-w-0">
                    <p className="truncate font-semibold">{s.name}</p>
                    <p className="truncate text-xs text-muted-foreground">{s.role} · {s.company}</p>
                  </div>
                  <Pill tone={tone}>{label}</Pill>
                </div>
                <p className="mt-3 text-xs text-muted-foreground">{s.shift}</p>
                <div className="mt-3 h-2 rounded-full bg-muted"><div className="h-2 rounded-full bg-primary" style={{ width: `${Math.min(100, s.load * 12)}%` }} /></div>
                <p className="mt-1.5 text-[11px] text-muted-foreground">{s.load} محادثات مُسندة</p>
              </Card>
            );
          })}
        </div>
      </section>
      <section>
        <SectionTitle title="جدول الأسبوع" />
        <Card className="overflow-x-auto p-0 sm:p-0">
          <table className="w-full min-w-[640px] text-xs">
            <thead><tr className="border-b text-muted-foreground"><th className="px-4 py-3 text-start font-medium">الموظف</th>{days.map((d) => <th key={d} className="px-2 py-3 font-medium">{d}</th>)}</tr></thead>
            <tbody className="divide-y">
              {staff.map((s, i) => (
                <tr key={s.name}>
                  <td className="px-4 py-3 font-semibold">{s.name}</td>
                  {days.map((d, j) => {
                    const off = (i + j) % 6 === 0;
                    return <td key={d} className="px-2 py-3 text-center"><Pill tone={off ? "muted" : s.shift.startsWith("صباحي") ? "primary" : "success"}>{off ? "عطلة" : s.shift.split(" ")[0]}</Pill></td>;
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      </section>
      <DemoNotice>الورديات والتوزيع هنا للعرض فقط ولا تُحفظ أو تُطبّق على أي نظام حقيقي.</DemoNotice>
    </Page>
  );
}
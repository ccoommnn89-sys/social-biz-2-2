import { createFileRoute } from "@tanstack/react-router";
import { Card, DemoNotice, Page, PageHeader, SectionTitle, Stat } from "@/components/app/ui";
import { platformLabels, type Platform } from "@/lib/demo-data";
import { pageHead } from "@/lib/seo";

export const Route = createFileRoute("/reports")({
  head: () => pageHead("التقارير", "أداء خدمة العملاء والمبيعات حسب المنصة والموظف (عرض تجريبي)."),
  component: ReportsPage,
});

const byPlatform: [Platform, number, string][] = [["instagram", 412, "bg-ig"], ["whatsapp", 356, "bg-wa"], ["facebook", 198, "bg-fb"], ["tiktok", 141, "bg-tt"]];
const week = [42, 55, 48, 70, 64, 82, 58];
const days = ["سبت", "أحد", "اثنين", "ثلاثاء", "أربعاء", "خميس", "جمعة"];

function ReportsPage() {
  const max = Math.max(...byPlatform.map((b) => b[1]));
  return (
    <Page>
      <PageHeader title="التقارير" subtitle="آخر ٧ أيام — أرقام تجريبية" />
      <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        <Stat label="إجمالي المحادثات" value="١,١٠٧" note="+١٢٪ عن الأسبوع الماضي" />
        <Stat label="طلبات مبيعات" value={164} note="معدل تحويل ١٥٪" />
        <Stat label="متوسط أول رد" value="١:٢٠ د" note="ضمن الهدف" />
        <Stat label="تعليقات تمت مراجعتها" value={89} note="١٢ مخفية" />
      </div>
      <div className="grid gap-6 lg:grid-cols-2">
        <section>
          <SectionTitle title="المحادثات حسب المنصة" />
          <Card className="space-y-4">
            {byPlatform.map(([p, n, c]) => (
              <div key={p}>
                <div className="flex justify-between text-xs"><span dir="ltr">{platformLabels[p]}</span><span className="font-semibold">{n}</span></div>
                <div className="mt-1.5 h-2.5 rounded-full bg-muted"><div className={`h-2.5 rounded-full ${c}`} style={{ width: `${(n / max) * 100}%` }} /></div>
              </div>
            ))}
          </Card>
        </section>
        <section>
          <SectionTitle title="المحادثات اليومية" />
          <Card>
            <div className="flex h-44 items-end gap-2">
              {week.map((v, i) => (
                <div key={i} className="flex flex-1 flex-col items-center gap-1.5">
                  <div className="w-full rounded-t-lg bg-primary/80" style={{ height: `${v * 1.8}px` }} />
                  <span className="text-[10px] text-muted-foreground">{days[i]}</span>
                </div>
              ))}
            </div>
          </Card>
        </section>
      </div>
      <DemoNotice />
    </Page>
  );
}
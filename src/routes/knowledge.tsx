import { createFileRoute } from "@tanstack/react-router";
import { Card, DemoButton, DemoNotice, Page, PageHeader, Pill, SectionTitle } from "@/components/app/ui";
import { faqs, products } from "@/lib/demo-data";
import { pageHead } from "@/lib/seo";

export const Route = createFileRoute("/knowledge")({
  head: () => pageHead("المنتجات والأسعار والأسئلة", "قاعدة المعرفة التي يعتمد عليها الفريق والمساعد الذكي (عرض تجريبي)."),
  component: KnowledgePage,
});

function KnowledgePage() {
  return (
    <Page>
      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-end gap-3">
        <PageHeader title="المنتجات والأسعار والأسئلة" subtitle="المعلومات التي يستخدمها الفريق والمساعد للرد على العملاء" />
        <DemoButton variant="solid">＋ إضافة</DemoButton>
      </div>
      <section>
        <SectionTitle title="المنتجات والأسعار" />
        <Card className="overflow-x-auto p-0 sm:p-0">
          <table className="w-full min-w-[520px] text-sm">
            <thead><tr className="border-b text-xs text-muted-foreground"><th className="px-4 py-3 text-start font-medium">المنتج</th><th className="px-4 py-3 text-start font-medium">الشركة</th><th className="px-4 py-3 text-start font-medium">السعر</th><th className="px-4 py-3 text-start font-medium">الحالة</th></tr></thead>
            <tbody className="divide-y">
              {products.map((p) => (
                <tr key={p.name}>
                  <td className="px-4 py-3 font-semibold">{p.name}</td>
                  <td className="px-4 py-3 text-muted-foreground">{p.company}</td>
                  <td className="px-4 py-3">{p.price}</td>
                  <td className="px-4 py-3"><Pill tone={p.stock === "نفد" ? "danger" : p.stock === "خدمة" ? "primary" : "success"}>{p.stock}</Pill></td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      </section>
      <section>
        <SectionTitle title="الأسئلة الشائعة" />
        <div className="grid gap-3 md:grid-cols-2">
          {faqs.map((f) => (
            <Card key={f.q}>
              <p className="font-semibold">{f.q}</p>
              <p className="mt-1.5 text-sm text-muted-foreground">{f.a}</p>
              <p className="mt-3 text-[11px] text-primary">{f.company}</p>
            </Card>
          ))}
        </div>
      </section>
      <DemoNotice>المنتجات والأسعار أمثلة وهمية وغير محفوظة.</DemoNotice>
    </Page>
  );
}
import { createFileRoute } from "@tanstack/react-router";
import { Bot, User } from "lucide-react";
import { Card, DemoButton, DemoNotice, Page, PageHeader, PlatformBadge, Pill, SectionTitle, Stat } from "@/components/app/ui";
import { conversations } from "@/lib/demo-data";
import { pageHead } from "@/lib/seo";

export const Route = createFileRoute("/handoff")({
  head: () => pageHead("تحويل المساعد الذكي", "متى يسلّم المساعد الذكي المحادثة لموظف بشري (عرض تجريبي)."),
  component: HandoffPage,
});

const rules = [
  ["شكوى أو كلمة غضب", "تحويل فوري للمشرف"],
  ["طلب حجز أو دفع", "تحويل لموظف الوردية"],
  ["سؤال غير موجود في قاعدة المعرفة", "تحويل بعد محاولة واحدة"],
  ["العميل طلب التحدث مع إنسان", "تحويل فوري"],
];

function HandoffPage() {
  const queue = conversations.filter((c) => c.status === "waiting" || c.status === "ai");
  return (
    <Page>
      <PageHeader title="تحويل المساعد الذكي" subtitle="المساعد يرد أولاً، ثم يسلّم المحادثة للموظف حسب القواعد" />
      <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        <Stat label="ردود المساعد اليوم" value={214} note="تجريبي" />
        <Stat label="تحويلات لموظف" value={37} note="١٧٪ من المحادثات" />
        <Stat label="متوسط زمن الاستلام" value="٣:٤٠ د" note="هدف أقل من ٥ د" />
        <Stat label="رضا العملاء" value="٩٢٪" note="تقييم تجريبي" />
      </div>
      <div className="grid gap-6 lg:grid-cols-2">
        <section>
          <SectionTitle title="قائمة التحويل" hint="بانتظار موظف" />
          <Card className="p-0 sm:p-0">
            <ul className="divide-y">
              {queue.map((c) => (
                <li key={c.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 px-4 py-3">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2"><p className="truncate text-sm font-semibold">{c.customer}</p><PlatformBadge p={c.platform} /></div>
                    <p className="mt-0.5 flex items-center gap-1 truncate text-xs text-muted-foreground">
                      {c.status === "waiting" ? <User className="size-3 shrink-0" /> : <Bot className="size-3 shrink-0" />}{c.preview}
                    </p>
                  </div>
                  {c.status === "waiting" ? <DemoButton variant="solid">استلام</DemoButton> : <Pill>يرد المساعد</Pill>}
                </li>
              ))}
            </ul>
          </Card>
        </section>
        <section>
          <SectionTitle title="قواعد التحويل" hint="يحددها المدير" />
          <Card className="p-0 sm:p-0">
            <ul className="divide-y">
              {rules.map(([when, then]) => (
                <li key={when} className="px-4 py-3">
                  <p className="text-sm font-semibold">{when}</p>
                  <p className="mt-0.5 text-xs text-muted-foreground">← {then}</p>
                </li>
              ))}
            </ul>
          </Card>
        </section>
      </div>
      <DemoNotice>المساعد الذكي في هذه النسخة غير مفعّل: الردود المعروضة نصوص تجريبية مكتوبة مسبقاً وليست ردوداً من ذكاء اصطناعي حقيقي.</DemoNotice>
    </Page>
  );
}
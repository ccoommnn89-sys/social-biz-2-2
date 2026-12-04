import { createFileRoute } from "@tanstack/react-router";
import { Card, DemoButton, DemoNotice, Page, PageHeader, PlatformBadge, Pill } from "@/components/app/ui";
import { comments } from "@/lib/demo-data";
import { pageHead } from "@/lib/seo";

export const Route = createFileRoute("/moderation")({
  head: () => pageHead("مراجعة التعليقات", "قائمة مراجعة تعليقات المنشورات قبل الرد أو الإخفاء (عرض تجريبي)."),
  component: ModerationPage,
});

const flagTone = { "سلبي": "warning", "سبام": "muted", "إيجابي": "success", "مسيء": "danger" } as const;

function ModerationPage() {
  return (
    <Page>
      <PageHeader title="مراجعة التعليقات" subtitle="تعليقات مصنّفة بانتظار قرار الفريق" />
      <div className="grid gap-3 md:grid-cols-2">
        {comments.map((c) => (
          <Card key={c.id}>
            <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2">
              <div className="flex min-w-0 items-center gap-2"><span dir="ltr" className="truncate text-sm font-semibold">{c.user}</span><PlatformBadge p={c.platform} /></div>
              <Pill tone={flagTone[c.flag as keyof typeof flagTone]}>{c.flag}</Pill>
            </div>
            <p className="mt-3 text-sm">{c.text}</p>
            <p className="mt-2 truncate text-xs text-muted-foreground">{c.company} · منشور: {c.post}</p>
            <div className="mt-4 flex flex-wrap gap-2">
              <DemoButton variant="solid">رد</DemoButton>
              <DemoButton>إخفاء</DemoButton>
              <DemoButton>موافقة</DemoButton>
              <DemoButton>تصعيد للمشرف</DemoButton>
            </div>
          </Card>
        ))}
      </div>
      <DemoNotice>أزرار الإشراف غير مفعّلة: لا يتم إخفاء أو حذف أو الرد على أي تعليق حقيقي.</DemoNotice>
    </Page>
  );
}
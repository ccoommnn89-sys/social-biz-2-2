import { createFileRoute } from "@tanstack/react-router";
import { Card, DemoNotice, Page, PageHeader, PlatformBadge, Pill } from "@/components/app/ui";
import type { Platform } from "@/lib/demo-data";
import { pageHead } from "@/lib/seo";

export const Route = createFileRoute("/integrations")({
  head: () => pageHead("الربط مع المنصات", "حالة الربط مع Instagram وFacebook وWhatsApp وTikTok — غير مرتبط حالياً."),
  component: IntegrationsPage,
});

const items: [Platform, string][] = [
  ["instagram", "رسائل مباشرة وتعليقات المنشورات"],
  ["facebook", "رسائل Messenger وتعليقات الصفحة"],
  ["whatsapp", "محادثات WhatsApp Business"],
  ["tiktok", "تعليقات الفيديوهات والرسائل"],
];

function IntegrationsPage() {
  return (
    <Page>
      <PageHeader title="الربط مع المنصات" subtitle="لا توجد أي منصة مرتبطة في هذه النسخة التجريبية" />
      <div className="grid gap-4 sm:grid-cols-2">
        {items.map(([p, desc]) => (
          <Card key={p}>
            <div className="flex items-center justify-between gap-2"><PlatformBadge p={p} /><Pill tone="danger">غير مرتبط</Pill></div>
            <p className="mt-3 text-sm text-muted-foreground">{desc}</p>
            <button disabled className="mt-4 w-full cursor-not-allowed rounded-xl bg-muted px-3 py-2.5 text-xs font-semibold text-muted-foreground">الربط غير متاح بعد (عرض تجريبي)</button>
          </Card>
        ))}
      </div>
      <DemoNotice>لن نطلب منك أبداً كلمة مرور حسابات التواصل. الربط الحقيقي سيتم لاحقاً عبر تسجيل الدخول الرسمي لكل منصة.</DemoNotice>
    </Page>
  );
}
import { createFileRoute, Link } from "@tanstack/react-router";
import { Card, DemoNotice, Hero, Page, PageHeader, PlatformBadge, Pill, SectionTitle, Stat } from "@/components/app/ui";
import { conversations, statusLabels } from "@/lib/demo-data";
import { roleLabels, useRole } from "@/lib/role";
import { pageHead } from "@/lib/seo";

export const Route = createFileRoute("/")({
  head: () => pageHead("لوحة التحكم", "نظرة عامة على خدمة العملاء والمبيعات عبر السوشيال ميديا لكل الشركات."),
  component: Dashboard,
});

const toneFor = { ai: "primary", human: "success", waiting: "warning", closed: "muted" } as const;

function Dashboard() {
  const { role } = useRole();
  return (
    <Page>
      <PageHeader title="لوحة التحكم 👋" subtitle={`أنت تتصفح كـ ${roleLabels[role]} — كل محادثات شركاتك من مكان واحد`} />
      <Hero kicker="مساحة خدمة العملاء الموحّدة" title="ردّ على عملائك وبِع أكثر باحتراف" text="صندوق رسائل واحد لـ Instagram وFacebook وWhatsApp وTikTok، مع مساعد ذكي وتحويل للموظفين." />
      <section>
        <SectionTitle title="نظرة عامة" hint="بيانات تجريبية" />
        <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
          <Stat label="محادثات مفتوحة" value={58} note="عبر ٤ شركات" />
          <Stat label="يتولاها المساعد الذكي" value={31} note="٥٣٪ من المحادثات" />
          <Stat label="بانتظار موظف" value={7} note="متوسط الانتظار ٤ د" />
          <Stat label="موظفون في الوردية" value={3} note="من أصل ٥ موظفين" />
        </div>
      </section>
      <div className="grid gap-6 lg:grid-cols-5">
        <section className="lg:col-span-3">
          <SectionTitle title="آخر المحادثات" hint="صندوق الرسائل" />
          <Card className="p-0 sm:p-0">
            <ul className="divide-y">
              {conversations.slice(0, 5).map((c) => (
                <li key={c.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 px-4 py-3 sm:px-5">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <p className="truncate text-sm font-semibold">{c.customer}</p>
                      <PlatformBadge p={c.platform} />
                    </div>
                    <p className="mt-0.5 truncate text-xs text-muted-foreground">{c.company} · {c.preview}</p>
                  </div>
                  <Pill tone={toneFor[c.status]}>{statusLabels[c.status]}</Pill>
                </li>
              ))}
            </ul>
          </Card>
        </section>
        <section className="lg:col-span-2">
          <SectionTitle title="اختصارات سريعة" />
          <Card className="p-0 sm:p-0">
            <ul className="divide-y">
              {([
                ["/inbox", "فتح صندوق الرسائل", "فتح"],
                ["/handoff", "طلبات التحويل لموظف", "مراجعة"],
                ["/moderation", "تعليقات بانتظار المراجعة", "مراجعة"],
                ["/shifts", "توزيع الورديات", "إدارة"],
              ] as const).map(([to, label, cta]) => (
                <li key={to} className="flex items-center justify-between gap-3 px-4 py-3.5 sm:px-5">
                  <span className="min-w-0 truncate text-sm font-semibold">{label}</span>
                  <Link to={to} className="rounded-xl bg-secondary px-3.5 py-2 text-xs font-semibold text-secondary-foreground hover:bg-accent">{cta}</Link>
                </li>
              ))}
            </ul>
          </Card>
        </section>
      </div>
      <DemoNotice />
    </Page>
  );
}
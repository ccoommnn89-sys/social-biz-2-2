import { createFileRoute } from "@tanstack/react-router";
import { Card, DemoButton, DemoNotice, Page, PageHeader, PlatformBadge } from "@/components/app/ui";
import { companies } from "@/lib/demo-data";
import { useRole } from "@/lib/role";
import { pageHead } from "@/lib/seo";

export const Route = createFileRoute("/companies")({
  head: () => pageHead("مساحات الشركات", "مساحة عمل مستقلة لكل شركة بفريقها وحساباتها (عرض تجريبي)."),
  component: CompaniesPage,
});

function CompaniesPage() {
  const { role } = useRole();
  return (
    <Page>
      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-end gap-3">
        <PageHeader title="مساحات الشركات" subtitle="كل شركة لها فريقها وحساباتها ومعرفتها الخاصة" />
        {role === "manager" && <DemoButton variant="solid">＋ شركة جديدة</DemoButton>}
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        {companies.map((c) => (
          <Card key={c.id}>
            <div className="flex items-center gap-3">
              <div className="bg-hero grid size-11 shrink-0 place-items-center rounded-xl font-bold text-primary-foreground">{c.name.split(" ").at(-1)?.[0] ?? "؟"}</div>
              <div className="min-w-0"><p className="truncate font-semibold">{c.name}</p><p className="text-xs text-muted-foreground">{c.type}</p></div>
            </div>
            <div className="mt-4 flex flex-wrap gap-1.5">{c.platforms.map((p) => <PlatformBadge key={p} p={p} />)}</div>
            <div className="mt-4 grid grid-cols-2 gap-3 border-t pt-3 text-center">
              <div><p className="text-lg font-bold">{c.open}</p><p className="text-[11px] text-muted-foreground">محادثة مفتوحة</p></div>
              <div><p className="text-lg font-bold">{c.agents}</p><p className="text-[11px] text-muted-foreground">موظفين</p></div>
            </div>
          </Card>
        ))}
      </div>
      <DemoNotice>الشركات المعروضة أمثلة وهمية.</DemoNotice>
    </Page>
  );
}
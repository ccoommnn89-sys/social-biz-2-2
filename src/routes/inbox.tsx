import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { ArrowRight, Send } from "lucide-react";
import { Card, DemoButton, Page, PageHeader, PlatformBadge, Pill } from "@/components/app/ui";
import { conversations, platformLabels, statusLabels, type Platform } from "@/lib/demo-data";
import { useRole } from "@/lib/role";
import { pageHead } from "@/lib/seo";

export const Route = createFileRoute("/inbox")({
  head: () => pageHead("صندوق الرسائل الموحّد", "محادثات Instagram وFacebook وWhatsApp وTikTok في صندوق واحد (عرض تجريبي)."),
  component: InboxPage,
});

const toneFor = { ai: "primary", human: "success", waiting: "warning", closed: "muted" } as const;
const filters: ("all" | Platform)[] = ["all", "instagram", "facebook", "whatsapp", "tiktok"];

function InboxPage() {
  const { role } = useRole();
  const [filter, setFilter] = useState<"all" | Platform>("all");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const list = conversations.filter((c) => filter === "all" || c.platform === filter);
  const selected = conversations.find((c) => c.id === selectedId);

  return (
    <Page>
      <PageHeader title="صندوق الرسائل الموحّد" subtitle="كل رسائل المنصات الأربع مع اسم الشركة والمنصة — بيانات تجريبية غير مرتبطة" />
      <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 sm:mx-0 sm:px-0">
        {filters.map((f) => (
          <button key={f} onClick={() => setFilter(f)}
            className={`shrink-0 rounded-full px-3.5 py-1.5 text-xs font-semibold ${filter === f ? "bg-primary text-primary-foreground" : "bg-card text-muted-foreground border"}`}>
            {f === "all" ? "الكل" : platformLabels[f]}
          </button>
        ))}
      </div>
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[340px_minmax(0,1fr)]">
        <Card className={`p-0 sm:p-0 ${selected ? "hidden lg:block" : ""}`}>
          <ul className="divide-y">
            {list.map((c) => (
              <li key={c.id}>
                <button onClick={() => setSelectedId(c.id)} className={`w-full px-4 py-3 text-start hover:bg-muted/60 ${c.id === selectedId ? "bg-secondary/70" : ""}`}>
                  <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2">
                    <div className="flex min-w-0 items-center gap-2">
                      <p className="truncate text-sm font-semibold">{c.customer}</p>
                      <PlatformBadge p={c.platform} />
                    </div>
                    <span className="text-[11px] text-muted-foreground">{c.time}</span>
                  </div>
                  <p className="mt-1 truncate text-xs text-muted-foreground">{c.preview}</p>
                  <div className="mt-2 flex items-center gap-2">
                    <Pill tone={toneFor[c.status]}>{statusLabels[c.status]}</Pill>
                    <span className="truncate text-[11px] text-muted-foreground">{c.company}</span>
                    {c.unread > 0 && <span className="ms-auto grid size-5 place-items-center rounded-full bg-primary text-[10px] text-primary-foreground">{c.unread}</span>}
                  </div>
                </button>
              </li>
            ))}
          </ul>
        </Card>
        <Card className={`flex min-h-[460px] flex-col p-0 sm:p-0 ${selected ? "" : "hidden lg:flex"}`}>
          {selected ? (
            <>
              <div className="flex items-center gap-3 border-b px-4 py-3">
                <button aria-label="رجوع" onClick={() => setSelectedId(null)} className="rounded-lg p-1.5 hover:bg-muted lg:hidden"><ArrowRight className="size-4" /></button>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2"><p className="truncate font-semibold">{selected.customer}</p><PlatformBadge p={selected.platform} /></div>
                  <p className="truncate text-xs text-muted-foreground">{selected.company} · المسؤول: {selected.assignee}</p>
                </div>
                {role !== "agent" ? <DemoButton>إسناد لموظف</DemoButton> : <DemoButton>استلام المحادثة</DemoButton>}
              </div>
              <div className="flex-1 space-y-3 overflow-y-auto bg-muted/40 p-4">
                {selected.messages.map((m, i) =>
                  m.from === "system" ? (
                    <p key={i} className="mx-auto max-w-sm rounded-full bg-warning-soft px-3 py-1 text-center text-[11px] text-warning">{m.text}</p>
                  ) : (
                    <div key={i} className={`flex ${m.from === "customer" ? "justify-start" : "justify-end"}`}>
                      <div className={`max-w-[80%] rounded-2xl px-3.5 py-2 text-sm ${m.from === "customer" ? "bg-card border" : m.from === "ai" ? "bg-secondary text-secondary-foreground" : "bg-primary text-primary-foreground"}`}>
                        <p className="mb-0.5 text-[10px] opacity-70">{m.from === "customer" ? "العميل" : m.from === "ai" ? "المساعد الذكي (تجريبي)" : "موظف"}</p>
                        {m.text}
                      </div>
                    </div>
                  ),
                )}
              </div>
              <div className="border-t p-3">
                <div className="flex items-center gap-2 rounded-xl border bg-background px-3 py-2">
                  <input disabled placeholder="الإرسال غير مفعّل — عرض تجريبي" className="min-w-0 flex-1 bg-transparent text-base outline-hidden sm:text-sm" />
                  <Send className="size-4 shrink-0 text-muted-foreground" />
                </div>
              </div>
            </>
          ) : (
            <div className="grid flex-1 place-items-center p-8 text-center text-sm text-muted-foreground">اختر محادثة لعرضها</div>
          )}
        </Card>
      </div>
    </Page>
  );
}
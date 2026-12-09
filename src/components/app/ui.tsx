import type { ReactNode } from "react";
import { Sparkles, ArrowUpLeft } from "lucide-react";
import { platformLabels, type Platform } from "@/lib/demo-data";

export function PageHeader({ title, subtitle }: { title: string; subtitle: string }) {
  return (
    <div className="min-w-0">
      <h1 className="madarik-page-title min-w-0 font-bold">{title}</h1>
      <p className="mt-1 text-[length:var(--madarik-text-sm)] text-muted-foreground">{subtitle}</p>
    </div>
  );
}

export function Hero({ kicker, title, text }: { kicker: string; title: string; text: string }) {
  return (
    <section className="madarik-hero relative isolate overflow-hidden rounded-3xl border border-border bg-card px-5 py-6 shadow-card sm:px-8 sm:py-7">
      <div aria-hidden="true" className="absolute inset-y-0 end-0 w-1.5 bg-primary" />
      <div aria-hidden="true" className="pointer-events-none absolute -end-10 -top-16 size-48 rounded-full bg-primary/10 blur-2xl" />
      <div className="relative flex items-start gap-4">
        <div className="madarik-icon-tile grid shrink-0 place-items-center rounded-2xl bg-primary/10 text-primary ring-1 ring-primary/15">
          <Sparkles className="size-6" strokeWidth={1.8} />
        </div>
        <div className="min-w-0 flex-1">
          <p className="text-xs font-bold text-primary sm:text-sm">{kicker}</p>
          <h2 className="madarik-page-title mt-2 font-extrabold leading-relaxed text-foreground">{title}</h2>
          <p className="mt-2 max-w-2xl text-sm leading-6 text-muted-foreground">{text}</p>
        </div>
        <ArrowUpLeft aria-hidden="true" className="mt-1 hidden size-5 shrink-0 text-emerald-700 sm:block" />
      </div>
    </section>
  );
}

export function Card({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <div className={`madarik-card rounded-2xl border bg-card shadow-card ${className}`}>{children}</div>;
}

export function SectionTitle({ title, hint }: { title: string; hint?: string }) {
  return (
    <div className="mb-3 flex items-end justify-between gap-3">
      <h2 className="madarik-section-heading font-bold">{title}</h2>
      {hint && <span className="text-xs text-muted-foreground">{hint}</span>}
    </div>
  );
}

export function Stat({ label, value, note }: { label: string; value: string | number; note: string }) {
  return (
    <Card>
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className="madarik-stat-value mt-2 font-bold">{value}</p>
      <p className="mt-1 text-xs text-success">{note}</p>
    </Card>
  );
}

const platformStyles: Record<Platform, string> = {
  instagram: "bg-ig/10 text-ig",
  facebook: "bg-fb/10 text-fb",
  whatsapp: "bg-wa/10 text-wa",
  tiktok: "bg-tt/10 text-tt",
};

function PlatformIcon({ p }: { p: Platform }) {
  const common = { viewBox: "0 0 24 24", className: "size-4 shrink-0", "aria-hidden": true as const };
  if (p === "instagram") return <svg {...common} fill="none" stroke="currentColor" strokeWidth="2"><rect x="3" y="3" width="18" height="18" rx="5"/><circle cx="12" cy="12" r="4"/><circle cx="17.5" cy="6.5" r="1" fill="currentColor" stroke="none"/></svg>;
  if (p === "facebook") return <svg {...common} viewBox="0 0 24 24"><path fill="currentColor" d="M13.4 21v-8h2.7l.4-3.1h-3.1v-2c0-.9.3-1.5 1.6-1.5h1.7V3.6c-.3 0-1.3-.1-2.5-.1-2.5 0-4.2 1.5-4.2 4.3v2.1H7.2V13H10v8z"/></svg>;
  if (p === "whatsapp") return <svg {...common} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M20.2 11.7a8.2 8.2 0 0 1-12.1 7.2L3 20l1.2-4.8a8.2 8.2 0 1 1 16-3.5Z"/><path d="M8.5 8.2c.3-.5.6-.5.9-.5h.5c.2 0 .4.1.5.4l.8 1.8c.1.3.1.5-.1.7l-.6.7c-.2.2-.2.4 0 .7.6 1 1.4 1.8 2.5 2.3.3.1.5.1.7-.1l.8-1c.2-.2.4-.3.7-.2l1.7.8c.3.1.4.3.4.5 0 .3-.2 1.1-.7 1.5-.5.5-1.2.7-1.9.6-1.1-.2-2.5-.8-3.9-2.1-1.2-1.1-2.1-2.5-2.3-3.6-.2-.8.1-1.6.5-2Z"/></svg>;
  return <svg {...common} viewBox="0 0 24 24"><path fill="currentColor" d="M16.6 3c.3 2.2 1.5 3.5 3.4 3.7v3.1a8 8 0 0 1-3.4-1v6.4c0 3.4-2 5.6-5.2 5.6a5 5 0 0 1-5.1-5.1c0-3.5 3.1-5.8 6.8-5.1v3.3c-1.8-.5-3.5.3-3.5 1.9 0 1.1.8 1.8 1.8 1.8 1.2 0 1.9-.8 1.9-2.3V3z"/></svg>;
}

export function PlatformBadge({ p }: { p: Platform }) {
  return (
    <span dir="ltr" className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-2 py-1 text-[11px] font-semibold ${platformStyles[p]}`}>
      <PlatformIcon p={p}/>
      <span>{platformLabels[p]}</span>
    </span>
  );
}

type Tone = "primary" | "success" | "warning" | "danger" | "muted";
const tones: Record<Tone, string> = {
  primary: "bg-secondary text-secondary-foreground",
  success: "bg-success-soft text-success",
  warning: "bg-warning-soft text-warning",
  danger: "bg-destructive-soft text-destructive",
  muted: "bg-muted text-muted-foreground",
};

export function Pill({ children, tone = "primary" }: { children: ReactNode; tone?: Tone }) {
  return <span className={`inline-flex shrink-0 items-center rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${tones[tone]}`}>{children}</span>;
}

export function DemoButton({ children, variant = "soft" }: { children: ReactNode; variant?: "soft" | "solid" }) {
  return (
    <button
      type="button"
      title="عرض تجريبي — غير مفعّل"
      className={`inline-flex shrink-0 items-center justify-center rounded-xl px-3.5 py-2 text-xs font-semibold transition-colors ${
        variant === "solid" ? "bg-primary text-primary-foreground hover:bg-primary/90" : "bg-secondary text-secondary-foreground hover:bg-accent"
      }`}
    >
      {children}
    </button>
  );
}

export function DemoNotice({ children }: { children?: ReactNode }) {
  return (
    <div className="rounded-2xl border border-primary/15 bg-secondary/60 px-4 py-3 text-xs leading-6 text-secondary-foreground">
      {children ?? "نسخة تجريبية للواجهة فقط: جميع البيانات المعروضة وهمية للعرض، ولا يوجد أي ربط فعلي مع Instagram أو Facebook أو WhatsApp أو TikTok، ولا يتم إرسال رسائل أو تنفيذ إجراءات حقيقية."}
    </div>
  );
}

export function Page({ children }: { children: ReactNode }) {
  return <div className="madarik-page-flow">{children}</div>;
}
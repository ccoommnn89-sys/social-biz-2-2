import type { ReactNode } from "react";
import { platformLabels, type Platform } from "@/lib/demo-data";

export function PageHeader({ title, subtitle }: { title: string; subtitle: string }) {
  return (
    <div className="min-w-0">
      <h1 className="truncate text-xl font-bold sm:text-2xl">{title}</h1>
      <p className="mt-1 text-xs text-muted-foreground sm:text-sm">{subtitle}</p>
    </div>
  );
}

export function Hero({ kicker, title, text }: { kicker: string; title: string; text: string }) {
  return (
    <section className="bg-hero rounded-2xl px-6 py-7 text-primary-foreground sm:px-8">
      <p className="text-xs opacity-85 sm:text-sm">{kicker}</p>
      <h2 className="mt-2 text-2xl font-bold sm:text-3xl">{title}</h2>
      <p className="mt-2 text-sm opacity-90">{text}</p>
    </section>
  );
}

export function Card({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <div className={`rounded-2xl border bg-card p-4 shadow-card sm:p-5 ${className}`}>{children}</div>;
}

export function SectionTitle({ title, hint }: { title: string; hint?: string }) {
  return (
    <div className="mb-3 flex items-end justify-between gap-3">
      <h2 className="text-base font-bold">{title}</h2>
      {hint && <span className="text-xs text-muted-foreground">{hint}</span>}
    </div>
  );
}

export function Stat({ label, value, note }: { label: string; value: string | number; note: string }) {
  return (
    <Card>
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className="mt-2 text-2xl font-bold">{value}</p>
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

export function PlatformBadge({ p }: { p: Platform }) {
  return (
    <span dir="ltr" className={`inline-flex shrink-0 items-center rounded-full px-2 py-0.5 text-[11px] font-semibold ${platformStyles[p]}`}>
      {platformLabels[p]}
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
  return <div className="space-y-6">{children}</div>;
}
import { Link, useRouterState } from "@tanstack/react-router";
import { useEffect, useState, type ReactNode } from "react";
import {
  LayoutDashboard, Inbox, Bot, CalendarClock, ShieldCheck, MessageSquareWarning, Building2, Users, UserPlus, ShoppingCart, ClipboardList, Printer, Bell, FileText, MapPinCheck, MessageCircle, Activity, GitBranch,
  BookOpen, BarChart3, Settings, Plug, CreditCard, Menu, X, Home, Ticket, Package, PackageCheck, FolderSync, UserRound, WalletCards, ArrowRight, Banknote,
} from "lucide-react";
import { roleLabels, useRole } from "@/lib/role";
import { useAuth } from "@/lib/auth";
import { supabase } from "@/lib/supabase";
import { LanguageSwitcher, useLanguage } from "@/lib/i18n";

type NavPath = "/employee-account" | "/branches" | "/team-management" | "/" | "/customers" | "/sales" | "/orders" | "/daily-orders" | "/invoices" | "/tasks" | "/notifications" | "/tickets" | "/content" | "/inbox" | "/handoff" | "/shifts" | "/attendance" | "/audit" | "/moderation" | "/companies" | "/employees" | "/team-chat" | "/command-center" | "/business-tools" | "/knowledge" | "/reports" | "/integrations" | "/settings" | "/leave" | "/subscription" | "/platform-admin" | "/debts" | "/purchases" | "/order-tracking" | "/file-integrations" | "/payroll";

type NavItem = { to: NavPath; label: string; icon: typeof Inbox; managerOnly?: boolean; managerOrSupervisorOnly?: boolean; platformAdminOnly?: boolean; employeeAccountOnly?: boolean; moduleKey?: string };
type NavEntry = NavItem;
  const navIconColors: Partial<Record<NavPath, string>> = {
    "/": "text-sky-600 dark:text-sky-400",
    "/inbox": "text-blue-600 dark:text-blue-400",
    "/handoff": "text-violet-600 dark:text-violet-400",
    "/tasks": "text-lime-700 dark:text-lime-400",
    "/attendance": "text-orange-600 dark:text-orange-400",
    "/notifications": "text-rose-600 dark:text-rose-400",
    "/tickets": "text-red-600 dark:text-red-400",
    "/subscription": "text-emerald-600 dark:text-emerald-400",
    "/team-management": "text-amber-700 dark:text-amber-400",
    "/team-chat": "text-cyan-600 dark:text-cyan-400",
    "/leave": "text-teal-600 dark:text-teal-400",
    "/shifts": "text-indigo-600 dark:text-indigo-400",
    "/orders": "text-emerald-600 dark:text-emerald-400",
    "/daily-orders": "text-teal-600 dark:text-teal-400",
    "/order-tracking": "text-sky-600 dark:text-sky-400",
    "/invoices": "text-cyan-700 dark:text-cyan-400",
    "/sales": "text-pink-600 dark:text-pink-400",
    "/customers": "text-blue-600 dark:text-blue-400",
    "/knowledge": "text-violet-600 dark:text-violet-400",
    "/content": "text-fuchsia-600 dark:text-fuchsia-400",
    "/moderation": "text-rose-600 dark:text-rose-400",
    "/reports": "text-indigo-600 dark:text-indigo-400",
    "/business-tools": "text-pink-600 dark:text-pink-400",
    "/settings": "text-slate-600 dark:text-slate-400",
    "/integrations": "text-sky-700 dark:text-sky-400",
    "/branches": "text-amber-700 dark:text-amber-400",
    "/purchases": "text-yellow-700 dark:text-yellow-400",
    "/command-center": "text-emerald-700 dark:text-emerald-400",
    "/employee-account": "text-green-600 dark:text-green-400",
    "/payroll": "text-emerald-700 dark:text-emerald-400",
    "/platform-admin": "text-purple-600 dark:text-purple-400",
  };
const groups: { label: string; items: NavEntry[] }[] = [
  { label: "الرئيسية", items: [
    { to: "/", label: "لوحة التحكم", icon: LayoutDashboard, moduleKey: "dashboard" },
    { to: "/command-center", label: "مركز السيطرة", icon: Activity, managerOnly: true, moduleKey: "dashboard" },
  ]},
  { label: "الزبائن والمبيعات", items: [
    { to: "/customers", label: "إدارة الزبائن", icon: Users, moduleKey: "customers" },
    { to: "/sales", label: "مسار المبيعات", icon: BarChart3, moduleKey: "sales" },
    { to: "/orders", label: "جميع الطلبات", icon: ShoppingCart, moduleKey: "orders" },
    { to: "/daily-orders", label: "طلبات اليوم", icon: Printer, moduleKey: "orders" },
    { to: "/order-tracking", label: "متابعة استفسارات الزبائن", icon: PackageCheck, moduleKey: "orders" },
    { to: "/invoices", label: "الفواتير", icon: FileText, moduleKey: "orders" },
    { to: "/inbox", label: "الرسائل", icon: Inbox, moduleKey: "inbox" },
    { to: "/handoff", label: "تحويل المساعد الذكي", icon: Bot, moduleKey: "inbox" },
    { to: "/moderation", label: "مراجعة التعليقات", icon: MessageSquareWarning, moduleKey: "content" },
    { to: "/tickets", label: "الشكاوى والتذاكر", icon: Ticket },
  ]},
  { label: "إدارة الفريق والعمل اليومي", items: [
    { to: "/team-management", label: "إضافة وإدارة الموظفين", icon: Users },
    { to: "/employees", label: "ملفات الموظفين", icon: Users, managerOnly: true },
    { to: "/payroll", label: "إدارة الرواتب", icon: Banknote, managerOnly: true },
    { to: "/branches", label: "فروع الشركة", icon: GitBranch, managerOnly: true },
    { to: "/tasks", label: "إدارة المهام", icon: ClipboardList, moduleKey: "tasks" },
    { to: "/team-chat", label: "دردشة الفريق", icon: MessageCircle, moduleKey: "team_chat" },
    { to: "/notifications", label: "التنبيهات", icon: Bell },
    { to: "/attendance", label: "الحضور والانصراف", icon: MapPinCheck },
    { to: "/employee-account", label: "كشف راتبي", icon: WalletCards, employeeAccountOnly: true },
  ]},
  { label: "إدارة النشاط والمحتوى", items: [
    { to: "/business-tools", label: "أدوات إدارة الأعمال", icon: BarChart3 },
    { to: "/content", label: "المحتوى والجدولة", icon: CalendarClock, moduleKey: "content" },
    { to: "/knowledge", label: "المنتجات والأسعار والأسئلة", icon: BookOpen, moduleKey: "products" },
    { to: "/purchases", label: "المشتريات", icon: Package, managerOnly: true },
  ]},
  { label: "التقارير والرقابة", items: [
    { to: "/reports", label: "التقارير", icon: BarChart3, moduleKey: "reports" },
    { to: "/audit", label: "سجل المراقبة", icon: ShieldCheck, managerOnly: true },
  ]},
  { label: "الإعدادات والربط", items: [
    { to: "/integrations", label: "الربط مع المنصات", icon: Plug, managerOnly: true, moduleKey: "social" },
    { to: "/file-integrations", label: "ربط الملفات", icon: FolderSync, managerOnly: true },
    { to: "/settings", label: "الإعدادات", icon: Settings },
    { to: "/subscription", label: "اشتراك الشركة", icon: CreditCard },
    { to: "/platform-admin", label: "إدارة اشتراكات المنصة", icon: ShieldCheck, platformAdminOnly: true },
  ]},
];

function BaghdadDateTime() {
  const [now, setNow] = useState<Date | null>(null);
  useEffect(() => {
    const update = () => setNow(new Date());
    update();
    const timer = window.setInterval(update, 30_000);
    return () => window.clearInterval(timer);
  }, []);
  if (!now) return <div className="w-[5.8rem] shrink-0 text-left" aria-hidden="true" />;
  const weekday = new Intl.DateTimeFormat("ar-IQ", { timeZone: "Asia/Baghdad", weekday: "long" }).format(now);
  const date = new Intl.DateTimeFormat("ar-IQ", { timeZone: "Asia/Baghdad", day: "numeric", month: "long", year: "numeric" }).format(now);
  const time = new Intl.DateTimeFormat("ar-IQ", { timeZone: "Asia/Baghdad", hour: "numeric", minute: "numeric", hourCycle: "h12" }).format(now);
  return <div dir="rtl" className="min-w-[7.5rem] shrink-0 rounded-xl bg-sidebar-accent/60 px-3 py-2 text-center font-sans leading-snug">
    <p className="text-sm font-extrabold text-sidebar-foreground">{weekday}</p>
    <p className="mt-1 text-sm font-extrabold text-sidebar-foreground">{date}</p>
    <p dir="ltr" className="mt-1 text-base font-black tabular-nums tracking-wide text-sidebar-foreground">{time}</p>
  </div>;
}

function Sidebar({ onNavigate, logoUrl, mobile = false, isPlatformAdmin = false }: { onNavigate?: () => void; logoUrl?: string; mobile?: boolean; isPlatformAdmin?: boolean }) {
  const { role } = useRole();
  const { t } = useLanguage();
  const { user, membership } = useAuth();
  const [enabledModules, setEnabledModules] = useState<string[]>([]);
  const [primaryCategory, setPrimaryCategory] = useState<string>("other");
  useEffect(() => {
    let active = true;
    const companyId = membership?.companyId;
    setEnabledModules([]);
    setPrimaryCategory("other");
    if (!companyId) return () => { active = false; };

    void Promise.all([
      supabase.from("company_business_units").select("category_code").eq("company_id", companyId).eq("is_primary", true).maybeSingle(),
      supabase.from("company_module_settings").select("module_key").eq("company_id", companyId).eq("enabled", true),
    ]).then(([businessUnitResult, moduleSettingsResult]) => {
      if (!active) return;
      setPrimaryCategory(businessUnitResult.error ? "other" : businessUnitResult.data?.category_code ?? "other");
      setEnabledModules(moduleSettingsResult.error ? [] : (moduleSettingsResult.data ?? []).map((item) => item.module_key));
    }).catch(() => {
      if (!active) return;
      setPrimaryCategory("other");
      setEnabledModules([]);
    });

    return () => { active = false; };
  }, [membership?.companyId]);
  const activityLabels: Record<string, Partial<Record<NavPath, string>>> = {
    food_restaurants: { "/business-tools":"إدارة المطعم", "/knowledge":"المنيو والمنتجات", "/orders":"طلبات المطعم" },
    sports_entertainment: { "/business-tools":"إدارة النادي والاشتراكات", "/knowledge":"الباقات والخدمات", "/orders":"المبيعات والاشتراكات" },
    hospitality_tourism: { "/business-tools":"إدارة الفندق والحجوزات", "/knowledge":"الغرف والخدمات", "/orders":"الحجوزات والمدفوعات" },
    fashion: { "/business-tools":"إدارة متجر الأزياء", "/knowledge":"المنتجات والمقاسات والألوان", "/orders":"طلبات ومبيعات الملابس" },
    beauty: { "/business-tools":"إدارة الصالون والمواعيد", "/knowledge":"الخدمات والمنتجات", "/orders":"المبيعات والحجوزات" },
    real_estate: { "/business-tools":"إدارة العقارات والعروض", "/knowledge":"الخدمات والعروض", "/orders":"الصفقات والمدفوعات" },
    education: { "/business-tools":"إدارة المعهد والدورات", "/knowledge":"الدورات والمواد", "/orders":"التسجيلات والمدفوعات" },
    automotive: { "/business-tools":"إدارة الورشة والخدمات", "/knowledge":"قطع الغيار والخدمات", "/orders":"طلبات الصيانة والمبيعات" },
    electronics: { "/business-tools":"إدارة الصيانة والخدمات", "/knowledge":"الأجهزة وقطع الغيار", "/orders":"طلبات الصيانة والمبيعات" },
    grocery_retail: { "/business-tools":"إدارة المتجر والمخزون", "/knowledge":"المنتجات والمخزون", "/orders":"المبيعات والطلبات" },
    home_furniture: { "/business-tools":"إدارة الأثاث والتجهيزات", "/knowledge":"الأثاث والمنتجات", "/orders":"طلبات الأثاث والمبيعات" },
    healthcare: { "/business-tools":"إدارة المركز والمواعيد", "/knowledge":"الخدمات والمنتجات", "/orders":"الحجوزات والمدفوعات" },
    construction: { "/business-tools":"إدارة المشاريع والمقاولات", "/knowledge":"المواد والتجهيزات", "/orders":"طلبات المواد والمبيعات" },
    daily_services: { "/business-tools":"إدارة الخدمات والمهام", "/knowledge":"الخدمات والأسعار", "/orders":"طلبات الخدمات" },
    ecommerce_wholesale: { "/business-tools":"إدارة التجارة الإلكترونية", "/knowledge":"كتالوج المنتجات", "/orders":"طلبات المتجر" },
    professional_services: { "/business-tools":"إدارة الشركة والمشاريع", "/knowledge":"الخدمات والأسعار", "/orders":"العقود والفواتير" },
    other: { "/business-tools":"أدوات إدارة النشاط", "/knowledge":"المنتجات والخدمات", "/orders":"الطلبات والمبيعات" },
  };
  const employeePaths: NavPath[] = ["/team-management", "/employee-account", "/", "/customers", "/sales", "/orders", "/daily-orders", "/order-tracking", "/invoices", "/inbox", "/handoff", "/shifts", "/leave", "/attendance", "/team-chat", "/tasks", "/notifications", "/tickets", "/subscription"];
  const canSeeItem = (item: NavItem) =>
    (!role ? Boolean(item.platformAdminOnly) : true) &&
    (!item.platformAdminOnly || isPlatformAdmin) &&
    (!item.employeeAccountOnly || role === "agent" || role === "supervisor") &&
    (item.to !== "/inbox" || role !== "agent" || membership?.employeeType === "electronic") &&
    (!item.moduleKey || enabledModules.includes(item.moduleKey)) &&
    (!item.managerOnly || role === "manager") &&
    (!item.managerOrSupervisorOnly || role === "manager" || role === "supervisor") &&
    (role !== "agent" || employeePaths.includes(item.to));
  const visibleGroups = groups.map((group) => ({
    ...group,
    items: group.items.filter(canSeeItem),
  })).filter((group) => group.items.length > 0);
  const currentPath = useRouterState({ select: (state) => state.location.pathname });
  const activeGroup = (entry: NavEntry) => entry.to === currentPath;
  const sectionIsActive = (section: typeof visibleGroups[number]) =>
    section.items.some((entry) => activeGroup(entry));
  return <div className={`flex ${mobile ? "h-auto min-h-full flex-col overflow-visible rounded-none bg-sidebar px-4 pt-5 pb-[calc(env(safe-area-inset-bottom)+1.5rem)]" : "h-full min-h-0 flex-col overflow-y-auto overscroll-contain rounded-3xl bg-sidebar px-3 py-6"}`} style={mobile ? undefined : { WebkitOverflowScrolling: "touch" }}>
    <div className="flex items-center justify-between gap-2 px-2">
      <div className="flex min-w-0 items-center gap-3">
        <div className="grid size-11 shrink-0 place-items-center overflow-hidden rounded-2xl bg-sidebar-accent text-lg font-bold text-sidebar-primary shadow-lg shadow-black/20 ring-1 ring-white/10">{<img src={logoUrl || "/madarik-logo.svg"} alt="مدارك" className="size-full object-contain"/>}</div>
        <div className="min-w-0 leading-tight font-sans"><p className="text-base font-extrabold">مدارك</p><p dir="ltr" className="mt-1 text-xs font-extrabold tracking-wider text-muted-foreground">MADARIK</p></div>
      </div>
      <BaghdadDateTime />
    </div>
    <nav className={`${mobile ? "mt-5" : "mt-8"} space-y-5`}>{visibleGroups.map((g) => <section key={g.label} className="space-y-1">
      <h2 className={`px-3 pb-1 text-xs font-extrabold tracking-wide ${sectionIsActive(g) ? "text-sidebar-primary" : "text-muted-foreground"}`}>{t(g.label)}</h2>
      <ul className={mobile ? "grid grid-cols-2 gap-2" : "space-y-1"}>{g.items.map((it) => {
        const locked = it.managerOnly && role === "agent";
        return <li key={it.to}><Link to={it.to} onClick={onNavigate} activeOptions={{ exact: it.to === "/" }} className={mobile ? "group flex min-h-[4.5rem] items-center gap-3 rounded-2xl border border-sidebar-border/70 bg-background/65 px-3 py-3 text-sm font-semibold text-sidebar-foreground shadow-sm transition-all hover:border-sidebar-primary/35 hover:bg-sidebar-accent/70" : "group flex items-center gap-3 rounded-2xl px-3 py-3 text-sm font-semibold text-sidebar-foreground/90 transition-colors hover:bg-sidebar-accent"} activeProps={{ className: "bg-sidebar-accent font-extrabold text-sidebar-accent-foreground shadow-sm" }}>
          <span className={mobile ? "grid size-10 shrink-0 place-items-center rounded-xl bg-sidebar-accent text-sidebar-primary transition-colors group-hover:bg-sidebar-primary group-hover:text-sidebar-primary-foreground" : "grid size-9 shrink-0 place-items-center rounded-xl bg-sidebar-accent/70 text-sidebar-primary transition-colors group-hover:bg-sidebar-primary group-hover:text-sidebar-primary-foreground"}><it.icon className={`${mobile ? "size-5 opacity-95 transition-transform group-hover:scale-110" : "size-[18px] opacity-90 transition-transform group-hover:scale-110"} ${navIconColors[it.to] ?? "text-sidebar-primary"}`}/></span><span className={`min-w-0 flex-1 text-right leading-snug whitespace-normal break-words ${mobile ? "text-[13px]" : "text-sm"}`}>{t(activityLabels[primaryCategory]?.[it.to] ?? it.label)}</span>{locked&&<span className="text-[10px] text-muted-foreground">للمدير</span>}
        </Link>{it.to === "/settings" && <div className="px-3 py-1"><LanguageSwitcher /></div>}</li>;
      })}</ul>
    </section>)}</nav>
    <div className="mt-auto pt-6">
      <div className="flex items-center justify-between rounded-2xl border border-sidebar-border bg-sidebar-accent/50 px-3 py-3">
        <span className="text-xs font-bold text-sidebar-foreground">الإصدار</span>
        <span dir="ltr" className="rounded-full bg-primary/10 px-3 py-1.5 text-[11px] font-extrabold text-primary">V3.34</span>
      </div>
    </div>
  </div>;
}

function RoleSwitcher() {
  const { role } = useRole();
  const { t } = useLanguage();
  const { membership, workspaces, switchWorkspace, signOut } = useAuth();
  if (!role) return null;
  return <div className="flex min-w-0 flex-wrap items-center justify-end gap-1.5">
    {workspaces.length > 1 ? <select aria-label={t("تبديل الشركة")} value={membership?.companyId ?? ""} onChange={(e) => switchWorkspace(e.target.value)} className="max-w-36 rounded-xl bg-secondary px-2 py-2 text-xs font-semibold text-secondary-foreground">{workspaces.map((item) => <option key={item.companyId} value={item.companyId}>{item.companyName}</option>)}</select> : <span className="hidden max-w-36 truncate rounded-xl bg-secondary px-3 py-2 text-xs font-semibold text-secondary-foreground sm:inline">{membership?.companyName ?? ""}</span>}
    <span className="rounded-xl bg-secondary px-3 py-2 text-xs font-semibold text-secondary-foreground">{t(role === "agent" ? membership?.employeeType === "electronic" ? "موظف أونلاين" : "موظف حضوري" : roleLabels[role])}</span>
    <button onClick={() => void signOut()} className="rounded-xl border px-3 py-2 text-xs font-semibold hover:bg-muted">{t("خروج")}</button>
  </div>;
}

export function getMobileNavigation(role: "manager" | "supervisor" | "agent", employeeType: "electronic" | "onsite" = "electronic") {
  const isEmployee = role === "agent";
  return [
    { to: "/" as NavPath, label: "الرئيسية" },
    { to: (isEmployee ? "/orders" : "/business-tools") as NavPath, label: "الأعمال" },
    ...(role !== "agent" || employeeType === "electronic" ? [{ to: "/inbox" as NavPath, label: "الرسائل" }] : []),
    {
      to: (role === "manager" ? "/command-center" : role === "supervisor" ? "/reports" : "/tasks") as NavPath,
      label: role === "manager" ? "الذكاء" : role === "supervisor" ? "التقارير" : "مهامي",
    },
  ] as const;
}

function BottomNavigation({ path, onMenuClick }: { path: string; onMenuClick: () => void }) {
  const { role } = useRole();
  if (!role) return null;
  const { membership } = useAuth();
  const items = getMobileNavigation(role, membership?.employeeType ?? "onsite").map((item) => ({
    ...item,
    icon: item.to === "/" ? Home : item.to === "/business-tools" || item.to === "/orders" ? ShoppingCart : item.to === "/inbox" ? Inbox : Activity,
    active: path === item.to || (item.to === "/business-tools" && path === "/sales"),
  }));

  return (
    <nav aria-label="التنقل الرئيسي" className="fixed inset-x-3 bottom-[calc(env(safe-area-inset-bottom)+0.5rem)] z-30 rounded-2xl border border-border/80 bg-background/95 px-2 py-2 shadow-[0_12px_36px_-18px_rgba(15,60,40,0.28)] backdrop-blur-xl lg:hidden">
      <div className="mx-auto grid max-w-xl items-center gap-1" style={{ gridTemplateColumns: `repeat(${items.length + 1}, minmax(0, 1fr))` }}>
        <button type="button" onClick={onMenuClick} aria-label="المزيد وفتح القائمة"
          className="flex min-h-[clamp(3rem,7vh,3.65rem)] flex-col items-center justify-center gap-1 rounded-xl px-1 text-[11px] font-bold text-muted-foreground transition-colors hover:bg-muted/70 hover:text-primary">
          <Menu className="size-[var(--madarik-icon-size)]" strokeWidth={2} />
          <span>المزيد</span>
        </button>
        {items.map((item) => {
          const Icon = item.icon;
          return (
            <Link key={item.to} to={item.to} aria-current={item.active ? "page" : undefined}
              className={`relative flex min-h-[clamp(3rem,7vh,3.65rem)] flex-col items-center justify-center gap-1 rounded-xl px-1 text-[11px] font-bold transition-colors duration-200 ${item.active ? "bg-primary/10 text-primary" : "text-muted-foreground hover:bg-muted/70"}`}>
              <Icon className={`size-[var(--madarik-icon-size)] ${navIconColors[item.to] ?? "text-sidebar-primary"}`} strokeWidth={item.active ? 2.4 : 1.9} />
              <span>{item.label}</span>
              {item.active && <span aria-hidden="true" className="absolute inset-x-5 bottom-0 h-0.5 rounded-full bg-primary" />}
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
export function AppShell({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const { role } = useRole();
  const { direction } = useLanguage();
  const [open, setOpen] = useState(false);
  const [logoUrl, setLogoUrl] = useState("");
  const [isPlatformAdmin, setIsPlatformAdmin] = useState(false);
  useEffect(() => {
    let active = true;
    if (!user) { setIsPlatformAdmin(false); return; }
    void supabase.from("platform_admins").select("user_id").eq("user_id", user.id).maybeSingle()
      .then(({ data, error }) => { if (active) setIsPlatformAdmin(!error && Boolean(data)); });
    return () => { active = false; };
  }, [user?.id]);
  useEffect(() => {
    const key = `socialbiz.appearance.${user?.id ?? "guest"}`;
    const loadAppearance = () => {
      try {
        const saved = localStorage.getItem(key);
        const preferences = saved ? JSON.parse(saved) as { logoUrl?: unknown } : {};
        setLogoUrl(typeof preferences.logoUrl === "string" ? preferences.logoUrl : "");
      } catch {
        setLogoUrl("");
      }
    };
    loadAppearance();
    window.addEventListener("socialbiz-appearance-change", loadAppearance);
    return () => window.removeEventListener("socialbiz-appearance-change", loadAppearance);
  }, [user?.id]);
  const path = useRouterState({ select: (s) => s.location.pathname });
  const isInboxPage = path === "/inbox";
  const handleBack = () => {
    if (window.history.length > 1) window.history.back();
    else window.location.assign("/");
  };
  useEffect(() => setOpen(false), [path]);
  if (!role && !isPlatformAdmin) return null;
  return <div dir={direction} className="madarik-app-shell flex h-[100dvh] min-h-0 flex-col overflow-hidden overscroll-none bg-background font-sans text-foreground" style={{ overscrollBehavior: "none" }}>
    {!isInboxPage && <aside className="fixed inset-y-3 start-3 z-30 hidden w-[var(--madarik-sidebar-width)] overflow-hidden rounded-3xl border border-sidebar-border bg-sidebar shadow-xl lg:block"><Sidebar logoUrl={logoUrl} isPlatformAdmin={isPlatformAdmin}/></aside>}
    {!isInboxPage && open&&<div className="fixed inset-0 z-40 lg:hidden"><button aria-label="إغلاق القائمة" className="absolute inset-0 bg-foreground/35 backdrop-blur-[2px]" onClick={()=>setOpen(false)}/><section role="dialog" aria-modal="true" aria-label="قائمة المزيد" className="absolute inset-x-0 bottom-0 flex max-h-[88dvh] flex-col overflow-hidden rounded-t-[2rem] border border-border/70 bg-sidebar shadow-[0_-18px_60px_-24px_rgba(0,0,0,0.35)] animate-in slide-in-from-bottom-6 duration-200"><div className="shrink-0 px-5 pt-3 pb-2"><div className="mx-auto mb-3 h-1.5 w-12 rounded-full bg-muted-foreground/25"/><div className="flex items-center justify-between gap-3"><div><p className="text-base font-extrabold text-sidebar-foreground">كل أقسام مدارك</p><p className="mt-0.5 text-xs font-medium text-muted-foreground">اختصارات مرتبة حسب مهامك وصلاحياتك</p></div><button type="button" aria-label="إغلاق القائمة" onClick={()=>setOpen(false)} className="grid size-10 shrink-0 place-items-center rounded-xl border border-sidebar-border bg-background text-muted-foreground transition-colors hover:bg-muted"><X className="size-5"/></button></div></div><div className="min-h-0 flex-1 overflow-y-auto overscroll-contain touch-pan-y [-webkit-overflow-scrolling:touch]"><Sidebar mobile onNavigate={()=>setOpen(false)} logoUrl={logoUrl} isPlatformAdmin={isPlatformAdmin}/></div></section></div>}
    <div className={`flex h-full min-h-0 min-w-0 flex-1 flex-col overflow-hidden ${isInboxPage ? "" : "lg:ps-[var(--madarik-sidebar-offset)]"}`}>{!isInboxPage && <header className="z-20 shrink-0 border-b bg-background/85 backdrop-blur-md lg:border-0 lg:bg-transparent lg:backdrop-blur-none"><div className="mx-auto flex min-h-[4.5rem] max-w-6xl translate-y-[5mm] items-center lg:translate-y-0 justify-between gap-3 px-4 py-4 sm:px-6 lg:px-8 lg:pt-6"><div className="flex min-w-0 items-center gap-3">{path !== "/" && <button type="button" onClick={handleBack} aria-label="رجوع للصفحة السابقة" title="رجوع" className="grid size-9 shrink-0 place-items-center rounded-xl border border-border/70 bg-background/90 text-muted-foreground shadow-sm transition-colors hover:border-primary/30 hover:bg-primary/5 hover:text-primary active:scale-95"><ArrowRight className="size-[18px]" strokeWidth={2.2}/></button>}<div className="flex min-w-0 items-center gap-2 lg:hidden"><img src="/madarik-logo.svg" alt="مدارك" className="size-7 shrink-0 object-contain"/><div className="min-w-0 leading-tight"><p className="truncate text-xs font-extrabold">مدارك</p><p dir="ltr" className="text-[9px] font-bold tracking-wider text-muted-foreground">MADARIK</p></div></div></div><div className="flex min-w-0 max-w-full flex-wrap items-center justify-end gap-2"><RoleSwitcher/></div></div></header>}<main className={`madarik-main-content ${isInboxPage ? "madarik-main-content-full-bleed" : ""} min-h-0 w-full flex-1 overflow-y-auto overscroll-contain ${isInboxPage ? "max-w-none px-0 pb-0 pt-0" : "mx-auto max-w-6xl px-4 pb-[calc(11rem+env(safe-area-inset-bottom))] pt-4 sm:px-6 lg:px-8 lg:pb-16"}`} style={{ WebkitOverflowScrolling: "touch", overscrollBehaviorY: "contain" }}>{children}</main></div>{!isInboxPage && <BottomNavigation path={path} onMenuClick={()=>setOpen(true)}/>}</div>;
}

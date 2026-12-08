import { Link, useRouterState } from "@tanstack/react-router";
import { useEffect, useState, type ReactNode } from "react";
import {
  LayoutDashboard, Inbox, Bot, CalendarClock, ShieldCheck, MessageSquareWarning, Building2, Users, UserPlus, ShoppingCart, ClipboardList, Bell, FileText, Headset, MapPinCheck, MessageCircle, Activity, GitBranch,
  BookOpen, BarChart3, Settings, Plug, CreditCard, Menu, X, Home, Ticket, Package, PackageCheck, ChevronDown, FolderSync, UserRound, WalletCards,
} from "lucide-react";
import { roleLabels, useRole } from "@/lib/role";
import { useAuth } from "@/lib/auth";
import { supabase } from "@/lib/supabase";
import { LanguageSwitcher, useLanguage } from "@/lib/i18n";

type NavPath = "/employee-account" | "/branches" | "/team-management" | "/" | "/customers" | "/sales" | "/orders" | "/daily-orders" | "/invoices" | "/tasks" | "/notifications" | "/tickets" | "/content" | "/inbox" | "/handoff" | "/shifts" | "/attendance" | "/audit" | "/moderation" | "/companies" | "/employees" | "/team-chat" | "/command-center" | "/business-tools" | "/knowledge" | "/reports" | "/integrations" | "/settings" | "/leave" | "/subscription" | "/platform-admin" | "/debts" | "/purchases" | "/order-tracking" | "/file-integrations";

type NavItem = { to: NavPath; label: string; icon: typeof Inbox; managerOnly?: boolean; managerOrSupervisorOnly?: boolean; platformAdminOnly?: boolean; employeeAccountOnly?: boolean; moduleKey?: string };
type NavEntry = NavItem | { label: string; icon: typeof Inbox; children: NavItem[] };
const groups: { label: string; items: NavEntry[] }[] = [
  { label: "الرئيسية", items: [
    { to: "/", label: "لوحة التحكم", icon: LayoutDashboard, moduleKey: "dashboard" },
    { to: "/command-center", label: "مركز السيطرة", icon: Activity, managerOnly: true, moduleKey: "dashboard" },
  ]},
  { label: "العملاء والمبيعات", items: [
    { to: "/customers", label: "إدارة الزبائن", icon: Users, moduleKey: "customers" },
    { to: "/sales", label: "مسار المبيعات", icon: BarChart3, moduleKey: "sales" },
    { label: "إدارة الطلبات", icon: ShoppingCart, children: [
      { to: "/orders", label: "جميع الطلبات", icon: ShoppingCart, moduleKey: "orders" },
      { to: "/daily-orders", label: "طلبات اليوم", icon: ClipboardList, moduleKey: "orders" },
      { to: "/order-tracking", label: "متابعة استفسارات الزبائن", icon: PackageCheck, moduleKey: "orders" },
      { to: "/invoices", label: "الفواتير", icon: FileText, moduleKey: "orders" },
    ]},
    { label: "مركز خدمة العملاء", icon: Headset, children: [
      { to: "/inbox", label: "الرسائل", icon: Inbox, moduleKey: "inbox" },
      { to: "/handoff", label: "تحويل المساعد الذكي", icon: Bot, moduleKey: "inbox" },
      { to: "/moderation", label: "مراجعة التعليقات", icon: MessageSquareWarning, moduleKey: "content" },
      { to: "/tickets", label: "الشكاوى والتذاكر", icon: Ticket },
    ]},
  ]},
  { label: "", items: [
    { to: "/team-management", label: "إضافة موظفين", icon: Users },
    { to: "/employees", label: "إدارة رواتب الموظفين", icon: WalletCards, managerOnly: true },
    { to: "/branches", label: "فروع الشركة", icon: GitBranch, managerOnly: true },
  ]},
  { label: "مركز التواصل", items: [
    { to: "/team-chat", label: "دردشة الفريق", icon: MessageCircle, moduleKey: "team_chat" },
    { to: "/notifications", label: "التنبيهات", icon: Bell },
  ]},
  { label: "إدارة ومتابعة الأداء", items: [
    { to: "/tasks", label: "إدارة المهام", icon: ClipboardList, moduleKey: "tasks" },
    { to: "/employee-account", label: "كشف راتبي", icon: WalletCards, employeeAccountOnly: true },
    { to: "/audit", label: "سجل المراقبة", icon: ShieldCheck, managerOnly: true },
    { to: "/reports", label: "التقارير", icon: BarChart3, moduleKey: "reports" },
  ]},
  { label: "إدارة المحتوى", items: [
    { to: "/content", label: "المحتوى والجدولة", icon: CalendarClock, moduleKey: "content" },
  ]},
  { label: "إدارة الأعمال", items: [
    { to: "/business-tools", label: "أدوات إدارة الأعمال", icon: BarChart3 },
    { to: "/knowledge", label: "المنتجات والأسعار والأسئلة", icon: BookOpen, moduleKey: "products" },
    { to: "/purchases", label: "المشتريات", icon: Package, managerOnly: true },
  ]},
  { label: "الإعدادات والاشتراكات", items: [
    { to: "/integrations", label: "الربط مع المنصات", icon: Plug, managerOnly: true, moduleKey: "social" },
    { to: "/file-integrations", label: "ربط الملفات", icon: FolderSync, managerOrSupervisorOnly: true },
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

function Sidebar({ onNavigate, logoUrl, mobile = false }: { onNavigate?: () => void; logoUrl?: string; mobile?: boolean }) {
  const { role } = useRole();
  const { t } = useLanguage();
  const { user, membership } = useAuth();
  const [isPlatformAdmin, setIsPlatformAdmin] = useState(false);
  const [enabledModules, setEnabledModules] = useState<string[] | null>(null);
  const [primaryCategory, setPrimaryCategory] = useState<string>("other");
  useEffect(() => {
    let active = true;
    if (!user) { setIsPlatformAdmin(false); return; }
    void supabase.from("platform_admins").select("user_id").eq("user_id", user.id).maybeSingle()
      .then(({ data }) => { if (active) setIsPlatformAdmin(Boolean(data)); });
    return () => { active = false; };
  }, [user?.id]);
  useEffect(() => {
    let active = true;
    if (!membership?.companyId) { setEnabledModules(null); setPrimaryCategory("other"); return; }
    void supabase.from("company_business_units").select("category_code").eq("company_id", membership.companyId).eq("is_primary", true).maybeSingle()
      .then(({ data }) => { if (active) setPrimaryCategory(data?.category_code ?? "other"); });
    void supabase.from("company_module_settings").select("module_key").eq("company_id", membership.companyId).eq("enabled", true)
      .then(({ data, error }) => { if (active) setEnabledModules(error ? [] : (data ?? []).map((item) => item.module_key)); });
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
    (!item.moduleKey || enabledModules === null || enabledModules.includes(item.moduleKey)) &&
    (!item.managerOnly || role === "manager") &&
    (!item.managerOrSupervisorOnly || role === "manager" || role === "supervisor") &&
    (role !== "agent" || employeePaths.includes(item.to));
  const visibleGroups = groups.map((group) => ({
    ...group,
    items: group.items.flatMap((entry) => {
      if ("children" in entry) {
        const children = entry.children.filter(canSeeItem);
        return children.length ? [{ ...entry, children }] : [];
      }
      return canSeeItem(entry) ? [entry] : [];
    }),
  })).filter((group) => group.items.length > 0);
  const [expandedGroups, setExpandedGroups] = useState<Record<string, boolean>>({});
  const [showReleaseNotes, setShowReleaseNotes] = useState(false);
  const currentPath = useRouterState({ select: (state) => state.location.pathname });
  const activeGroup = (entry: NavEntry) =>
    "children" in entry ? entry.children.some((child) => child.to === currentPath) : false;
  return <div className={`flex h-full min-h-0 flex-col overflow-y-auto overscroll-contain px-3 ${mobile ? "pt-[calc(env(safe-area-inset-top)+3.5rem)] pb-[calc(env(safe-area-inset-bottom)+1.5rem)]" : "py-6"}`} style={{ WebkitOverflowScrolling: "touch" }}>
    <div className="flex items-center justify-between gap-2 px-2">
      <div className="flex min-w-0 items-center gap-3">
        <div className="grid size-11 shrink-0 place-items-center overflow-hidden rounded-2xl bg-sidebar-accent text-lg font-bold text-sidebar-primary shadow-lg shadow-black/20 ring-1 ring-white/10">{<img src="/madarik-logo.svg" alt="مدارك" className="size-full object-contain"/>}</div>
        <div className="min-w-0 leading-tight font-sans"><p className="text-base font-extrabold">مدارك</p><p dir="ltr" className="mt-1 text-xs font-extrabold tracking-wider text-muted-foreground">MADARIK</p></div>
      </div>
      <BaghdadDateTime />
    </div>
    <nav className={`${mobile ? "mt-5" : "mt-8"} space-y-5`}>{visibleGroups.map((g) => <div key={g.label}>
      {g.label && <p className="px-3 pb-2 text-xs font-bold tracking-wide text-sidebar-foreground/65">{t(g.label)}</p>}
      <ul className="space-y-1">{g.items.map((it) => {
        if ("children" in it) {
          const expanded = expandedGroups[it.label] ?? activeGroup(it);
          return <li key={it.label}>
            <button type="button" aria-expanded={expanded} onClick={() => setExpandedGroups((current) => ({ ...current, [it.label]: !expanded }))} className="group flex w-full items-center gap-3 rounded-xl border border-transparent px-3 py-3 text-start text-base font-semibold text-sidebar-foreground/90 transition-all hover:border-white/5 hover:bg-sidebar-accent hover:text-sidebar-foreground">
              <it.icon className="size-4 shrink-0 opacity-80"/><span className="min-w-0 flex-1 truncate">{t(it.label)}</span><ChevronDown className={`size-4 shrink-0 transition-transform ${expanded ? "rotate-180" : ""}`}/>
            </button>
            {expanded && <ul className="ms-4 mt-1 space-y-1 border-s border-sidebar-border ps-2">{it.children.map((child) => <li key={child.to}><Link to={child.to} onClick={onNavigate} activeOptions={{ exact: child.to === "/" }} className="group flex items-center gap-2 rounded-lg px-3 py-2.5 text-sm font-medium text-sidebar-foreground/80 transition-colors hover:bg-sidebar-accent hover:text-sidebar-foreground" activeProps={{ className: "bg-sidebar-accent font-bold text-sidebar-accent-foreground" }}>
              <child.icon className="size-4 shrink-0 opacity-75"/><span className="min-w-0 flex-1 truncate">{t(activityLabels[primaryCategory]?.[child.to] ?? child.label)}</span>
            </Link></li>)}</ul>}
          </li>;
        }
        const locked = it.managerOnly && role === "agent";
        return <li key={it.to}><Link to={it.to} onClick={onNavigate} activeOptions={{ exact: it.to === "/" }} className="group flex items-center gap-3 rounded-xl border border-transparent px-3 py-3 text-base font-semibold text-sidebar-foreground/90 transition-all duration-200 hover:border-white/5 hover:bg-sidebar-accent hover:text-sidebar-foreground" activeProps={{ className: "border-sidebar-primary/20 bg-sidebar-accent font-bold text-sidebar-accent-foreground shadow-sm shadow-black/10" }}>
          <it.icon className="size-4 shrink-0 opacity-80 transition-transform group-hover:scale-110"/><span className="min-w-0 flex-1 truncate">{t(activityLabels[primaryCategory]?.[it.to] ?? it.label)}</span>{locked&&<span className="text-[10px] text-muted-foreground">للمدير</span>}
        </Link>{it.to === "/settings" && <div className="px-3 py-1"><LanguageSwitcher /></div>}</li>;
      })}</ul>
    </div>)}</nav>
    <div className="mt-auto pt-6">
      <div className="rounded-2xl border border-sidebar-border bg-sidebar-accent/50 px-3 py-3">
        <button type="button" aria-expanded={showReleaseNotes} onClick={() => setShowReleaseNotes((value) => !value)} className="flex w-full items-center justify-between gap-2 text-start">
          <span className="text-xs font-bold text-sidebar-foreground">الإصدارات وسجل التحديثات</span>
          <span className="flex items-center gap-2">
            <span dir="ltr" className="rounded-full bg-primary/10 px-2 py-1 text-[10px] font-extrabold text-primary">V2.2</span>
            <ChevronDown className={`size-4 text-muted-foreground transition-transform ${showReleaseNotes ? "rotate-180" : ""}`} />
          </span>
        </button>
        {showReleaseNotes && <div className="mt-3 space-y-3 border-t border-sidebar-border pt-3">
          <div>
            <p dir="ltr" className="text-[11px] font-extrabold text-primary">MADARIK V2.2 · 08/12/2026</p>
            <p className="mt-1 text-xs leading-6 text-sidebar-foreground/80">إضافة سجل إصدارات قابل للفتح من القائمة الجانبية، مع توضيح رقم النسخة الحالية وتفاصيل التحديثات.</p>
          </div>
          <div>
            <p dir="ltr" className="text-[11px] font-extrabold text-sidebar-foreground">MADARIK V2.1</p>
            <p className="mt-1 text-xs leading-6 text-sidebar-foreground/80">تطوير الحضور والانصراف، احتساب مستحقات البصمة، خصومات التأخير، وتذكيرات الدوام وإشعارات المهام بعد البصمة.</p>
          </div>
        </div>}
      </div>
    </div>
  </div>;
}

function RoleSwitcher() {
  const { role } = useRole();
  const { t } = useLanguage();
  const { membership, workspaces, switchWorkspace, signOut } = useAuth();
  if (!role) return null;
  return <div className="flex items-center gap-2">
    {workspaces.length > 1 ? <select aria-label={t("تبديل الشركة")} value={membership?.companyId ?? ""} onChange={(e) => switchWorkspace(e.target.value)} className="max-w-36 rounded-xl bg-secondary px-2 py-2 text-xs font-semibold text-secondary-foreground">{workspaces.map((item) => <option key={item.companyId} value={item.companyId}>{item.companyName}</option>)}</select> : <span className="hidden max-w-36 truncate rounded-xl bg-secondary px-3 py-2 text-xs font-semibold text-secondary-foreground sm:inline">{membership?.companyName ?? ""}</span>}
    <span className="rounded-xl bg-secondary px-3 py-2 text-xs font-semibold text-secondary-foreground">{t(roleLabels[role])}</span>
    <button onClick={() => void signOut()} className="rounded-xl border px-3 py-2 text-xs font-semibold hover:bg-muted">{t("خروج")}</button>
  </div>;
}

function EmployeeAccountShortcut() {
  const { membership, user } = useAuth();
  const { role } = useRole();
  const [displayName, setDisplayName] = useState("");
  const [avatarUrl, setAvatarUrl] = useState("");
  useEffect(() => {
    let active = true;
    if (!membership || !user || (role !== "agent" && role !== "supervisor")) { setDisplayName(""); setAvatarUrl(""); return; }
    void supabase.from("profiles").select("display_name,avatar_path").eq("id", user.id).maybeSingle()
      .then(async ({ data, error }) => {
        if (!active || error) return;
        setDisplayName(data?.display_name || "حسابي");
        if (data?.avatar_path) {
          const { data: signed } = await supabase.storage.from("employee-photos").createSignedUrl(data.avatar_path, 3600);
          if (active) setAvatarUrl(signed?.signedUrl || "");
        } else setAvatarUrl("");
      });
    return () => { active = false; };
  }, [membership?.companyId, user?.id, role]);
  if (role !== "agent" && role !== "supervisor") return null;
  return <Link to="/employee-account" className="flex min-w-0 items-center gap-2 rounded-xl border border-primary/20 bg-primary/5 px-3 py-2 text-xs font-bold text-primary transition-colors hover:bg-primary/10">
    {avatarUrl ? <img src={avatarUrl} alt="" className="size-6 shrink-0 rounded-full object-cover"/> : <WalletCards className="size-4 shrink-0"/>}
    <span className="max-w-28 truncate">كشف راتبي</span>
  </Link>;
}

function BottomNavigation({ path, onMenuClick }: { path: string; onMenuClick: () => void }) {
  const { role } = useRole();
  const items = [
    { to: "/", label: "الرئيسية", icon: Home, active: path === "/" },
    { to: "/tickets", label: "التذاكر", icon: Ticket, active: path === "/tickets" },
    { to: "/inbox", label: "الرسائل", icon: Inbox, active: path === "/inbox", featured: true },
    { to: "/daily-orders", label: "طلبات اليوم", icon: ClipboardList, active: path === "/daily-orders" },
    { to: "/tasks", label: "مهام", icon: ClipboardList, active: path === "/tasks", purple: true },
    { to: "/team-chat", label: "الدردشة", icon: MessageCircle, active: path === "/team-chat" },
  ] as const;

  return (
    <nav aria-label="التنقل الرئيسي" className="fixed inset-x-0 bottom-0 z-30 border-t border-border bg-background/95 px-2 pt-2 shadow-[0_-8px_24px_-18px_rgba(0,0,0,0.25)] backdrop-blur-lg pb-[max(env(safe-area-inset-bottom),0.5rem)] lg:hidden">
      <div className={`mx-auto grid max-w-xl ${role === "agent" || role === "supervisor" ? "grid-cols-8" : "grid-cols-7"} items-end gap-0.5`}>
        <button type="button" onClick={onMenuClick} aria-label="فتح القائمة" className="flex min-h-[3.5rem] flex-col items-center justify-center gap-1 rounded-xl text-xs font-bold text-muted-foreground transition-colors hover:text-primary">
          <Menu className="size-5" strokeWidth={2.2} />
          <span>القائمة</span>
        </button>
        {(role === "agent" || role === "supervisor") && <Link to="/employee-account" aria-label="كشف راتبي" className="flex min-h-[3.5rem] flex-col items-center justify-center gap-1 rounded-xl text-xs font-bold text-primary">
          <WalletCards className="size-5" strokeWidth={2.2}/>
          <span>كشف راتبي</span>
        </Link>}
        {items.map((item) => {
          const Icon = item.icon;
          return (
            <Link key={item.to} to={item.to} aria-current={item.active ? "page" : undefined}
              className={item.featured
                ? "relative -mt-7 flex min-h-[4.5rem] flex-col items-center justify-end gap-1 text-xs font-extrabold text-primary"
                : `flex min-h-[3.5rem] flex-col items-center justify-center gap-1 rounded-xl text-xs font-bold transition-colors ${item.active || ("purple" in item && item.purple) ? "text-primary" : "text-muted-foreground"}`}>
              <span className={item.featured
                ? `grid size-[3.65rem] place-items-center rounded-full border-[5px] border-background shadow-lg ${item.active ? "bg-primary text-primary-foreground" : "bg-primary/10 text-primary"}`
                : ""}>
                <Icon className={item.featured ? "size-8" : "size-5"} strokeWidth={item.active ? 2.6 : 2} />
              </span>
              <span>{item.label}</span>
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
  useEffect(() => setOpen(false), [path]);
  if (!role && !isPlatformAdmin) return null;
  return <div dir={direction} className="min-h-screen bg-background font-sans text-foreground">
    <aside className="fixed inset-y-0 start-0 z-30 hidden w-64 border-e border-sidebar-border bg-sidebar lg:block"><Sidebar logoUrl={logoUrl}/></aside>
    {open&&<div className="fixed inset-0 z-40 lg:hidden"><button aria-label="إغلاق القائمة" className="absolute inset-0 bg-foreground/30" onClick={()=>setOpen(false)}/><aside className="absolute inset-y-0 start-0 flex w-72 max-w-[88vw] flex-col overflow-hidden bg-sidebar shadow-card"><button aria-label="إغلاق" onClick={()=>setOpen(false)} className="absolute end-3 top-[max(env(safe-area-inset-top),0.75rem)] z-10 rounded-xl bg-background/90 p-2.5 shadow-sm hover:bg-muted"><X className="size-4"/></button><Sidebar mobile onNavigate={()=>setOpen(false)} logoUrl={logoUrl}/></aside></div>}
    <div className="min-w-0 overflow-x-clip lg:ps-64"><header className="sticky top-0 z-20 border-b bg-background/85 backdrop-blur-md lg:border-0 lg:bg-transparent lg:backdrop-blur-none lg:static"><div className="mx-auto flex min-h-[4.5rem] max-w-6xl translate-y-[5mm] items-center lg:translate-y-0 justify-between gap-3 px-4 py-4 sm:px-6 lg:px-8 lg:pt-6"><div className="flex min-w-0 items-center gap-3"><div className="flex min-w-0 items-center gap-2 lg:hidden"><img src="/madarik-logo.svg" alt="مدارك" className="size-7 shrink-0 object-contain"/><div className="min-w-0 leading-tight"><p className="truncate text-xs font-extrabold">مدارك</p><p dir="ltr" className="text-[9px] font-bold tracking-wider text-muted-foreground">MADARIK</p></div></div><EmployeeAccountShortcut/></div><div className="flex shrink-0 items-center gap-2"><RoleSwitcher/></div></div></header><main className="mx-auto max-w-6xl px-4 pb-[calc(11rem+env(safe-area-inset-bottom))] pt-4 sm:px-6 lg:px-8 lg:pb-16">{children}</main></div><BottomNavigation path={path} onMenuClick={()=>setOpen(true)}/></div>;
}

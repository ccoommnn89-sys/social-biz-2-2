import { createFileRoute } from "@tanstack/react-router";
import { getArabicErrorMessage } from "@/lib/error-messages";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Card, Page, PageHeader, Pill, SectionTitle } from "@/components/app/ui";
import { useAuth } from "@/lib/auth";
import { useRole } from "@/lib/role";
import { supabase } from "@/lib/supabase";
import { recordAudit } from "@/lib/audit";
import { pageHead } from "@/lib/seo";

export const Route = createFileRoute("/customers")({
  head: () => pageHead("إدارة الزبائن", "ملفات زبائن موحدة لكل شركة."),
  component: CustomersPage,
});

type Customer = {
  id: string;
  full_name: string;
  phone: string | null;
  email: string | null;
  source: string;
  notes: string | null;
  tags: string[];
  assigned_to: string | null;
  created_at: string;
};
type CustomerOrderMetric = {
  completedOrders: number;
  totalIQD: number;
  totalUSD: number;
  lastOrderAt: string | null;
};
const sources: [string, string][] = [
  ["manual", "إضافة يدوية"], ["instagram", "Instagram"], ["facebook", "Facebook"],
  ["whatsapp", "WhatsApp"], ["tiktok", "TikTok"], ["website", "الموقع"],
  ["phone", "اتصال"], ["referral", "ترشيح"],
];
const sourceLabel = (value: string) => sources.find(([key]) => key === value)?.[1] ?? value;

function CustomersPage() {
  const { membership, user } = useAuth();
  const { role } = useRole();
  const canManage = role === "manager" || role === "supervisor";
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [customerMetrics, setCustomerMetrics] = useState<Record<string, CustomerOrderMetric>>({});
  const [search, setSearch] = useState("");
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [source, setSource] = useState("manual");
  const [notes, setNotes] = useState("");
  const [tags, setTags] = useState("");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const load = useCallback(async () => {
    if (!membership) return;
    setLoading(true);
    const { data, error: fetchError } = await supabase
      .from("customers")
      .select("id,full_name,phone,email,source,notes,tags,assigned_to,created_at")
      .eq("company_id", membership.companyId)
      .order("updated_at", { ascending: false })
      .limit(500);
    if (fetchError) {
      setError(getArabicErrorMessage(fetchError));
    } else {
      const customerRows = (data ?? []) as Customer[];
      setCustomers(customerRows);
      const { data: orderRows, error: orderError } = await supabase.from("orders")
        .select("customer_id,status,total_amount,currency_code,created_at")
        .eq("company_id", membership.companyId)
        .not("customer_id", "is", null)
        .order("created_at", { ascending: false })
        .limit(5000);
      if (orderError) {
        setCustomerMetrics({});
        setError((previous) => previous || getArabicErrorMessage(orderError));
      } else {
        const metrics: Record<string, CustomerOrderMetric> = {};
        for (const order of orderRows ?? []) {
          if (!order.customer_id) continue;
          const metric = metrics[order.customer_id] ?? {
            completedOrders: 0, totalIQD: 0, totalUSD: 0, lastOrderAt: null,
          };
          if (!metric.lastOrderAt) metric.lastOrderAt = order.created_at;
          if (order.status === "completed") {
            metric.completedOrders += 1;
            const amount = Number(order.total_amount) || 0;
            if (order.currency_code === "IQD") metric.totalIQD += amount;
            if (order.currency_code === "USD") metric.totalUSD += amount;
          }
          metrics[order.customer_id] = metric;
        }
        setCustomerMetrics(metrics);
      }
    }
    setLoading(false);
  }, [membership]);

  useEffect(() => { void load(); }, [load]);

  const visible = useMemo(() => {
    const term = search.trim().toLocaleLowerCase();
    if (!term) return customers;
    return customers.filter((customer) =>
      customer.full_name.toLocaleLowerCase().includes(term) ||
      (customer.phone ?? "").toLowerCase().includes(term) ||
      (customer.email ?? "").toLowerCase().includes(term) ||
      customer.tags.some((tag) => tag.toLocaleLowerCase().includes(term))
    );
  }, [customers, search]);

  async function createCustomer(event: React.FormEvent) {
    event.preventDefault();
    if (!membership || !user) return;
    if (name.trim().length < 2) { setError("اكتب اسم الزبون بشكل صحيح."); return; }
    setBusy(true); setError(""); setNotice("");
    const cleanPhone = phone.trim();
    let customerId: string | null = null;
    if (cleanPhone) {
      const { data: existing, error: lookupError } = await supabase
        .from("customers").select("id").eq("company_id", membership.companyId)
        .eq("phone", cleanPhone).limit(1).maybeSingle();
      if (lookupError) {
        setError(getArabicErrorMessage(lookupError)); setBusy(false); return;
      }
      customerId = existing?.id ?? null;
    }
    if (customerId) {
      setError("يوجد ملف زبون بنفس رقم الهاتف. ابحث عنه في القائمة لتجنب تكرار السجل.");
      setBusy(false); return;
    }
    const tagList = [...new Set(tags.split(",").map((tag) => tag.trim()).filter(Boolean))].slice(0, 12);
    const { data, error: insertError } = await supabase.from("customers").insert({
      company_id: membership.companyId,
      created_by: user.id,
      full_name: name.trim(),
      phone: cleanPhone || null,
      email: email.trim() || null,
      source,
      notes: notes.trim() || null,
      tags: tagList,
    }).select("id").single();
    if (insertError) setError(getArabicErrorMessage(insertError));
    else {
      await recordAudit(membership.companyId, "إضافة ملف زبون", "customer", data.id, { source });
      setName(""); setPhone(""); setEmail(""); setNotes(""); setTags(""); setSource("manual");
      setNotice("تم إنشاء ملف الزبون وحفظه داخل مساحة الشركة.");
      await load();
    }
    setBusy(false);
  }

  return (
    <Page>
      <PageHeader title="إدارة الزبائن" subtitle="ملف موحد لكل زبون، مع بيانات التواصل والملاحظات والتصنيفات." />
      {error && <p role="alert" className="rounded-xl bg-destructive/10 px-3 py-2 text-xs text-destructive">{error}</p>}
      {notice && <p role="status" className="rounded-xl bg-success-soft px-3 py-2 text-xs text-success">{notice}</p>}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        <Card className="border-border/70 shadow-sm"><p className="text-xs text-muted-foreground">إجمالي الزبائن</p><p className="mt-1 text-2xl font-extrabold">{customers.length}</p></Card>
        <Card className="border-border/70 shadow-sm"><p className="text-xs text-muted-foreground">لديهم رقم هاتف</p><p className="mt-1 text-2xl font-extrabold">{customers.filter((item) => item.phone).length}</p></Card>
        <Card className="border-border/70 shadow-sm"><p className="text-xs text-muted-foreground">ملفات مع تصنيفات</p><p className="mt-1 text-2xl font-extrabold">{customers.filter((item) => item.tags.length > 0).length}</p></Card>
      </div>
      {canManage && <Card className="border-border/70 shadow-sm">
        <SectionTitle title="إضافة زبون جديد" hint="يُحفظ داخل مساحة الشركة الحالية" />
        <form onSubmit={(event) => void createCustomer(event)} className="grid gap-2 sm:grid-cols-2">
          <input required minLength={2} value={name} onChange={(event) => setName(event.target.value)} placeholder="اسم الزبون" className="rounded-xl border border-border/80 bg-background px-3 py-3 text-sm transition-colors focus-visible:border-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/15" />
          <input value={phone} onChange={(event) => setPhone(event.target.value)} placeholder="رقم الهاتف" inputMode="tel" className="rounded-xl border border-border/80 bg-background px-3 py-3 text-sm transition-colors focus-visible:border-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/15" />
          <input value={email} onChange={(event) => setEmail(event.target.value)} placeholder="البريد الإلكتروني (اختياري)" type="email" className="rounded-xl border border-border/80 bg-background px-3 py-3 text-sm transition-colors focus-visible:border-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/15" />
          <select value={source} onChange={(event) => setSource(event.target.value)} className="rounded-xl border border-border/80 bg-background px-3 py-3 text-sm transition-colors focus-visible:border-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/15">
            {sources.map(([key, label]) => <option key={key} value={key}>{label}</option>)}
          </select>
          <input value={tags} onChange={(event) => setTags(event.target.value)} placeholder="تصنيفات مفصولة بفاصلة، مثل: VIP، مهتم" className="rounded-xl border border-border/80 bg-background px-3 py-3 text-sm transition-colors focus-visible:border-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/15 sm:col-span-2" />
          <textarea value={notes} onChange={(event) => setNotes(event.target.value)} rows={3} placeholder="ملاحظات واحتياجات الزبون..." className="rounded-xl border border-border/80 bg-background px-3 py-3 text-sm transition-colors focus-visible:border-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/15 sm:col-span-2" />
          <button disabled={busy} className="rounded-xl bg-primary px-5 py-3 text-sm font-bold text-primary-foreground disabled:opacity-50 sm:col-span-2">
            {busy ? "جارٍ الحفظ..." : "حفظ ملف الزبون"}
          </button>
        </form>
      </Card>}
      <section>
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <SectionTitle title="ملفات الزبائن" hint={loading ? "جارٍ التحميل..." : visible.length + " ملف"} />
          <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="بحث بالاسم أو الهاتف أو التصنيف" className="w-full max-w-sm rounded-xl border bg-background px-3 py-2.5 text-sm" />
        </div>
        <div className="grid gap-3 md:grid-cols-2">
          {visible.map((customer) => <Card key={customer.id}>
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0"><p className="truncate font-bold">{customer.full_name}</p><p className="mt-1 text-xs text-muted-foreground">{sourceLabel(customer.source)}</p></div>
              <Pill tone={customer.assigned_to ? "success" : "muted"}>{customer.assigned_to ? "مسند لموظف" : "غير مسند"}</Pill>
            </div>
            {customer.phone && <p dir="ltr" className="mt-3 text-start text-sm">{customer.phone}</p>}
            {customer.email && <p dir="ltr" className="mt-1 break-all text-start text-xs text-muted-foreground">{customer.email}</p>}
            {customer.notes && <p className="mt-3 whitespace-pre-wrap text-sm text-muted-foreground">{customer.notes}</p>}
            {customer.tags.length > 0 && <div className="mt-3 flex flex-wrap gap-1.5">{customer.tags.map((tag) => <Pill key={tag}>{tag}</Pill>)}</div>}
            {(() => {
              const metric = customerMetrics[customer.id];
              if (!metric) return <p className="mt-3 rounded-xl bg-muted/50 p-2.5 text-[11px] text-muted-foreground">بصمة الزبون: لا توجد طلبات مرتبطة بهذا الملف بعد.</p>;
              return <div className="mt-3 rounded-xl border border-primary/15 bg-primary/5 p-3">
                <div className="mb-2 flex items-center gap-2"><span className="text-xs font-extrabold">بصمة الزبون الذكية</span><Pill tone="info">من سجل الطلبات</Pill></div>
                <div className="grid grid-cols-2 gap-2 text-xs">
                  <div><p className="text-muted-foreground">طلبات مكتملة</p><p className="mt-1 font-extrabold tabular-nums">{metric.completedOrders}</p></div>
                  <div><p className="text-muted-foreground">آخر طلب مسجل</p><p className="mt-1 font-bold">{metric.lastOrderAt ? new Date(metric.lastOrderAt).toLocaleDateString("ar-IQ") : "لا يوجد"}</p></div>
                  <div><p className="text-muted-foreground">قيمة الطلبات المكتملة IQD</p><p className="mt-1 font-extrabold tabular-nums">{metric.totalIQD.toLocaleString("en-US")}</p></div>
                  <div><p className="text-muted-foreground">قيمة الطلبات المكتملة USD</p><p className="mt-1 font-extrabold tabular-nums">{metric.totalUSD.toLocaleString("en-US")}</p></div>
                </div>
                <p className="mt-2 text-[10px] leading-5 text-muted-foreground">القيمة مجموع الطلبات المكتملة المرتبطة بهذا الملف، وليست صافي تحصيل بعد الاسترجاعات.</p>
              </div>;
            })()}
            <p className="mt-3 text-[11px] text-muted-foreground">تاريخ الإضافة: {new Date(customer.created_at).toLocaleDateString("ar-IQ")}</p>
          </Card>)}
        </div>
        {!loading && visible.length === 0 && <Card className="border-border/70 shadow-sm"><p className="py-5 text-center text-sm text-muted-foreground">{customers.length ? "ماكو نتائج تطابق البحث." : "ماكو ملفات زبائن بعد. أضف أول زبون للبدء."}</p></Card>}
      </section>
      <Card className="border-border/70 shadow-sm"><p className="text-sm font-semibold">وضع التجربة</p><p className="mt-2 text-xs leading-6 text-muted-foreground">ملفات الزبائن محفوظة فعلياً في قاعدة بيانات الشركة ومحمية بصلاحيات الشركة. ربط المحادثات الخارجية والاستيراد التلقائي يبقى غير مفعل إلى أن تكتمل موافقات وربط المنصات الرسمية.</p></Card>
    </Page>
  );
}

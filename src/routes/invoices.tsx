import { createFileRoute } from "@tanstack/react-router";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Copy, FileText, RefreshCw, Search, Share2 } from "lucide-react";
import { Card, Page, PageHeader, Pill, SectionTitle } from "@/components/app/ui";
import { useAuth } from "@/lib/auth";
import { useRole } from "@/lib/role";
import { supabase } from "@/lib/supabase";
import { getArabicErrorMessage } from "@/lib/error-messages";
import { pageHead } from "@/lib/seo";

export const Route = createFileRoute("/invoices")({
  head: () => pageHead("الفواتير", "عرض الفواتير المحفوظة للطلبات ونسخها أو مشاركتها."),
  component: InvoicesPage,
});

type InvoiceOrder = {
  id: string;
  order_number: number;
  customer_name: string | null;
  customer_phone: string | null;
  delivery_address: string | null;
  total_amount: number;
  currency_code: string;
  status: string;
  payment_status: string;
  invoice_text: string;
  invoice_prepared_at: string | null;
  created_at: string;
};

const statusLabels: Record<string, string> = {
  new: "جديد", processing: "قيد التجهيز", ready: "جاهز", completed: "مكتمل", cancelled: "ملغي",
};
const paymentLabels: Record<string, string> = {
  unpaid: "غير مدفوع", partial: "مدفوع جزئياً", paid: "مدفوع", refunded: "مسترجع",
};
const money = (value: number, currency: string) =>
  Number(value).toLocaleString("en-US", { maximumFractionDigits: 2 }) + " " + currency;

function InvoicesPage() {
  const { membership, user } = useAuth();
  const { role } = useRole();
  const [orders, setOrders] = useState<InvoiceOrder[]>([]);
  const [search, setSearch] = useState("");
  const [selectedId, setSelectedId] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const load = useCallback(async () => {
    if (!membership?.companyId) {
      setOrders([]);
      setLoading(false);
      return;
    }
    setLoading(true);
    setError("");
    const rows: InvoiceOrder[] = [];
    const pageSize = 500;
    for (let offset = 0; ; offset += pageSize) {
      let query = supabase.from("orders")
        .select("id,order_number,customer_name,customer_phone,delivery_address,total_amount,currency_code,status,payment_status,invoice_text,invoice_prepared_at,created_at")
        .eq("company_id", membership.companyId)
        .not("invoice_text", "is", null)
        .order("invoice_prepared_at", { ascending: false, nullsFirst: false })
        .order("created_at", { ascending: false })
        .range(offset, offset + pageSize - 1);
      if (role === "agent" && user) {
        query = query.eq(membership.employeeType === "electronic" ? "created_by" : "assigned_to", user.id);
      }
      const { data, error: fetchError } = await query;
      if (fetchError) {
        setError(getArabicErrorMessage(fetchError));
        setOrders([]);
        setLoading(false);
        return;
      }
      const page = (data ?? []) as InvoiceOrder[];
      rows.push(...page);
      if (page.length < pageSize) break;
    }
    setOrders(rows);
    setLoading(false);
  }, [membership?.companyId, membership?.employeeType, role, user?.id]);

  useEffect(() => { void load(); }, [load]);

  const visibleOrders = useMemo(() => {
    const term = search.trim().toLocaleLowerCase();
    if (!term) return orders;
    return orders.filter((order) =>
      String(order.order_number).includes(term) ||
      (order.customer_name ?? "").toLocaleLowerCase().includes(term) ||
      (order.customer_phone ?? "").includes(term)
    );
  }, [orders, search]);

  async function copyInvoice(order: InvoiceOrder) {
    try {
      await navigator.clipboard.writeText(order.invoice_text);
      setNotice("تم نسخ فاتورة الطلب #" + order.order_number + ".");
    } catch {
      setError("تعذر النسخ من المتصفح. افتح الفاتورة واضغط مطولاً على النص لنسخه.");
    }
  }

  async function shareInvoice(order: InvoiceOrder) {
    setError("");
    try {
      if (navigator.share) {
        await navigator.share({ title: "فاتورة الطلب #" + order.order_number, text: order.invoice_text });
        setNotice("تم فتح خيارات المشاركة.");
      } else {
        await navigator.clipboard.writeText(order.invoice_text);
        setNotice("جهازك لا يدعم المشاركة المباشرة هنا؛ تم نسخ نص الفاتورة.");
      }
    } catch (shareError) {
      if (shareError instanceof Error && shareError.name === "AbortError") return;
      setError("تعذرت المشاركة. تقدر تنسخ نص الفاتورة وترسله يدوياً.");
    }
  }

  return <Page>
    <PageHeader title="الفواتير" subtitle="الفواتير المحفوظة مع الطلبات. افتح أي فاتورة وانسخ نصها أو شاركه مع الزبون." />
    <div className="mb-4 grid grid-cols-2 gap-3">
      <Card><p className="text-xs text-muted-foreground">عدد الفواتير</p><p className="mt-2 text-2xl font-black">{orders.length.toLocaleString("en-US")}</p></Card>
      <Card><p className="text-xs text-muted-foreground">الفواتير الظاهرة</p><p className="mt-2 text-2xl font-black">{visibleOrders.length.toLocaleString("en-US")}</p></Card>
    </div>
    <section>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <SectionTitle title="سجل الفواتير" hint={loading ? "جارٍ التحديث..." : visibleOrders.length + " فاتورة"} />
        <button type="button" onClick={() => void load()} disabled={loading} className="inline-flex items-center gap-2 rounded-xl border px-3 py-2 text-sm font-bold disabled:opacity-50">
          <RefreshCw className={"size-4 text-sky-500 " + (loading ? "animate-spin" : "")} /> تحديث
        </button>
      </div>
      <div className="relative mb-3">
        <Search className="absolute right-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
        <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="ابحث برقم الفاتورة أو اسم الزبون أو الهاتف" className="w-full rounded-xl border bg-background py-3 pe-10 ps-3 text-sm" />
      </div>
      {error && <Card><p className="text-sm text-destructive">{error}</p></Card>}
      {notice && <Card><p className="text-sm text-primary">{notice}</p></Card>}
      {loading && <Card><p className="py-5 text-center text-sm text-muted-foreground">جارٍ تحميل الفواتير...</p></Card>}
      {!loading && !error && visibleOrders.length === 0 && <Card>
        <div className="flex flex-col items-center py-8 text-center">
          <FileText className="size-9 text-sky-500" />
          <p className="mt-3 font-bold">{orders.length ? "ما لقينا فاتورة تطابق البحث" : "ماكو فواتير محفوظة حالياً"}</p>
          <p className="mt-1 text-xs text-muted-foreground">الفاتورة تظهر هنا بعد إنشاء الطلب وحفظ نص الفاتورة بنجاح.</p>
        </div>
      </Card>}
      <div className="grid gap-3 md:grid-cols-2">
        {visibleOrders.map((order) => {
          const expanded = selectedId === order.id;
          return <Card key={order.id}>
            <button type="button" onClick={() => setSelectedId(expanded ? "" : order.id)} aria-expanded={expanded} className="w-full text-start">
              <div className="flex items-start justify-between gap-2">
                <div><p className="font-extrabold">فاتورة الطلب #{order.order_number}</p><p className="mt-1 text-sm text-muted-foreground">{order.customer_name || "زبون غير مسجل"}</p></div>
                <Pill tone={order.payment_status === "paid" ? "success" : "warning"}>{paymentLabels[order.payment_status] ?? order.payment_status}</Pill>
              </div>
              <div className="mt-3 flex items-center justify-between gap-2">
                <span className="text-xs text-muted-foreground">{order.customer_phone || "بدون رقم هاتف"}</span>
                <strong>{money(Number(order.total_amount), order.currency_code)}</strong>
              </div>
              <div className="mt-2 flex items-center justify-between gap-2">
                <span className="text-xs text-muted-foreground">حالة الطلب: {statusLabels[order.status] ?? order.status}</span>
                <span className="text-xs font-bold text-primary">{expanded ? "إخفاء الفاتورة" : "عرض الفاتورة"}</span>
              </div>
            </button>
            {expanded && <>
              <div className="my-3 whitespace-pre-wrap rounded-xl border bg-muted/30 p-3 text-sm leading-7">{order.invoice_text}</div>
              {order.delivery_address && <p className="mb-2 text-xs text-muted-foreground">العنوان: {order.delivery_address}</p>}
              <p className="mb-3 text-[11px] text-muted-foreground">تاريخ الفاتورة: {new Date(order.invoice_prepared_at ?? order.created_at).toLocaleString("ar-IQ", { timeZone: "Asia/Baghdad" })}</p>
              <div className="flex flex-wrap gap-2">
                <button type="button" onClick={() => void copyInvoice(order)} className="inline-flex items-center gap-2 rounded-xl bg-primary px-3 py-2 text-sm font-bold text-primary-foreground"><Copy className="size-4 text-white" /> نسخ الفاتورة</button>
                <button type="button" onClick={() => void shareInvoice(order)} className="inline-flex items-center gap-2 rounded-xl border px-3 py-2 text-sm font-bold"><Share2 className="size-4 text-violet-500" /> مشاركة</button>
              </div>
            </>}
          </Card>;
        })}
      </div>
    </section>
  </Page>;
}

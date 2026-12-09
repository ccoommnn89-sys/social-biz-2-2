import { createFileRoute } from "@tanstack/react-router";
import { useCallback, useEffect, useMemo, useState } from "react";
import { CalendarDays, RefreshCw, Search } from "lucide-react";
import { Card, Page, PageHeader, Pill, SectionTitle } from "@/components/app/ui";
import { useAuth } from "@/lib/auth";
import { supabase } from "@/lib/supabase";
import { getArabicErrorMessage } from "@/lib/error-messages";
import { pageHead } from "@/lib/seo";

export const Route = createFileRoute("/daily-orders")({
  head: () => pageHead("طلبات اليوم", "جميع الطلبات التي تم إنشاؤها اليوم ضمن الشركة."),
  component: DailyOrdersPage,
});

type Order = {
  id: string; order_number: number; customer_name: string | null; customer_phone: string | null;
  delivery_address: string | null; status: string; payment_status: string; currency_code: string;
  total_amount: number; created_at: string; notes: string | null;
};
type OrderItem = { id: string; order_id: string; product_name: string; quantity: number; unit_price: number; line_total: number };

const statusLabels: Record<string, string> = {
  new: "جديد", processing: "قيد التجهيز", ready: "جاهز", completed: "مكتمل", cancelled: "ملغي",
};
const paymentLabels: Record<string, string> = {
  unpaid: "غير مدفوع", partial: "مدفوع جزئياً", paid: "مدفوع", refunded: "مسترجع",
};
const money = (value: number, currency: string) => `${Number(value).toLocaleString("en-US", { maximumFractionDigits: 2 })} ${currency}`;
const statusTone = (status: string): "primary" | "warning" | "success" | "danger" | "muted" =>
  status === "completed" || status === "ready" ? "success" : status === "cancelled" ? "danger" : status === "processing" ? "warning" : "primary";

function baghdadDayRange() {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Baghdad", year: "numeric", month: "2-digit", day: "2-digit",
  }).formatToParts(new Date());
  const values = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  const start = Date.UTC(Number(values.year), Number(values.month) - 1, Number(values.day)) - 3 * 60 * 60 * 1000;
  return { from: new Date(start).toISOString(), to: new Date(start + 24 * 60 * 60 * 1000).toISOString() };
}

function DailyOrdersPage() {
  const { membership } = useAuth();
  const [orders, setOrders] = useState<Order[]>([]);
  const [items, setItems] = useState<OrderItem[]>([]);
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    if (!membership?.companyId) { setOrders([]); setItems([]); setLoading(false); return; }
    setLoading(true);
    setError("");
    const range = baghdadDayRange();
    const rows: Order[] = [];
    const pageSize = 500;
    for (let offset = 0; ; offset += pageSize) {
      const { data, error: orderError } = await supabase.from("orders")
        .select("id,order_number,customer_name,customer_phone,delivery_address,status,payment_status,currency_code,total_amount,created_at,notes")
        .eq("company_id", membership.companyId)
        .gte("created_at", range.from).lt("created_at", range.to)
        .order("created_at", { ascending: false }).range(offset, offset + pageSize - 1);
      if (orderError) {
        setError(getArabicErrorMessage(orderError)); setOrders([]); setItems([]); setLoading(false); return;
      }
      const page = (data ?? []) as Order[];
      rows.push(...page);
      if (page.length < pageSize) break;
    }
    setOrders(rows);
    if (rows.length) {
      const allItems: OrderItem[] = [];
      for (let offset = 0; offset < rows.length; offset += 100) {
        const orderIds = rows.slice(offset, offset + 100).map((row) => row.id);
        const { data: itemRows, error: itemError } = await supabase.from("order_items")
          .select("id,order_id,product_name,quantity,unit_price,line_total")
          .eq("company_id", membership.companyId).in("order_id", orderIds)
          .order("created_at", { ascending: true });
        if (itemError) { setError(getArabicErrorMessage(itemError)); setItems([]); setLoading(false); return; }
        allItems.push(...((itemRows ?? []) as OrderItem[]));
      }
      setItems(allItems);
    } else setItems([]);
    setLoading(false);
  }, [membership?.companyId]);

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

  const totalIQD = orders.filter((order) => order.currency_code === "IQD").reduce((sum, order) => sum + Number(order.total_amount), 0);
  const totalUSD = orders.filter((order) => order.currency_code === "USD").reduce((sum, order) => sum + Number(order.total_amount), 0);
  const totalPieces = items.reduce((sum, item) => sum + Number(item.quantity), 0);

  return <Page>
    <PageHeader title="طلبات اليوم" subtitle="كل الطلبات التي تم رفعها اليوم حسب توقيت بغداد، مرتبة من الأحدث إلى الأقدم." />
    <div className="mb-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
      <Card><p className="text-xs text-muted-foreground">عدد الطلبات</p><p className="mt-2 text-2xl font-black">{orders.length}</p></Card>
      <Card><p className="text-xs text-muted-foreground">مجموع القطع</p><p className="mt-2 text-2xl font-black">{totalPieces.toLocaleString("en-US")}</p></Card>
      <Card><p className="text-xs text-muted-foreground">مجموع IQD</p><p className="mt-2 text-lg font-black">{money(totalIQD, "IQD")}</p></Card>
      <Card><p className="text-xs text-muted-foreground">مجموع USD</p><p className="mt-2 text-lg font-black">{money(totalUSD, "USD")}</p></Card>
    </div>
    <section>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <SectionTitle title="قائمة طلبات اليوم" hint={loading ? "جارٍ التحديث..." : `${visibleOrders.length} طلب`} />
        <button type="button" onClick={() => void load()} disabled={loading} className="inline-flex items-center gap-2 rounded-xl border px-3 py-2 text-sm font-bold disabled:opacity-50"><RefreshCw className={`size-4 text-sky-500 ${loading ? "animate-spin" : ""}`} /> تحديث</button>
      </div>
      <div className="relative mb-3">
        <Search className="absolute right-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
        <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="ابحث برقم الطلب أو اسم الزبون أو الهاتف" className="w-full rounded-xl border bg-background py-3 pe-10 ps-3 text-sm" />
      </div>
      {error && <Card><p className="text-sm text-destructive">{error}</p></Card>}
      {loading && <Card><p className="py-5 text-center text-sm text-muted-foreground">جارٍ تحميل طلبات اليوم...</p></Card>}
      {!loading && !error && visibleOrders.length === 0 && <Card><div className="flex flex-col items-center py-8 text-center"><CalendarDays className="size-9 text-sky-500" /><p className="mt-3 font-bold">ماكو طلبات لليوم</p><p className="mt-1 text-xs text-muted-foreground">أي طلب جديد ينضاف اليوم راح يظهر هنا.</p></div></Card>}
      <div className="grid gap-3 md:grid-cols-2">
        {visibleOrders.map((order) => {
          const lines = items.filter((item) => item.order_id === order.id);
          return <Card key={order.id}>
            <div className="flex items-start justify-between gap-2">
              <div><p className="font-extrabold">طلب #{order.order_number}</p><p className="mt-1 text-sm text-muted-foreground">{order.customer_name || "زبون غير مسجل"}</p></div>
              <Pill tone={statusTone(order.status)}>{statusLabels[order.status] ?? order.status}</Pill>
            </div>
            {order.customer_phone && <p className="mt-2 text-xs text-muted-foreground">الهاتف: {order.customer_phone}</p>}
            {order.delivery_address && <p className="mt-1 text-xs text-muted-foreground">العنوان: {order.delivery_address}</p>}
            <div className="my-3 space-y-2 border-y py-3">
              {lines.map((item) => <div key={item.id} className="flex justify-between gap-3 text-xs"><span>{item.product_name} × {Number(item.quantity).toLocaleString("en-US")}</span><span className="shrink-0 font-semibold">{money(Number(item.line_total), order.currency_code)}</span></div>)}
              {!lines.length && <p className="text-xs text-muted-foreground">لا توجد تفاصيل أصناف لهذا الطلب.</p>}
            </div>
            <div className="flex items-center justify-between gap-2"><span className="text-xs text-muted-foreground">المجموع</span><strong>{money(Number(order.total_amount), order.currency_code)}</strong></div>
            <div className="mt-2 flex items-center justify-between gap-2"><span className="text-xs text-muted-foreground">الدفع</span><Pill tone={order.payment_status === "paid" ? "success" : "warning"}>{paymentLabels[order.payment_status] ?? order.payment_status}</Pill></div>
            {order.notes && <p className="mt-2 text-xs text-muted-foreground">{order.notes}</p>}
            <p className="mt-3 text-[11px] text-muted-foreground">{new Date(order.created_at).toLocaleString("ar-IQ", { timeZone: "Asia/Baghdad" })}</p>
          </Card>;
        })}
      </div>
    </section>
  </Page>;
}

import { createFileRoute } from "@tanstack/react-router";
import { useCallback, useEffect, useState } from "react";
import { Card, Page, PageHeader, Pill, SectionTitle } from "@/components/app/ui";
import { useAuth } from "@/lib/auth";
import { useRole } from "@/lib/role";
import { supabase } from "@/lib/supabase";
import { recordAudit } from "@/lib/audit";
import { getArabicErrorMessage } from "@/lib/error-messages";
import { pageHead } from "@/lib/seo";

export const Route = createFileRoute("/order-tracking")({
  head: () => pageHead("استفسارات الطلبات", "البحث عن طلب الزبون وتنسيق الرد مع موظف الحضور."),
  component: OrderTrackingPage,
});

type Order = {
  id: string; order_number: number; customer_id: string | null; customer_name: string | null;
  customer_phone: string | null; delivery_address: string | null; status: string;
  delivery_status: string; fulfillment_type: string; payment_status: string;
  total_amount: number; currency_code: string; created_at: string; notes: string | null;
};
type Item = { id: string; product_name: string; quantity: number; unit_price: number; line_total: number };
type InquiryEvent = { id: string; status: string; note: string | null; created_by: string | null; created_at: string };

const orderStatusLabel: Record<string, string> = {
  new: "جديد", processing: "قيد التجهيز", ready: "جاهز", completed: "مكتمل", cancelled: "ملغي",
};
const deliveryStatusLabel: Record<string, string> = {
  pending: "بانتظار التوصيل", assigned: "تم تسليمه للمندوب", picked_up: "المندوب استلم الطلب",
  delivered: "تم التسليم", failed: "تعذر التسليم",
};
const paymentLabel: Record<string, string> = {
  unpaid: "غير مدفوع", partial: "مدفوع جزئياً", paid: "مدفوع", refunded: "مسترجع",
};
const fulfillmentLabel: Record<string, string> = {
  delivery: "توصيل", pickup: "استلام من المحل", dine_in: "داخل المحل",
};

function OrderTrackingPage() {
  const { membership, user } = useAuth();
  const { role } = useRole();
  const [phone, setPhone] = useState("");
  const [orderNumber, setOrderNumber] = useState("");
  const [orders, setOrders] = useState<Order[]>([]);
  const [selectedId, setSelectedId] = useState("");
  const [items, setItems] = useState<Item[]>([]);
  const [events, setEvents] = useState<InquiryEvent[]>([]);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [staffReply, setStaffReply] = useState("");
  const [customerReply, setCustomerReply] = useState("");

  const selectedOrder = orders.find((order) => order.id === selectedId) ?? null;

  const searchOrders = useCallback(async () => {
    if (!membership || !phone.trim() || !orderNumber.trim()) {
      setError("أدخل رقم هاتف الزبون ورقم الطلب معاً.");
      return;
    }
    const parsedOrderNumber = Number(orderNumber.trim());
    if (!Number.isSafeInteger(parsedOrderNumber) || parsedOrderNumber <= 0) {
      setError("رقم الطلب غير صحيح.");
      return;
    }
    const digits = phone.trim().replace(/[^0-9]/g, "");
    if (digits.length < 7) {
      setError("رقم الهاتف قصير. تأكد من الرقم وحاول مرة ثانية.");
      return;
    }
    setLoading(true); setError(""); setNotice(""); setSelectedId(""); setItems([]); setEvents([]);
    const phoneVariants = new Set([digits]);
    if (digits.startsWith("964") && digits.length >= 10) phoneVariants.add("0" + digits.slice(3));
    if (digits.startsWith("0") && digits.length >= 10) phoneVariants.add("964" + digits.slice(1));
    if (digits.startsWith("7") && digits.length >= 9) { phoneVariants.add("0" + digits); phoneVariants.add("964" + digits); }
    const phoneFilter = [...phoneVariants].map((value) => "customer_phone.ilike.%"+value+"%").join(",");
    const { data, error: searchError } = await supabase.from("orders")
      .select("id,order_number,customer_id,customer_name,customer_phone,delivery_address,status,delivery_status,fulfillment_type,payment_status,total_amount,currency_code,created_at,notes")
      .eq("company_id", membership.companyId)
      .eq("order_number", parsedOrderNumber)
      .or(phoneFilter)
      .order("created_at", { ascending: false }).limit(50);
    if (searchError) {
      setError(getArabicErrorMessage(searchError)); setOrders([]);
    } else {
      setOrders((data ?? []) as Order[]);
      if (!data?.length) setNotice("ما لقينا طلب بهذا الرقم. تأكد من الرقم أو راجع إذا الطلب مسجل برقم آخر.");
    }
    setLoading(false);
  }, [membership, phone, orderNumber]);

  const loadSelected = useCallback(async () => {
    if (!membership || !selectedId) return;
    setError("");
    const [itemResult, eventResult] = await Promise.all([
      supabase.from("order_items").select("id,product_name,quantity,unit_price,line_total")
        .eq("company_id", membership.companyId).eq("order_id", selectedId),
      supabase.from("company_order_delivery_events")
        .select("id,status,note,created_by,created_at").eq("company_id", membership.companyId)
        .eq("order_id", selectedId).order("created_at", { ascending: false }).limit(100),
    ]);
    if (itemResult.error || eventResult.error) {
      setError(getArabicErrorMessage(itemResult.error ?? eventResult.error!));
      setItems([]); setEvents([]);
      return;
    }
    setItems((itemResult.data ?? []) as Item[]);
    setEvents((eventResult.data ?? []) as InquiryEvent[]);
  }, [membership, selectedId]);

  useEffect(() => { void loadSelected(); }, [loadSelected]);

  useEffect(() => {
    if (!membership?.companyId || !selectedId) return;
    const channel = supabase.channel("customer-order-inquiry-" + selectedId)
      .on("postgres_changes", { event: "*", schema: "public", table: "orders", filter: "id=eq." + selectedId }, () => { void searchOrders(); void loadSelected(); })
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "company_order_delivery_events", filter: "order_id=eq." + selectedId }, () => { void loadSelected(); })
      .subscribe();
    return () => { void supabase.removeChannel(channel); };
  }, [membership?.companyId, selectedId, searchOrders, loadSelected]);

  async function addStaffUpdate(kind: "handoff" | "reply" | "informed") {
    if (!membership || !user || !selectedOrder) return;
    if (kind === "reply" && !staffReply.trim()) { setError("اكتب جواب موظف الحضور أولاً."); return; }
    if (kind === "informed" && !customerReply.trim()) { setError("اكتب الرد الذي أرسلته للزبون أولاً."); return; }
    const note = kind === "handoff"
      ? "إحالة استفسار الزبون إلى موظف الحضور للاستعلام عن الطلب."
      : kind === "reply"
        ? "إفادة موظف الحضور: " + staffReply.trim()
        : "تم إبلاغ الزبون: " + customerReply.trim();
    setBusy(true); setError(""); setNotice("");
    const { error: insertError } = await supabase.from("company_order_delivery_events").insert({
      company_id: membership.companyId, order_id: selectedOrder.id,
      status: selectedOrder.delivery_status || "pending", source: "staff",
      note, created_by: user.id,
    });
    if (insertError) setError(getArabicErrorMessage(insertError));
    else {
      await recordAudit(membership.companyId, "تحديث استفسار زبون عن طلب", "order", selectedOrder.id, { kind });
      if (kind === "reply") setStaffReply("");
      if (kind === "informed") setCustomerReply("");
      setNotice(kind === "handoff" ? "تم تسجيل إحالة الاستفسار لموظف الحضور." : kind === "reply" ? "تم حفظ إفادة موظف الحضور." : "تم تسجيل إبلاغ الزبون.");
      await loadSelected();
    }
    setBusy(false);
  }

  const makeReply = () => {
    if (!selectedOrder) return;
    const itemText = items.map((item) => item.product_name + " × " + item.quantity).join("، ");
    setCustomerReply(
      "أستاذنا العزيز، نعتذر عن التأخير. بخصوص طلبك رقم #" + selectedOrder.order_number +
      (itemText ? " (" + itemText + ")" : "") + "، آخر تحديث: " +
      (selectedOrder.status === "processing" ? "طلبك قيد التجهيز" :
       selectedOrder.status === "ready" ? "طلبك جاهز" :
       selectedOrder.status === "completed" ? "الطلب مكتمل" :
       selectedOrder.status === "cancelled" ? "الطلب ملغي" :
       orderStatusLabel[selectedOrder.status] ?? selectedOrder.status) +
      ". " + (staffReply.trim() || "فريقنا يتابع طلبك وسنوافيك بالتحديث المؤكد.")
    );
  };

  return <Page>
    <PageHeader title="متابعة طلب زبون" description="ابحث برقم هاتف الزبون، راجع طلبه، وسجّل الاستفسار مع موظف الحضور والرد النهائي." />
    {error && <Card><p className="text-sm font-semibold text-destructive">{error}</p></Card>}
    {notice && <Card><p className="text-sm font-semibold text-success">{notice}</p></Card>}
    <Card>
      <SectionTitle title="البحث عن طلب الزبون" hint="رقم الهاتف + رقم الطلب" />
      <form onSubmit={(event) => { event.preventDefault(); void searchOrders(); }} className="mt-3 flex flex-col gap-2 sm:flex-row">
        <input value={phone} onChange={(event) => setPhone(event.target.value)} inputMode="tel" placeholder="أدخل رقم هاتف الزبون" className="min-w-0 flex-1 rounded-xl border bg-background px-4 py-3 text-sm" />
        <input value={orderNumber} onChange={(event) => setOrderNumber(event.target.value.replace(/[^0-9]/g, ""))} inputMode="numeric" placeholder="رقم الطلب" className="min-w-0 flex-1 rounded-xl border bg-background px-4 py-3 text-sm" />
        <button disabled={loading || !phone.trim() || !orderNumber.trim()} className="rounded-xl bg-primary px-5 py-3 text-sm font-bold text-primary-foreground disabled:opacity-50">{loading ? "جارٍ البحث..." : "بحث عن الطلب"}</button>
      </form>
      <p className="mt-2 text-xs text-muted-foreground">لازم يطابق رقم الهاتف ورقم الطلب معاً حتى ما تختلط طلبات الزبون إذا عنده أكثر من طلب.</p>
    </Card>

    {orders.length > 0 && <Card>
      <SectionTitle title="طلبات هذا الزبون" hint={orders.length + " طلب"} />
      <div className="mt-3 space-y-2">
        {orders.map((order) => <button key={order.id} type="button" onClick={() => setSelectedId(order.id)}
          className={"w-full rounded-xl border p-3 text-start " + (selectedId === order.id ? "border-primary bg-primary/5" : "bg-card")}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <strong className="text-sm">طلب #{order.order_number}</strong>
            <Pill tone={order.status === "completed" ? "success" : order.status === "cancelled" ? "danger" : "warning"}>{orderStatusLabel[order.status] ?? order.status}</Pill>
          </div>
          <p className="mt-1 text-sm">{order.customer_name || "زبون" } · {order.customer_phone || phone}</p>
          <p className="mt-1 text-xs text-muted-foreground">{new Date(order.created_at).toLocaleString("ar-IQ")} · {Number(order.total_amount).toLocaleString("en-US")} {order.currency_code}</p>
        </button>)}
      </div>
    </Card>}

    {selectedOrder && <>
      <Card>
        <SectionTitle title={"تفاصيل الطلب #" + selectedOrder.order_number} hint="بيانات الطلب المسجلة" />
        <div className="mt-3 grid gap-2 sm:grid-cols-2">
          <p className="text-sm"><span className="text-muted-foreground">اسم الزبون: </span><strong>{selectedOrder.customer_name || "غير مسجل"}</strong></p>
          <p className="text-sm"><span className="text-muted-foreground">الهاتف: </span><strong dir="ltr">{selectedOrder.customer_phone || phone}</strong></p>
          <p className="text-sm"><span className="text-muted-foreground">حالة الطلب: </span><strong>{orderStatusLabel[selectedOrder.status] ?? selectedOrder.status}</strong></p>
          <p className="text-sm"><span className="text-muted-foreground">حالة التوصيل: </span><strong>{deliveryStatusLabel[selectedOrder.delivery_status] ?? selectedOrder.delivery_status}</strong></p>
          <p className="text-sm"><span className="text-muted-foreground">الدفع: </span><strong>{paymentLabel[selectedOrder.payment_status] ?? selectedOrder.payment_status}</strong></p>
          <p className="text-sm"><span className="text-muted-foreground">طريقة الاستلام: </span><strong>{fulfillmentLabel[selectedOrder.fulfillment_type] ?? selectedOrder.fulfillment_type}</strong></p>
          <p className="text-sm sm:col-span-2"><span className="text-muted-foreground">العنوان: </span>{selectedOrder.delivery_address || "غير مسجل"}</p>
          <p className="text-sm sm:col-span-2"><span className="text-muted-foreground">ملاحظات الطلب: </span>{selectedOrder.notes || "لا توجد ملاحظات"}</p>
        </div>
        <div className="mt-4 rounded-xl bg-secondary/50 p-3">
          <strong className="text-sm">الأصناف المطلوبة</strong>
          {items.length ? <div className="mt-2 space-y-2">{items.map((item) => <div key={item.id} className="flex justify-between gap-3 text-sm"><span>{item.product_name} × {item.quantity}</span><strong>{Number(item.line_total).toLocaleString("en-US")} {selectedOrder.currency_code}</strong></div>)}</div> : <p className="mt-2 text-xs text-muted-foreground">لا توجد أصناف مسجلة لهذا الطلب.</p>}
          <div className="mt-3 border-t pt-2 text-sm font-extrabold">الإجمالي: {Number(selectedOrder.total_amount).toLocaleString("en-US")} {selectedOrder.currency_code}</div>
        </div>
      </Card>

      <Card>
        <SectionTitle title="التنسيق مع موظف الحضور" hint="تحديث يدوي داخل مدارك" />
        <p className="mt-2 text-sm text-muted-foreground">الموظف الإلكتروني يحيل الاستفسار، وموظف الحضور يتأكد من حالة الطلب داخل الشركة أو يتصل بالمسؤول عنه، ثم يسجل الإفادة هنا.</p>
        <button type="button" disabled={busy} onClick={() => void addStaffUpdate("handoff")} className="mt-3 w-full rounded-xl border border-primary/40 px-4 py-3 text-sm font-bold text-primary disabled:opacity-50">إحالة الاستفسار إلى موظف الحضور</button>
        <div className="mt-4 space-y-2">
          <label className="block text-sm font-semibold">إفادة موظف الحضور عن الطلب</label>
          <textarea value={staffReply} onChange={(event) => setStaffReply(event.target.value)} maxLength={1000} rows={3} placeholder="مثلاً: الطلب بعده قيد التجهيز، أو طلع مع المندوب، أو صار تأخير..." className="w-full rounded-xl border bg-background px-3 py-3 text-sm" />
          <button type="button" disabled={busy || !staffReply.trim()} onClick={() => void addStaffUpdate("reply")} className="w-full rounded-xl bg-primary px-4 py-3 text-sm font-bold text-primary-foreground disabled:opacity-50">حفظ رد موظف الحضور</button>
        </div>
      </Card>

      <Card>
        <SectionTitle title="الرد على الزبون" hint="بعد التأكد من المعلومة" />
        <button type="button" onClick={makeReply} className="rounded-lg border px-3 py-2 text-xs font-semibold">تجهيز رد مقترح من تفاصيل الطلب</button>
        <textarea value={customerReply} onChange={(event) => setCustomerReply(event.target.value)} maxLength={1500} rows={4} placeholder="اكتب الرد النهائي للزبون بعد استلام إفادة موظف الحضور..." className="mt-3 w-full rounded-xl border bg-background px-3 py-3 text-sm" />
        <div className="mt-2 grid gap-2 sm:grid-cols-2">
          <button type="button" disabled={!customerReply.trim()} onClick={() => { void navigator.clipboard?.writeText(customerReply); setNotice("تم نسخ الرد. تقدر ترسله للزبون من المحادثة."); }} className="rounded-xl border px-4 py-3 text-sm font-bold disabled:opacity-50">نسخ الرد للزبون</button>
          <button type="button" disabled={busy || !customerReply.trim()} onClick={() => void addStaffUpdate("informed")} className="rounded-xl bg-primary px-4 py-3 text-sm font-bold text-primary-foreground disabled:opacity-50">تسجيل أن الزبون تم إبلاغه</button>
        </div>
      </Card>

      <Card>
        <SectionTitle title="سجل التواصل والاستفسار" hint={events.length + " تحديث"} />
        <div className="mt-3 space-y-3">
          {events.map((event) => <div key={event.id} className="border-s-2 border-primary/30 ps-3">
            <p className="text-[11px] text-muted-foreground">{new Date(event.created_at).toLocaleString("ar-IQ")}</p>
            <p className="mt-1 whitespace-pre-wrap text-sm">{event.note || deliveryStatusLabel[event.status] || event.status}</p>
          </div>)}
          {!events.length && <p className="py-4 text-center text-xs text-muted-foreground">ماكو تواصل مسجل لهذا الطلب لحد الآن.</p>}
        </div>
      </Card>
    </>}
  </Page>;
}

import { createFileRoute } from "@tanstack/react-router";
import { getArabicErrorMessage } from "@/lib/error-messages";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Card, Page, PageHeader, Pill, SectionTitle } from "@/components/app/ui";
import { useAuth } from "@/lib/auth";
import { useRole } from "@/lib/role";
import { supabase } from "@/lib/supabase";
import { recordAudit } from "@/lib/audit";
import { pageHead } from "@/lib/seo";

export const Route = createFileRoute("/orders")({
  head: () => pageHead("الطلبات والمبيعات", "إنشاء الطلبات ومتابعة التنفيذ والدفع."),
  component: OrdersPage,
});

type Product = { id: string; name: string; price: number; currency_code: string; is_active: boolean };
type Customer = { id: string; full_name: string; phone: string | null };
type Member = { user_id: string; role: string; employee_type: "electronic" | "onsite"; display_name: string | null };
type OrderItem = { id: string; order_id: string; product_id: string | null; variant_id: string | null; product_name: string; unit_price: number; quantity: number; line_total: number };
type OrderItemReturn = { id: string; order_id: string; order_item_id: string; quantity: number; reason: string | null; created_at: string };
type OrderPayment = { id: string; order_id: string; amount: number; currency_code: string; payment_method: string; created_at: string };
type OrderRefund = { id: string; order_id: string; payment_id: string; amount: number; currency_code: string; refund_method: string; reason: string | null; created_at: string };
type DeliveryEvent = { id: string; order_id: string; status: string; source: string; note: string | null; location_text: string | null; created_at: string; created_by: string | null };
type Order = {
  id: string; order_number: number; customer_id: string | null; status: string;
  payment_status: string; currency_code: string; total_amount: number;
  notes: string | null; assigned_to: string | null; created_by: string; customer_name: string | null; customer_phone: string | null; delivery_address: string | null; fulfillment_type: string; delivery_status: string; inventory_applied_at: string | null; table_label: string | null; kitchen_status: string; created_at: string; branch_id: string;
  invoice_text: string | null; invoice_prepared_at: string | null;
};
type ProductVariant = { id: string; product_id: string; sku: string | null; size_label: string | null; color_label: string | null; price: number; stock_quantity: number; is_active: boolean };
type DraftItem = { mode: "catalog" | "manual"; product_id: string; variant_id: string; quantity: string; manual_name: string; manual_price: string; size_label: string };
const emptyDraftItem = (): DraftItem => ({ mode: "catalog", product_id: "", variant_id: "", quantity: "1", manual_name: "", manual_price: "0", size_label: "" });
const statuses = [
  ["new", "جديد", "primary"], ["processing", "قيد التجهيز", "warning"],
  ["ready", "جاهز", "success"], ["completed", "مكتمل", "success"], ["cancelled", "ملغي", "danger"],
] as const;
const payments = [["unpaid", "غير مدفوع"], ["partial", "مدفوع جزئياً"], ["paid", "مدفوع"], ["refunded", "مسترجع"]] as const;
const statusLabel = (value: string) => statuses.find((x) => x[0] === value)?.[1] ?? value;
const statusTone = (value: string): "primary" | "warning" | "success" | "danger" | "muted" =>
  statuses.find((x) => x[0] === value)?.[2] as "primary" | "warning" | "success" | "danger" | undefined ?? "muted";
const paymentLabel = (value: string) => payments.find((x) => x[0] === value)?.[1] ?? value;
const paymentMethodLabel = (value: string) => ({ cash: "نقداً", card: "بطاقة", bank_transfer: "تحويل مصرفي", wallet: "محفظة إلكترونية", other: "أخرى" }[value] ?? value);
const deliveryStatuses = [["pending", "بانتظار المندوب"], ["assigned", "تم تعيين المندوب"], ["picked_up", "استلم المندوب الطلب"], ["delivered", "تم التسليم"], ["failed", "تعذر التسليم"]] as const;
const deliveryLabel = (value: string) => deliveryStatuses.find((x) => x[0] === value)?.[1] ?? value;

function OrdersPage() {
  const { membership, user } = useAuth();
  const { role } = useRole();
  const canManage = role === "manager" || role === "supervisor";
  const canCollectPayments = role === "manager";
  const canRecordAssignedPayment = role === "agent" && membership?.employeeType === "onsite";
  const isOnlineAgent = role === "agent" && membership?.employeeType === "electronic";
  const canCreateOrder = canManage || isOnlineAgent;
  const [orders, setOrders] = useState<Order[]>([]);
  const [isRestaurant, setIsRestaurant] = useState(false);
  const [fulfillmentType, setFulfillmentType] = useState("delivery");
  const [tableLabel, setTableLabel] = useState("");
  const [items, setItems] = useState<OrderItem[]>([]);
  const [paymentsByOrder, setPaymentsByOrder] = useState<Record<string, OrderPayment[]>>({});
  const [refundsByOrder, setRefundsByOrder] = useState<Record<string, OrderRefund[]>>({});
  const [deliveryEventsByOrder, setDeliveryEventsByOrder] = useState<Record<string, DeliveryEvent[]>>({});
  const [deliveryRecipients, setDeliveryRecipients] = useState<Record<string, string>>({});
  const [deliveryProofNotes, setDeliveryProofNotes] = useState<Record<string, string>>({});
  const [deliveryProofLocations, setDeliveryProofLocations] = useState<Record<string, string>>({});
  const [busyDeliveryProof, setBusyDeliveryProof] = useState<string | null>(null);
  const [returnsByOrder, setReturnsByOrder] = useState<Record<string, OrderItemReturn[]>>({});
  const [returnQuantities, setReturnQuantities] = useState<Record<string, string>>({});
  const [returnReasons, setReturnReasons] = useState<Record<string, string>>({});
  const [busyReturnItem, setBusyReturnItem] = useState<string | null>(null);
  const [refundAmounts, setRefundAmounts] = useState<Record<string, string>>({});
  const [refundMethods, setRefundMethods] = useState<Record<string, string>>({});
  const [refundReasons, setRefundReasons] = useState<Record<string, string>>({});
  const [busyRefundPayment, setBusyRefundPayment] = useState<string | null>(null);
  const [paymentAmounts, setPaymentAmounts] = useState<Record<string, string>>({});
  const [paymentMethods, setPaymentMethods] = useState<Record<string, string>>({});
  const [paymentRequestKeys, setPaymentRequestKeys] = useState<Record<string, string>>({});
  const [busyPaymentOrder, setBusyPaymentOrder] = useState<string | null>(null);
  const [products, setProducts] = useState<Product[]>([]);
  const [productVariants, setProductVariants] = useState<ProductVariant[]>([]);
  const [isFashion, setIsFashion] = useState(false);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [members, setMembers] = useState<Member[]>([]);
  const [customerId, setCustomerId] = useState("");
  const [customerName, setCustomerName] = useState("");
  const [customerPhone, setCustomerPhone] = useState("");
  const [deliveryAddress, setDeliveryAddress] = useState("");
  const [assignedTo, setAssignedTo] = useState("");
  const [currency, setCurrency] = useState("IQD");
  const [notes, setNotes] = useState("");
  const [draftItems, setDraftItems] = useState<DraftItem[]>([emptyDraftItem()]);
  const [invoicePreview, setInvoicePreview] = useState("");
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const load = useCallback(async () => {
    if (!membership) return;
    setLoading(true); setError("");
    const { data: businessUnits } = await supabase.from("company_business_units").select("category_code").eq("company_id", membership.companyId);
    setIsRestaurant((businessUnits ?? []).some((unit) => unit.category_code === "food_restaurants"));
    setIsFashion((businessUnits ?? []).some((unit) => unit.category_code === "fashion"));
    let query = supabase.from("orders")
      .select("id,order_number,customer_id,status,payment_status,currency_code,total_amount,notes,assigned_to,created_by,customer_name,customer_phone,delivery_address,fulfillment_type,delivery_status,inventory_applied_at,table_label,kitchen_status,created_at,invoice_text,invoice_prepared_at,branch_id")
      .eq("company_id", membership.companyId).order("created_at", { ascending: false }).limit(250);
    if (role === "agent" && user) query = query.eq(membership.employeeType === "electronic" ? "created_by" : "assigned_to", user.id);
    const { data, error: fetchError } = await query;
    if (fetchError) { setError(getArabicErrorMessage(fetchError)); setOrders([]); setItems([]); setLoading(false); return; }
    const rows = (data ?? []) as Order[];
    setOrders(rows);
    if (rows.length) {
      const { data: itemRows, error: itemError } = await supabase.from("order_items")
        .select("id,order_id,product_id,variant_id,product_name,unit_price,quantity,line_total")
        .eq("company_id", membership.companyId).in("order_id", rows.map((row) => row.id));
      if (itemError) setError(getArabicErrorMessage(itemError));
      else setItems((itemRows ?? []) as OrderItem[]);
    } else setItems([]);
    if (rows.length) {
      const { data: eventRows, error: eventError } = await supabase.from("company_order_delivery_events")
        .select("id,order_id,status,source,note,location_text,created_at,created_by")
        .eq("company_id", membership.companyId).in("order_id", rows.map((row) => row.id))
        .order("created_at", { ascending: false }).limit(1000);
      if (eventError) setError((current) => current || getArabicErrorMessage(eventError));
      else {
        const grouped: Record<string, DeliveryEvent[]> = {};
        for (const event of (eventRows ?? []) as DeliveryEvent[]) (grouped[event.order_id] ??= []).push(event);
        setDeliveryEventsByOrder(grouped);
      }
    } else setDeliveryEventsByOrder({});
    if (canCollectPayments && rows.length) {
      const restoredKeys: Record<string, string> = {};
      const restoredAmounts: Record<string, string> = {};
      const restoredMethods: Record<string, string> = {};
      for (const row of rows) {
        try {
          const saved = JSON.parse(localStorage.getItem("madarik:order-payment:" + membership.companyId + ":" + row.id) ?? "null");
          if (saved?.idempotencyKey) restoredKeys[row.id] = saved.idempotencyKey;
          if (saved?.amount) restoredAmounts[row.id] = String(saved.amount);
          if (saved?.paymentMethod) restoredMethods[row.id] = saved.paymentMethod;
        } catch { /* Ignore unavailable or malformed local retry state. */ }
      }
      setPaymentRequestKeys((current) => ({ ...current, ...restoredKeys }));
      setPaymentAmounts((current) => ({ ...current, ...restoredAmounts }));
      setPaymentMethods((current) => ({ ...current, ...restoredMethods }));
      const { data: paymentRows, error: paymentError } = await supabase.from("company_order_payments")
        .select("id,order_id,amount,currency_code,payment_method,created_at")
        .eq("company_id", membership.companyId).in("order_id", rows.map((row) => row.id))
        .order("created_at", { ascending: false });
      if (paymentError) setError(getArabicErrorMessage(paymentError));
      else {
        const grouped: Record<string, OrderPayment[]> = {};
        for (const payment of (paymentRows ?? []) as OrderPayment[]) (grouped[payment.order_id] ??= []).push(payment);
        setPaymentsByOrder(grouped);
        if (canCollectPayments) {
          const { data: returnRows, error: returnError } = await supabase.from("company_order_item_returns")
            .select("id,order_id,order_item_id,quantity,reason,created_at")
            .eq("company_id", membership.companyId).in("order_id", rows.map((row) => row.id))
            .order("created_at", { ascending: false });
          if (returnError) setError(getArabicErrorMessage(returnError));
          else {
            const returnGroups: Record<string, OrderItemReturn[]> = {};
            for (const itemReturn of (returnRows ?? []) as OrderItemReturn[]) (returnGroups[itemReturn.order_id] ??= []).push(itemReturn);
            setReturnsByOrder(returnGroups);
          }
        } else setReturnsByOrder({});
        const { data: refundRows, error: refundError } = await supabase.from("company_order_payment_refunds")
          .select("id,order_id,payment_id,amount,currency_code,refund_method,reason,created_at")
          .eq("company_id", membership.companyId).in("order_id", rows.map((row) => row.id))
          .order("created_at", { ascending: false });
        if (refundError) setError(getArabicErrorMessage(refundError));
        else {
          const refundGroups: Record<string, OrderRefund[]> = {};
          for (const refund of (refundRows ?? []) as OrderRefund[]) (refundGroups[refund.order_id] ??= []).push(refund);
          setRefundsByOrder(refundGroups);
        }
      }
    } else { setPaymentsByOrder({}); setRefundsByOrder({}); setReturnsByOrder({}); }
    setLoading(false);
  }, [membership, role, user, canCollectPayments]);

  useEffect(() => { void load(); }, [load]);
  useEffect(() => {
    if (!membership || !canCreateOrder) return;
    Promise.all([
      canCreateOrder ? supabase.from("products").select("id,name,price,currency_code,is_active").eq("company_id", membership.companyId).eq("is_active", true).order("name") : Promise.resolve({data:[],error:null}),
      canManage ? supabase.from("customers").select("id,full_name,phone").eq("company_id", membership.companyId).order("full_name").limit(500) : Promise.resolve({data:[],error:null}),
      supabase.from("company_members").select("user_id,role,employee_type").eq("company_id", membership.companyId),
      supabase.from("product_variants").select("id,product_id,sku,size_label,color_label,price,stock_quantity,is_active").eq("company_id", membership.companyId),
    ]).then(async ([p, c, m, v]) => {
      if (p.error || c.error || m.error || v.error) { setError(p.error?.message ?? c.error?.message ?? m.error?.message ?? v.error?.message ?? "تعذر تحميل بيانات الطلب"); return; }
      setProducts((p.data ?? []) as Product[]);
      setCustomers((c.data ?? []) as Customer[]);
      setProductVariants((v.data ?? []) as ProductVariant[]);
      const ids = (m.data ?? []).map((row) => row.user_id);
      if (ids.length) {
        const { data: profiles } = await supabase.from("profiles").select("id,display_name").in("id", ids);
        setMembers((m.data ?? []).map((row) => ({
          user_id: row.user_id, role: row.role, employee_type: row.employee_type,
          display_name: profiles?.find((profile) => profile.id === row.user_id)?.display_name ?? null,
        })) as Member[]);
      }
    });
  }, [membership, canManage, canCreateOrder]);

  const visibleOrders = useMemo(() => {
    const term = search.trim().toLocaleLowerCase();
    return orders.filter((order) => {
      const customer = customers.find((item) => item.id === order.customer_id);
      const matchesText = !term || String(order.order_number).includes(term) ||
        (customer?.full_name ?? order.customer_name ?? "").toLocaleLowerCase().includes(term) ||
        (customer?.phone ?? order.customer_phone ?? "").includes(term);
      return matchesText && (statusFilter === "all" || order.status === statusFilter);
    });
  }, [orders, customers, search, statusFilter]);

  const currencyProducts = products.filter((product) => product.currency_code === currency);
  const draftTotal = draftItems.reduce((sum, item) => {
    const quantity = Number(item.quantity);
    if (!Number.isFinite(quantity) || quantity <= 0) return sum;
    if (item.mode === "manual") {
      const price = Number(item.manual_price);
      return sum + (Number.isFinite(price) && price >= 0 ? price * quantity : 0);
    }
    const product = products.find((row) => row.id === item.product_id);
    const variant = productVariants.find((row) => row.id === item.variant_id && row.product_id === item.product_id);
    return sum + (product ? Number(variant?.price ?? product.price) * quantity : 0);
  }, 0);
  const sum = (code: string) => orders.filter((order) => order.currency_code === code && order.status !== "cancelled")
    .reduce((total, order) => total + Number(order.total_amount), 0);

  async function createOrder(event: React.FormEvent) {
    event.preventDefault();
    if (!membership || !user || !canCreateOrder) return;
    if (isOnlineAgent && (!customerName.trim() || !customerPhone.trim() || !assignedTo)) {
      setError("موظف الأونلاين يحتاج اسم الزبون ورقم هاتفه واختيار موظف حضوري."); return;
    }
    const cleanItems = draftItems.filter((item) => Number(item.quantity) > 0 && (
      item.mode === "manual" ? item.manual_name.trim() : item.product_id
    )).map((item) => item.mode === "manual"
      ? { product_name: item.manual_name.trim(), unit_price: Number(item.manual_price), quantity: Number(item.quantity), ...(item.size_label.trim() ? { size_label: item.size_label.trim() } : {}) }
      : { product_id: item.product_id, quantity: Number(item.quantity), ...(item.variant_id ? { variant_id: item.variant_id } : {}) });
    if (draftItems.some((item) => item.mode === "manual" && item.manual_name.trim() &&
      (!Number.isFinite(Number(item.manual_price)) || Number(item.manual_price) < 0 || !Number.isFinite(Number(item.quantity)) || Number(item.quantity) <= 0))) {
      setError("تأكد من سعر وكمية كل منتج يدوي."); return;
    }
    if (isFashion && draftItems.some((item) => item.mode === "catalog" && item.product_id &&
      productVariants.some((variant) => variant.product_id === item.product_id) && !item.variant_id)) {
      setError("اختر المقاس أو اللون لكل منتج له متغيرات."); return;
    }
    if (!cleanItems.length) { setError("أضف منتجاً واحداً على الأقل وحدد الكمية."); return; }
    if (cleanItems.length > 50) { setError("الحد الأعلى 50 صنفاً في الطلب الواحد."); return; }
    setBusy(true); setError(""); setNotice(""); setInvoicePreview("");
    const { data, error: createError } = await supabase.rpc("create_company_order_with_delivery", {
      p_company_id: membership.companyId,
      p_customer_id: canManage ? customerId || null : null,
      p_currency_code: currency,
      p_notes: notes.trim() || null,
      p_items: cleanItems,
      p_assigned_to: assignedTo || null,
      p_customer_name: customerName.trim() || null,
      p_customer_phone: customerPhone.trim() || null,
      p_delivery_address: deliveryAddress.trim() || null,
    });
    if (createError) {
      setError(getArabicErrorMessage(createError));
    } else {
      let serviceDetailsSaved = true;
      let invoiceSaved = false;
      let followUpError = "";
      if (isRestaurant && !isOnlineAgent) {
        const { error: detailsError } = await supabase.rpc("update_restaurant_order_details", {
          p_order_id: data, p_fulfillment_type: fulfillmentType,
          p_table_label: fulfillmentType === "dine_in" ? tableLabel.trim() || null : null, p_kitchen_status: null,
        });
        if (detailsError) { serviceDetailsSaved = false; followUpError = "تم إنشاء الطلب، لكن تعذر حفظ نوع الخدمة: " + detailsError.message; }
      }
      await recordAudit(membership.companyId, "إنشاء طلب جديد", "order", data, {
        customer_id: canManage ? customerId || null : null, item_count: cleanItems.length, currency,
        fulfillment_type: isRestaurant ? fulfillmentType : null,
      });
      const [orderResult, lineResult] = await Promise.all([
        supabase.from("orders").select("order_number,customer_name,customer_phone,delivery_address,total_amount,currency_code")
          .eq("company_id", membership.companyId).eq("id", data).single(),
        supabase.from("order_items").select("product_name,quantity,unit_price,line_total")
          .eq("company_id", membership.companyId).eq("order_id", data).order("created_at"),
      ]);
      if (orderResult.error || lineResult.error || !orderResult.data) {
        followUpError = "تم إنشاء الطلب، لكن تعذر تجهيز نسخة الفاتورة. الطلب محفوظ ويمكن فتحه من سجل الطلبات.";
      } else {
        const savedOrder = orderResult.data;
        const savedLines = lineResult.data ?? [];
        const quantityTotal = savedLines.reduce((total, line) => total + Number(line.quantity), 0);
        const money = (value: number) => Number(value).toLocaleString("en-US");
        const invoiceText = [
          "فاتورة طلب", "مدارك MADARIK", "",
          "اسم الزبون: " + (savedOrder.customer_name || "غير مسجل"),
          "رقم الهاتف: " + (savedOrder.customer_phone || "غير مسجل"),
          "العنوان: " + (savedOrder.delivery_address || "غير مسجل"),
          "رقم الطلب: " + savedOrder.order_number, "", "تفاصيل المنتجات:",
          ...savedLines.flatMap((line, index) => [
            (index + 1) + ". " + line.product_name,
            "العدد: " + money(Number(line.quantity)),
            "سعر القطعة: " + money(Number(line.unit_price)) + " " + savedOrder.currency_code,
            "المجموع: " + money(Number(line.line_total)) + " " + savedOrder.currency_code, "",
          ]),
          "مجموع القطع: " + money(quantityTotal),
          "مجموع الحساب: " + money(Number(savedOrder.total_amount)) + " " + savedOrder.currency_code,
        ].join("\n");
        const { error: invoiceSaveError } = await supabase.rpc("save_company_order_invoice", {
          p_order_id: data, p_invoice_text: invoiceText,
        });
        if (invoiceSaveError) followUpError = "تم إنشاء الطلب، لكن تعذر حفظ نص الفاتورة: " + getArabicErrorMessage(invoiceSaveError);
        else { invoiceSaved = true; setInvoicePreview(invoiceText); }
      }
      setCustomerId(""); setCustomerName(""); setCustomerPhone(""); setDeliveryAddress(""); setAssignedTo(""); setNotes(""); setDraftItems([emptyDraftItem()]);
      setFulfillmentType("delivery"); setTableLabel("");
      await load();
      if (followUpError) setError(followUpError);
      if (serviceDetailsSaved && invoiceSaved) setNotice("تم إنشاء الطلب وحفظ الفاتورة داخله. تقدر تشارك نصها مع الزبون.");
    }
    setBusy(false);
  }

  async function updateKitchenStatus(order: Order, nextStatus: string) {
    if (!membership || !isRestaurant) return;
    setError(""); setNotice("");
    const { data, error: updateError } = await supabase.rpc("update_restaurant_order_details", {
      p_order_id: order.id, p_fulfillment_type: null, p_table_label: null, p_kitchen_status: nextStatus,
    });
    if (updateError) setError(getArabicErrorMessage(updateError));
    else if (!data) setError("تعذر تحديث حالة المطبخ.");
    else { setNotice("تم تحديث حالة تجهيز الطلب."); await load(); }
  }

  async function updateDeliveryStatus(order: Order, nextStatus: string) {
    if (!membership) return;
    setError(""); setNotice("");
    const { data, error: updateError } = await supabase.rpc("update_company_order_delivery_status", {
      p_order_id: order.id, p_delivery_status: nextStatus,
    });
    if (updateError) setError(getArabicErrorMessage(updateError));
    else if (!data) setError("تعذر تحديث حالة التوصيل.");
    else {
      const { error: eventError } = await supabase.from("company_order_delivery_events").insert({
        company_id: membership.companyId, order_id: order.id, branch_id: order.branch_id,
        status: nextStatus, source: role === "agent" && membership.employeeType === "onsite" ? "onsite_employee" : "staff",
        created_by: user?.id,
      });
      await recordAudit(membership.companyId, "تحديث حالة توصيل الطلب", "order", order.id, {
        from_status: order.delivery_status, to_status: nextStatus,
        delivery_event_saved: !eventError,
      });
      setNotice(eventError ? "تم تحديث حالة التوصيل، لكن تعذر حفظ حدث التتبع. راجع سجل النظام." : "تم تحديث حالة التوصيل وحفظها في سجل التتبع.");
      await load();
    }
  }

  async function recordDeliveryProof(order: Order) {
    if (!membership || !user || busyDeliveryProof) return;
    if (!(canManage || (role === "agent" && order.assigned_to === user.id && membership.employeeType === "onsite"))) return;
    const recipient = (deliveryRecipients[order.id] ?? "").trim();
    const note = (deliveryProofNotes[order.id] ?? "").trim();
    const location = (deliveryProofLocations[order.id] ?? "").trim();
    if (!recipient) { setError("اكتب اسم الشخص الذي استلم الطلب."); return; }
    if (recipient.length > 120 || note.length > 700 || location.length > 500) { setError("تجاوز أحد الحقول الحد المسموح."); return; }
    setBusyDeliveryProof(order.id); setError(""); setNotice("");
    const proofNote = ["المستلم: " + recipient, note ? "ملاحظة: " + note : ""].filter(Boolean).join("\n");
    const { error: insertError } = await supabase.from("company_order_delivery_events").insert({
      company_id: membership.companyId, order_id: order.id, branch_id: order.branch_id,
      status: "delivered",
      source: role === "agent" && membership.employeeType === "onsite" ? "onsite_employee" : "staff",
      note: proofNote, location_text: location || null, created_by: user.id,
    });
    if (insertError) {
      setError("تعذر حفظ إثبات الاستلام: " + getArabicErrorMessage(insertError));
      setBusyDeliveryProof(null); return;
    }
    await recordAudit(membership.companyId, "تسجيل إثبات استلام طلب", "order", order.id, {
      recipient, location_text: location || null, has_note: Boolean(note),
    });
    setDeliveryRecipients((current) => ({ ...current, [order.id]: "" }));
    setDeliveryProofNotes((current) => ({ ...current, [order.id]: "" }));
    setDeliveryProofLocations((current) => ({ ...current, [order.id]: "" }));
    setNotice("تم حفظ إثبات الاستلام في سجل التوصيل.");
    await load(); setBusyDeliveryProof(null);
  }

  async function updateOrder(order: Order, nextStatus: string) {
    if (!membership || !canManage) return;
    setError(""); setNotice("");
    const { data, error: updateError } = await supabase.rpc("update_company_order_status", {
      p_order_id: order.id, p_status: nextStatus, p_payment_status: null,
    });
    if (updateError) setError(getArabicErrorMessage(updateError));
    else if (!data) setError("تعذر تحديث الطلب أو لا تملك صلاحية الوصول إليه.");
    else {
      await recordAudit(membership.companyId, "تحديث حالة الطلب", "order", order.id, {
        from_status: order.status, to_status: nextStatus,
      });
      setNotice(nextStatus === "completed" ? "اكتمل الطلب وتم تطبيق حركة المخزون مرة واحدة." : "تم تحديث الطلب.");
      await load();
    }
  }

  async function recordOrderPayment(order: Order) {
    if (!membership || !(canCollectPayments || canRecordAssignedPayment) || busyPaymentOrder) return;
    const amount = Number(paymentAmounts[order.id] ?? (canRecordAssignedPayment ? String(order.total_amount) : ""));
    const paid = (paymentsByOrder[order.id] ?? []).reduce((sum, payment) => sum + Number(payment.amount), 0);
    const remaining = Math.max(0, Number(order.total_amount) - paid);
    if (!Number.isFinite(amount) || amount <= 0 || amount > remaining) { setError("أدخل مبلغاً صحيحاً لا يتجاوز المبلغ المتبقي."); return; }
    const storageKey = "madarik:order-payment:" + membership.companyId + ":" + order.id;
    let savedKey = "";
    try { savedKey = JSON.parse(localStorage.getItem(storageKey) ?? "null")?.idempotencyKey ?? ""; } catch { /* Ignore unavailable retry state. */ }
    const paymentMethod = paymentMethods[order.id] ?? "cash";
    const idempotencyKey = paymentRequestKeys[order.id] ?? savedKey ?? crypto.randomUUID();
    setPaymentRequestKeys((current) => ({ ...current, [order.id]: idempotencyKey }));
    try { localStorage.setItem(storageKey, JSON.stringify({ idempotencyKey, amount, paymentMethod })); } catch { /* Database idempotency remains active for this session. */ }
    setBusyPaymentOrder(order.id); setError(""); setNotice("");
    const { data, error: paymentError } = await supabase.rpc("record_company_order_payment", {
      p_order_id: order.id, p_amount: amount, p_payment_method: paymentMethod, p_idempotency_key: idempotencyKey,
    });
    let confirmed = !paymentError && Boolean(data);
    let confirmedAmount = amount;
    let confirmedMethod = paymentMethod;
    if ((paymentError || !data) && canCollectPayments) {
      const { data: retryCheck } = await supabase.from("company_order_payments")
        .select("id,order_id,amount,payment_method").eq("idempotency_key", idempotencyKey).maybeSingle();
      confirmed = retryCheck?.order_id === order.id;
      if (confirmed) {
        confirmedAmount = Number(retryCheck.amount);
        confirmedMethod = retryCheck.payment_method;
      }
    }
    if (!confirmed) { setError(paymentError ? getArabicErrorMessage(paymentError) : "تعذر تأكيد عملية التحصيل. أعد المحاولة بنفس البيانات."); await load(); setBusyPaymentOrder(null); return; }
    await recordAudit(membership.companyId, "تسجيل تحصيل طلب", "order", order.id, { amount: confirmedAmount, currency_code: order.currency_code, payment_method: confirmedMethod });
    try { localStorage.removeItem(storageKey); } catch { /* Ignore unavailable browser storage. */ }
    setPaymentAmounts((current) => ({ ...current, [order.id]: "" }));
    setPaymentRequestKeys((current) => { const next = { ...current }; delete next[order.id]; return next; });
    setNotice("تم تسجيل التحصيل وربطه بالإيرادات وتحديث حالة الدفع."); await load(); setBusyPaymentOrder(null);
  }

  async function recordOrderItemReturn(order: Order, item: OrderItem) {
    if (!membership || !canCollectPayments || busyReturnItem) return;
    const alreadyReturned = (returnsByOrder[order.id] ?? []).filter((entry) => entry.order_item_id === item.id).reduce((sum, entry) => sum + Number(entry.quantity), 0);
    const remaining = Math.max(0, Number(item.quantity) - alreadyReturned);
    const quantity = Number(returnQuantities[item.id] ?? "");
    if (!Number.isFinite(quantity) || quantity <= 0 || quantity > remaining) {
      setError("أدخل كمية صحيحة لا تتجاوز الكمية المتبقية للإرجاع."); return;
    }
    const storageKey = "madarik:order-item-return:" + membership.companyId + ":" + item.id;
    let saved: { idempotencyKey?: string; quantity?: number; reason?: string } | null = null;
    try { saved = JSON.parse(localStorage.getItem(storageKey) ?? "null"); } catch { /* Ignore unavailable retry state. */ }
    const reason = (returnReasons[item.id] ?? "").trim();
    const samePendingRequest = saved?.quantity === quantity && (saved?.reason ?? "") === reason;
    const idempotencyKey = samePendingRequest && saved?.idempotencyKey ? saved.idempotencyKey : crypto.randomUUID();
    try { localStorage.setItem(storageKey, JSON.stringify({ idempotencyKey, quantity, reason })); } catch { /* Database idempotency remains active. */ }
    setBusyReturnItem(item.id); setError(""); setNotice("");
    const { data, error: returnError } = await supabase.rpc("record_company_order_item_return", {
      p_order_item_id: item.id, p_quantity: quantity, p_reason: reason || null, p_idempotency_key: idempotencyKey,
    });
    let confirmed = !returnError && Boolean(data);
    if (returnError || !data) {
      const { data: retryCheck } = await supabase.from("company_order_item_returns")
        .select("id,order_id,order_item_id,quantity").eq("idempotency_key", idempotencyKey).maybeSingle();
      confirmed = retryCheck?.order_id === order.id && retryCheck?.order_item_id === item.id && Number(retryCheck.quantity) === quantity;
    }
    if (!confirmed) {
      setError(returnError ? getArabicErrorMessage(returnError) : "تعذر تأكيد إرجاع الصنف. أعد المحاولة بنفس البيانات.");
      await load(); setBusyReturnItem(null); return;
    }
    await recordAudit(membership.companyId, "إرجاع صنف إلى المخزون", "order", order.id, {
      order_item_id: item.id, product_id: item.product_id, variant_id: item.variant_id,
      quantity, reason: reason || null,
    });
    try { localStorage.removeItem(storageKey); } catch { /* Ignore unavailable browser storage. */ }
    setReturnQuantities((current) => ({ ...current, [item.id]: "" }));
    setReturnReasons((current) => ({ ...current, [item.id]: "" }));
    setNotice("تم تسجيل إرجاع الصنف وتحديث المخزون إذا كان تتبع مخزونه مفعّلاً.");
    await load(); setBusyReturnItem(null);
  }

  async function recordOrderPaymentRefund(order: Order, payment: OrderPayment) {
    if (!membership || !canCollectPayments || busyRefundPayment) return;
    const alreadyRefunded = (refundsByOrder[order.id] ?? []).filter((refund) => refund.payment_id === payment.id).reduce((sum, refund) => sum + Number(refund.amount), 0);
    const refundable = Math.max(0, Number(payment.amount) - alreadyRefunded);
    const amount = Number(refundAmounts[payment.id] ?? "");
    if (!Number.isFinite(amount) || amount <= 0 || amount > refundable) { setError("أدخل مبلغ استرجاع صحيحاً لا يتجاوز المتبقي لهذه الدفعة."); return; }
    const storageKey = "madarik:order-refund:" + membership.companyId + ":" + payment.id;
    let saved: { idempotencyKey?: string; amount?: number; refundMethod?: string; reason?: string } | null = null;
    try { saved = JSON.parse(localStorage.getItem(storageKey) ?? "null"); } catch { /* Ignore unavailable retry state. */ }
    const refundMethod = refundMethods[payment.id] ?? payment.payment_method;
    const reason = (refundReasons[payment.id] ?? "").trim();
    const samePendingRequest = saved?.amount === amount && saved?.refundMethod === refundMethod && (saved?.reason ?? "") === reason;
    const idempotencyKey = samePendingRequest && saved?.idempotencyKey ? saved.idempotencyKey : crypto.randomUUID();
    try { localStorage.setItem(storageKey, JSON.stringify({ idempotencyKey, amount, refundMethod, reason })); } catch { /* Database idempotency remains active. */ }
    setBusyRefundPayment(payment.id); setError(""); setNotice("");
    const { data, error: refundError } = await supabase.rpc("record_company_order_payment_refund", {
      p_payment_id: payment.id, p_amount: amount, p_refund_method: refundMethod,
      p_reason: reason || null, p_idempotency_key: idempotencyKey,
    });
    let confirmed = !refundError && Boolean(data);
    if (refundError || !data) {
      const { data: retryCheck } = await supabase.from("company_order_payment_refunds")
        .select("id,order_id,payment_id,amount").eq("idempotency_key", idempotencyKey).maybeSingle();
      confirmed = retryCheck?.order_id === order.id && retryCheck?.payment_id === payment.id && Number(retryCheck.amount) === amount;
    }
    if (!confirmed) { setError(refundError ? getArabicErrorMessage(refundError) : "تعذر تأكيد الاسترجاع. أعد المحاولة بنفس البيانات."); await load(); setBusyRefundPayment(null); return; }
    await recordAudit(membership.companyId, "تسجيل استرجاع دفعة طلب", "order", order.id, {
      payment_id: payment.id, amount, currency_code: order.currency_code, refund_method: refundMethod, reason: reason || null,
    });
    try { localStorage.removeItem(storageKey); } catch { /* Ignore unavailable browser storage. */ }
    setRefundAmounts((current) => ({ ...current, [payment.id]: "" }));
    setRefundReasons((current) => ({ ...current, [payment.id]: "" }));
    setNotice("تم تسجيل الاسترجاع وربطه بالمصروفات وتحديث صافي المبلغ المحصّل.");
    await load(); setBusyRefundPayment(null);
  }
  return <Page>
    <PageHeader title="الطلبات والمبيعات" subtitle="إنشاء الطلبات من كتالوج الشركة ومتابعة التجهيز والدفع." />
    {error && <p role="alert" className="rounded-xl bg-destructive/10 px-3 py-2 text-xs text-destructive">{error}</p>}
    {notice && <p role="status" className="rounded-xl bg-success-soft px-3 py-2 text-xs text-success">{notice}</p>}
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
      <Card><p className="text-xs text-muted-foreground">عدد الطلبات</p><p className="mt-1 text-2xl font-extrabold">{orders.length}</p></Card>
      <Card><p className="text-xs text-muted-foreground">طلبات قيد التنفيذ</p><p className="mt-1 text-2xl font-extrabold">{orders.filter((x) => ["new","processing","ready"].includes(x.status)).length}</p></Card>
      <Card><p className="text-xs text-muted-foreground">إجمالي IQD</p><p className="mt-1 text-lg font-extrabold">{sum("IQD").toLocaleString("en-US")}</p></Card>
      <Card><p className="text-xs text-muted-foreground">إجمالي USD</p><p className="mt-1 text-lg font-extrabold">{sum("USD").toLocaleString("en-US")}</p></Card>
    </div>
    {canCreateOrder && <Card>
      <SectionTitle title="إنشاء طلب جديد" hint={isOnlineAgent ? "سجّل طلب الزبون واختر الموظف الحضوري، ثم جهّز فاتورته كرسالة نصية." : "يُحفظ كطلب فعلي داخل قاعدة بيانات الشركة."} />
      <form onSubmit={(event) => void createOrder(event)} className="space-y-3">
        <div className="grid gap-2 sm:grid-cols-2">
          {canManage && <select value={customerId} onChange={(event) => setCustomerId(event.target.value)} className="rounded-xl border bg-background px-3 py-3 text-sm">
            <option value="">طلب بدون ربط زبون</option>
            {customers.map((customer) => <option key={customer.id} value={customer.id}>{customer.full_name}{customer.phone ? " — " + customer.phone : ""}</option>)}
          </select>}
          <input required={isOnlineAgent} maxLength={120} value={customerName} onChange={(event) => setCustomerName(event.target.value)} placeholder="اسم الزبون (اختياري للمدير)" className="rounded-xl border bg-background px-3 py-3 text-sm" />
          <input required={isOnlineAgent} maxLength={40} inputMode="tel" value={customerPhone} onChange={(event) => setCustomerPhone(event.target.value)} placeholder="رقم هاتف الزبون" className="rounded-xl border bg-background px-3 py-3 text-sm" />
          <input maxLength={500} value={deliveryAddress} onChange={(event) => setDeliveryAddress(event.target.value)} placeholder="عنوان التوصيل" className="rounded-xl border bg-background px-3 py-3 text-sm sm:col-span-2" />
          <select required={isOnlineAgent} value={assignedTo} onChange={(event) => setAssignedTo(event.target.value)} className="rounded-xl border bg-background px-3 py-3 text-sm">
            <option value="">بدون إسناد لموظف</option>
            {members.filter((member) => !isOnlineAgent || (member.role === "agent" && member.employee_type === "onsite")).map((member) => <option key={member.user_id} value={member.user_id}>{member.display_name || member.user_id.slice(0, 8)} — {member.role === "manager" ? "مدير" : member.role === "supervisor" ? "مشرف" : "موظف حضوري"}</option>)}
          </select>
          <select value={currency} onChange={(event) => { setCurrency(event.target.value); setDraftItems([emptyDraftItem()]); }} className="rounded-xl border bg-background px-3 py-3 text-sm">
            <option value="IQD">دينار عراقي IQD</option><option value="USD">دولار USD</option>
          </select>
          <input value={notes} onChange={(event) => setNotes(event.target.value)} placeholder="ملاحظات الطلب (اختياري)" className="rounded-xl border bg-background px-3 py-3 text-sm" />
          {isRestaurant && <select value={fulfillmentType} onChange={(event) => setFulfillmentType(event.target.value)} className="rounded-xl border bg-background px-3 py-3 text-sm">
            <option value="delivery">توصيل</option><option value="takeaway">سفري / استلام</option><option value="dine_in">داخل المطعم / طاولة</option>
          </select>}
          {isRestaurant && fulfillmentType === "dine_in" && <input value={tableLabel} onChange={(event) => setTableLabel(event.target.value)} placeholder="رقم أو اسم الطاولة" className="rounded-xl border bg-background px-3 py-3 text-sm" />}
        </div>
        <div className="space-y-2">
          {draftItems.map((item, index) => {
            const options = productVariants.filter((variant) => variant.product_id === item.product_id && variant.is_active);
            return <div key={index} className="rounded-xl border p-3 space-y-2">
              <div className="flex flex-wrap items-center gap-2">
                <button type="button" onClick={() => setDraftItems((rows) => rows.map((row, i) => i === index ? { ...row, mode: "catalog" } : row))} className={"rounded-lg px-3 py-2 text-xs font-semibold " + (item.mode === "catalog" ? "bg-primary text-primary-foreground" : "border")}>من المنتجات</button>
                <button type="button" onClick={() => setDraftItems((rows) => rows.map((row, i) => i === index ? { ...row, mode: "manual", product_id: "", variant_id: "" } : row))} className={"rounded-lg px-3 py-2 text-xs font-semibold " + (item.mode === "manual" ? "bg-primary text-primary-foreground" : "border")}>إضافة يدوية</button>
                <button type="button" aria-label="حذف المنتج" disabled={draftItems.length === 1} onClick={() => setDraftItems((rows) => rows.filter((_, i) => i !== index))} className="ms-auto rounded-lg border px-3 py-2 text-sm disabled:opacity-30">حذف</button>
              </div>
              {item.mode === "manual" ? <div className="grid gap-2 sm:grid-cols-2">
                <input required maxLength={160} value={item.manual_name} onChange={(event) => setDraftItems((rows) => rows.map((row, i) => i === index ? { ...row, manual_name: event.target.value } : row))} placeholder="اسم المنتج يدوياً" className="rounded-xl border bg-background px-3 py-3 text-sm" />
                <input required type="number" min="0" step="0.01" value={item.manual_price} onChange={(event) => setDraftItems((rows) => rows.map((row, i) => i === index ? { ...row, manual_price: event.target.value } : row))} placeholder="سعر القطعة" className="rounded-xl border bg-background px-3 py-3 text-sm" />
                <input maxLength={80} value={item.size_label} onChange={(event) => setDraftItems((rows) => rows.map((row, i) => i === index ? { ...row, size_label: event.target.value } : row))} placeholder="القياس / اللون (اختياري)" className="rounded-xl border bg-background px-3 py-3 text-sm sm:col-span-2" />
              </div> : <>
                <select required value={item.product_id} onChange={(event) => setDraftItems((rows) => rows.map((row, i) => i === index ? { ...row, product_id: event.target.value, variant_id: "" } : row))} className="w-full rounded-xl border bg-background px-3 py-3 text-sm">
                  <option value="">اختر منتجاً ({currency})</option>
                  {currencyProducts.map((product) => <option key={product.id} value={product.id}>{product.name} — {Number(product.price).toLocaleString("en-US")}</option>)}
                </select>
                {isFashion && productVariants.some((variant) => variant.product_id === item.product_id) && <select required disabled={!options.length} value={item.variant_id} onChange={(event) => setDraftItems((rows) => rows.map((row, i) => i === index ? { ...row, variant_id: event.target.value } : row))} className="w-full rounded-xl border bg-background px-3 py-3 text-sm">
                  <option value="">{options.length ? "اختر المقاس / اللون" : "لا يوجد مقاس أو لون متاح حالياً"}</option>
                  {options.map((variant) => <option key={variant.id} value={variant.id}>{[variant.size_label,variant.color_label,variant.sku].filter(Boolean).join(" · ")} — {Number(variant.price).toLocaleString("en-US")} — مخزون {Number(variant.stock_quantity).toLocaleString("en-US")}</option>)}
                </select>}
              </>}
              <input aria-label="الكمية" type="number" min="0.01" step="0.01" required value={item.quantity} onChange={(event) => setDraftItems((rows) => rows.map((row, i) => i === index ? { ...row, quantity: event.target.value } : row))} placeholder="الكمية" className="w-full rounded-xl border bg-background px-3 py-3 text-sm" />
            </div>;
          })}
          <button type="button" onClick={() => setDraftItems((rows) => [...rows, emptyDraftItem()])} className="rounded-xl border px-3 py-2 text-xs font-semibold">+ إضافة منتج آخر</button>
        </div>
        <div className="flex items-center justify-between rounded-xl bg-secondary/70 px-4 py-3">
          <span className="text-sm font-semibold">المجموع التقديري</span><span className="text-lg font-extrabold">{draftTotal.toLocaleString("en-US")} {currency}</span>
        </div>
        {!currencyProducts.length && <p className="text-xs text-muted-foreground">لا توجد منتجات فعالة بهذه العملة؛ تقدر تضيف الصنف يدوياً أو تضيفه من صفحة المنتجات والأسعار.</p>}
        <button disabled={busy} className="w-full rounded-xl bg-primary px-5 py-3 text-sm font-bold text-primary-foreground disabled:opacity-50">{busy ? "جارٍ إنشاء الطلب..." : "إنشاء الطلب وحفظ الفاتورة"}</button>
      </form>
    </Card>}
    {invoicePreview && <Card>
      <SectionTitle title="فاتورة الطلب جاهزة" hint="تم حفظ نسخة الفاتورة داخل الطلب. النص التالي رسالة عادية بدون رابط." />
      <textarea readOnly rows={14} value={invoicePreview} className="mt-3 w-full rounded-xl border bg-background px-3 py-3 text-sm leading-7" />
      <div className="mt-3 grid gap-2 sm:grid-cols-3">
        <button type="button" onClick={() => void navigator.clipboard.writeText(invoicePreview).then(() => setNotice("تم نسخ نص الفاتورة. افتح واتساب والصقه بالمحادثة."))} className="rounded-xl border px-4 py-3 text-sm font-bold">نسخ الفاتورة</button>
        <button type="button" onClick={() => { if (navigator.share) void navigator.share({ text: invoicePreview }).catch((error) => { if (error?.name !== "AbortError") setError("تعذرت مشاركة الفاتورة."); }); else void navigator.clipboard.writeText(invoicePreview).then(() => setNotice("تم نسخ الفاتورة؛ الصقها في واتساب.")); }} className="rounded-xl bg-primary px-4 py-3 text-sm font-bold text-primary-foreground">مشاركة الرسالة</button>
        <button type="button" onClick={() => setInvoicePreview("")} className="rounded-xl border px-4 py-3 text-sm font-bold">إغلاق</button>
      </div>
    </Card>}
    <section>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <SectionTitle title="سجل الطلبات" hint={loading ? "جارٍ التحميل..." : visibleOrders.length + " طلب"} />
        <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row">
          <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="بحث برقم الطلب أو الزبون" className="min-w-0 rounded-xl border bg-background px-3 py-2.5 text-sm" />
          <select value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)} className="rounded-xl border bg-background px-3 py-2.5 text-sm">
            <option value="all">كل الحالات</option>{statuses.map(([value,label]) => <option key={value} value={value}>{label}</option>)}
          </select>
        </div>
      </div>
      <div className="grid gap-3 md:grid-cols-2">
        {visibleOrders.map((order) => {
          const customer = customers.find((row) => row.id === order.customer_id);
          const orderLines = items.filter((row) => row.order_id === order.id);
          return <Card key={order.id}>
            <div className="flex items-start justify-between gap-2">
              <div><p className="font-extrabold">طلب #{order.order_number}</p><p className="mt-1 text-xs text-muted-foreground">{customer?.full_name ?? order.customer_name ?? (order.customer_id ? "زبون مرتبط" : "بدون زبون مرتبط")}</p></div>
              <Pill tone={statusTone(order.status)}>{statusLabel(order.status)}</Pill>
            </div>
            <div className="mt-3 space-y-1.5 border-y py-3">
              {orderLines.map((line) => <div key={line.id} className="flex justify-between gap-2 text-xs"><span>{line.product_name} × {Number(line.quantity).toLocaleString("en-US")}</span><span className="font-semibold">{Number(line.line_total).toLocaleString("en-US")}</span></div>)}
            </div>
            {canCollectPayments && order.inventory_applied_at && order.status === "completed" && orderLines.some((line) => line.product_id) && <div className="mt-2 rounded-lg border border-border/60 p-3">
              <p className="text-xs font-semibold">إرجاع البضاعة للمخزون</p>
              <p className="mt-1 text-[11px] text-muted-foreground">يسجل الكمية المستلمة فعلياً، ولا يسمح بإرجاع أكثر من الكمية المباعة.</p>
              {orderLines.filter((line) => line.product_id).map((line) => {
                const itemReturns = (returnsByOrder[order.id] ?? []).filter((entry) => entry.order_item_id === line.id);
                const returned = itemReturns.reduce((sum, entry) => sum + Number(entry.quantity), 0);
                const returnable = Math.max(0, Number(line.quantity) - returned);
                return <div key={line.id} className="mt-2 border-t pt-2">
                  <div className="flex justify-between gap-2 text-xs"><span>{line.product_name}</span><strong>المُرجع {returned} / {line.quantity}</strong></div>
                  {itemReturns.map((entry) => <p key={entry.id} className="mt-1 text-[10px] text-muted-foreground">{Number(entry.quantity)} وحدة · {new Date(entry.created_at).toLocaleString("ar-IQ")}{entry.reason ? " · " + entry.reason : ""}</p>)}
                  {returnable > 0 && <form onSubmit={(event) => { event.preventDefault(); void recordOrderItemReturn(order, line); }} className="mt-2 grid grid-cols-2 gap-2">
                    <input aria-label="كمية الإرجاع" type="number" min="0.001" max={returnable} step="0.001" required value={returnQuantities[line.id] ?? ""} onChange={(event) => setReturnQuantities((current) => ({ ...current, [line.id]: event.target.value }))} placeholder={"كمية حتى " + returnable} className="min-w-0 rounded-lg border bg-background px-2 py-2" />
                    <input aria-label="سبب إرجاع الصنف" maxLength={300} value={returnReasons[line.id] ?? ""} onChange={(event) => setReturnReasons((current) => ({ ...current, [line.id]: event.target.value }))} placeholder="سبب الإرجاع (اختياري)" className="min-w-0 rounded-lg border bg-background px-2 py-2" />
                    <button type="submit" disabled={busyReturnItem === line.id} className="col-span-2 rounded-lg border border-primary/40 px-3 py-2 font-semibold text-primary disabled:opacity-50">
                      {busyReturnItem === line.id ? "جارٍ تسجيل الإرجاع..." : "تسجيل إرجاع الصنف للمخزون"}
                    </button>
                  </form>}
                </div>;
              })}
            </div>}
            <div className="mt-3 flex items-center justify-between"><span className="text-xs text-muted-foreground">المجموع</span><strong>{Number(order.total_amount).toLocaleString("en-US")} {order.currency_code}</strong></div>
            {order.invoice_text && <button type="button" onClick={() => setInvoicePreview(order.invoice_text || "")} className="mt-2 w-full rounded-lg border border-primary/40 px-3 py-2 text-xs font-bold text-primary">عرض الفاتورة المحفوظة</button>}
            <div className="mt-1 flex items-center justify-between"><span className="text-xs text-muted-foreground">الدفع</span><Pill tone={order.payment_status === "paid" ? "success" : "warning"}>{paymentLabel(order.payment_status)}</Pill></div>
            {canCollectPayments && (() => {
              const orderPayments = paymentsByOrder[order.id] ?? [];
              const orderRefunds = refundsByOrder[order.id] ?? [];
              const grossPaid = orderPayments.reduce((sum, payment) => sum + Number(payment.amount), 0);
              const refundedAmount = orderRefunds.reduce((sum, refund) => sum + Number(refund.amount), 0);
              const paidAmount = Math.max(0, grossPaid - refundedAmount);
              const remainingAmount = Math.max(0, Number(order.total_amount) - grossPaid);
              return <div className="mt-2 rounded-lg bg-secondary/50 p-3 text-xs">
                <div className="flex justify-between gap-2"><span>إجمالي التحصيل</span><strong>{grossPaid.toLocaleString("en-US")} {order.currency_code}</strong></div>
                <div className="mt-1 flex justify-between gap-2"><span>إجمالي الاسترجاع</span><strong>{refundedAmount.toLocaleString("en-US")} {order.currency_code}</strong></div>
                <div className="mt-1 flex justify-between gap-2"><span>صافي المحصّل</span><strong>{paidAmount.toLocaleString("en-US")} {order.currency_code}</strong></div>
                <div className="mt-1 flex justify-between gap-2"><span>المتبقي من قيمة الطلب</span><strong>{remainingAmount.toLocaleString("en-US")} {order.currency_code}</strong></div>
                {orderPayments.length > 0 && <div className="mt-2 space-y-2 border-t pt-2">
                  {orderPayments.map((payment) => {
                    const paymentRefunds = orderRefunds.filter((refund) => refund.payment_id === payment.id);
                    const paymentRefunded = paymentRefunds.reduce((sum, refund) => sum + Number(refund.amount), 0);
                    const paymentRefundable = Math.max(0, Number(payment.amount) - paymentRefunded);
                    return <div key={payment.id} className="rounded-md border border-border/60 p-2">
                      <div className="flex justify-between gap-2 text-[11px] text-muted-foreground">
                        <span>{paymentMethodLabel(payment.payment_method)} · {new Date(payment.created_at).toLocaleString("ar-IQ")}</span>
                        <span>{Number(payment.amount).toLocaleString("en-US")} {payment.currency_code}</span>
                      </div>
                      {paymentRefunds.map((refund) => <div key={refund.id} className="mt-1 flex justify-between gap-2 text-[11px] text-destructive">
                        <span>استرجاع · {paymentMethodLabel(refund.refund_method)}{refund.reason ? " · " + refund.reason : ""}</span>
                        <span>{Number(refund.amount).toLocaleString("en-US")} {refund.currency_code}</span>
                      </div>)}
                      {paymentRefundable > 0 && order.status !== "cancelled" && <form onSubmit={(event) => { event.preventDefault(); void recordOrderPaymentRefund(order, payment); }} className="mt-2 grid grid-cols-2 gap-2">
                        <input aria-label="مبلغ الاسترجاع" type="number" min="0.01" max={paymentRefundable} step="0.01" required value={refundAmounts[payment.id] ?? ""} onChange={(event) => setRefundAmounts((current) => ({ ...current, [payment.id]: event.target.value }))} placeholder={"استرجاع حتى " + paymentRefundable.toLocaleString("en-US")} className="min-w-0 rounded-lg border bg-background px-2 py-2" />
                        <select aria-label="طريقة الاسترجاع" value={refundMethods[payment.id] ?? payment.payment_method} onChange={(event) => setRefundMethods((current) => ({ ...current, [payment.id]: event.target.value }))} className="min-w-0 rounded-lg border bg-background px-2 py-2">
                          <option value="cash">نقداً</option><option value="card">بطاقة</option><option value="bank_transfer">تحويل مصرفي</option><option value="wallet">محفظة إلكترونية</option><option value="other">أخرى</option>
                        </select>
                        <input aria-label="سبب الاسترجاع" maxLength={500} value={refundReasons[payment.id] ?? ""} onChange={(event) => setRefundReasons((current) => ({ ...current, [payment.id]: event.target.value }))} placeholder="سبب الاسترجاع (اختياري)" className="col-span-2 min-w-0 rounded-lg border bg-background px-2 py-2" />
                        <button type="submit" disabled={busyRefundPayment === payment.id} className="col-span-2 rounded-lg border border-destructive/40 px-3 py-2 font-semibold text-destructive disabled:opacity-50">
                          {busyRefundPayment === payment.id ? "جارٍ تسجيل الاسترجاع..." : "تسجيل استرجاع وربطه بالمصروفات"}
                        </button>
                      </form>}
                    </div>;
                  })}
                </div>}
                {remainingAmount > 0 && order.status !== "cancelled" && order.payment_status !== "refunded" && <form onSubmit={(event) => { event.preventDefault(); void recordOrderPayment(order); }} className="mt-3 grid grid-cols-2 gap-2">
                  <input aria-label="مبلغ التحصيل" type="number" min="0.01" max={remainingAmount} step="0.01" required value={paymentAmounts[order.id] ?? ""} onChange={(event) => setPaymentAmounts((current) => ({ ...current, [order.id]: event.target.value }))} placeholder="مبلغ الدفعة" className="min-w-0 rounded-lg border bg-background px-2 py-2" />
                  <select aria-label="طريقة الدفع" value={paymentMethods[order.id] ?? "cash"} onChange={(event) => setPaymentMethods((current) => ({ ...current, [order.id]: event.target.value }))} className="min-w-0 rounded-lg border bg-background px-2 py-2">
                    <option value="cash">نقداً</option><option value="card">بطاقة</option><option value="bank_transfer">تحويل مصرفي</option><option value="wallet">محفظة إلكترونية</option><option value="other">أخرى</option>
                  </select>
                  <button type="submit" disabled={busyPaymentOrder === order.id} className="col-span-2 rounded-lg bg-primary px-3 py-2 font-semibold text-primary-foreground disabled:opacity-50">
                    {busyPaymentOrder === order.id ? "جارٍ تسجيل التحصيل..." : "تسجيل دفعة وربطها بالإيرادات"}
                  </button>
                </form>}
              </div>;
            })()}
            {canRecordAssignedPayment && order.assigned_to === user?.id && order.fulfillment_type === "delivery" && order.delivery_status === "delivered" && order.status !== "cancelled" && order.status !== "completed" && order.payment_status === "unpaid" && <div className="mt-2 rounded-lg border border-primary/30 bg-primary/[0.035] p-3 text-xs">
              <p className="font-bold">تأكيد استلام المبلغ بعد التسليم</p>
              <p className="mt-1 text-muted-foreground">بعد تسليم الطلب للزبون واستلام كامل قيمته، سجّل طريقة الدفع لتثبيت التحصيل في حسابات المتجر.</p>
              <form onSubmit={(event) => { event.preventDefault(); void recordOrderPayment(order); }} className="mt-3 grid grid-cols-2 gap-2">
                <input aria-label="المبلغ المستلم" type="number" min="0.01" max={Number(order.total_amount)} step="0.01" required value={paymentAmounts[order.id] ?? String(order.total_amount)} onChange={(event) => setPaymentAmounts((current) => ({ ...current, [order.id]: event.target.value }))} placeholder="المبلغ المستلم بالكامل" className="min-w-0 rounded-lg border bg-background px-2 py-2" />
                <select aria-label="طريقة الدفع" value={paymentMethods[order.id] ?? "cash"} onChange={(event) => setPaymentMethods((current) => ({ ...current, [order.id]: event.target.value }))} className="min-w-0 rounded-lg border bg-background px-2 py-2">
                  <option value="cash">نقداً</option><option value="card">بطاقة</option><option value="bank_transfer">تحويل مصرفي</option><option value="wallet">محفظة إلكترونية</option><option value="other">أخرى</option>
                </select>
                <button type="submit" disabled={busyPaymentOrder === order.id} className="col-span-2 rounded-lg bg-primary px-3 py-2 font-semibold text-primary-foreground disabled:opacity-50">
                  {busyPaymentOrder === order.id ? "جارٍ تثبيت التحصيل..." : "تأكيد استلام كامل المبلغ"}
                </button>
              </form>
            </div>}
            {canRecordAssignedPayment && order.assigned_to === user?.id && order.payment_status === "partial" && order.status !== "cancelled" && <p className="mt-2 rounded-lg border px-3 py-2 text-xs text-muted-foreground">يوجد تحصيل جزئي مسجل مسبقاً؛ راجع المدير لتأكيد المبلغ المتبقي.</p>}
            {isRestaurant && <div className="mt-2 rounded-lg bg-secondary/60 px-3 py-2 text-xs">
              <p>الخدمة: {order.fulfillment_type === "dine_in" ? "داخل المطعم" : order.fulfillment_type === "takeaway" ? "سفري / استلام" : "توصيل"}{order.table_label ? " · الطاولة " + order.table_label : ""}</p>
              <p className="mt-1">المطبخ: {order.kitchen_status === "preparing" ? "قيد التحضير" : order.kitchen_status === "ready" ? "جاهز" : order.kitchen_status === "served" ? "تم التقديم" : "بانتظار التحضير"}</p>
              {canManage && <select aria-label="حالة المطبخ" value={order.kitchen_status} onChange={(event) => void updateKitchenStatus(order, event.target.value)} className="mt-2 w-full rounded-lg border bg-background px-2 py-2">
                <option value="queued">بانتظار التحضير</option><option value="preparing">قيد التحضير</option><option value="ready">جاهز</option><option value="served">تم التقديم</option>
              </select>}
            </div>}
            {order.customer_phone && <p className="mt-1 text-xs text-muted-foreground">الهاتف: {order.customer_phone}</p>}
            {order.delivery_address && <p className="mt-1 text-xs text-muted-foreground">العنوان: {order.delivery_address}</p>}
            {order.fulfillment_type === "delivery" && <div className="mt-2 rounded-lg bg-secondary/60 px-3 py-2 text-xs">
              <div className="flex items-center justify-between gap-2"><span className="font-semibold">حالة التوصيل</span><Pill tone={order.delivery_status === "delivered" ? "success" : order.delivery_status === "failed" ? "danger" : "warning"}>{deliveryLabel(order.delivery_status)}</Pill></div>
              {(canManage || order.assigned_to === user?.id) && <select aria-label="حالة التوصيل" value={order.delivery_status} onChange={(event) => void updateDeliveryStatus(order, event.target.value)} className="mt-2 w-full rounded-lg border bg-background px-2 py-2">
                {deliveryStatuses.map(([value,label]) => <option key={value} value={value}>{label}</option>)}
              </select>}
            </div>}
            {order.fulfillment_type === "delivery" && order.delivery_status === "delivered" && (canManage || (role === "agent" && order.assigned_to === user?.id && membership?.employeeType === "onsite")) && <div className="mt-2 rounded-lg border border-primary/25 p-3">
              <p className="text-xs font-bold">إثبات استلام الطلب</p>
              <p className="mt-1 text-[10px] text-muted-foreground">سجّل اسم المستلم ومكان التسليم. هذا سجل نصي/مكاني، وليس صورة أو تحقق OTP.</p>
              <form onSubmit={(event) => { event.preventDefault(); void recordDeliveryProof(order); }} className="mt-2 grid gap-2">
                <input required maxLength={120} value={deliveryRecipients[order.id] ?? ""} onChange={(event) => setDeliveryRecipients((current) => ({ ...current, [order.id]: event.target.value }))} placeholder="اسم الشخص الذي استلم الطلب" className="w-full rounded-lg border bg-background px-3 py-2 text-xs" />
                <input maxLength={500} value={deliveryProofLocations[order.id] ?? ""} onChange={(event) => setDeliveryProofLocations((current) => ({ ...current, [order.id]: event.target.value }))} placeholder="مكان التسليم (اختياري)" className="w-full rounded-lg border bg-background px-3 py-2 text-xs" />
                <textarea maxLength={700} value={deliveryProofNotes[order.id] ?? ""} onChange={(event) => setDeliveryProofNotes((current) => ({ ...current, [order.id]: event.target.value }))} placeholder="ملاحظة أو تفاصيل الاستلام (اختياري)" rows={2} className="w-full rounded-lg border bg-background px-3 py-2 text-xs" />
                <button type="submit" disabled={busyDeliveryProof === order.id} className="rounded-lg bg-primary px-3 py-2 text-xs font-bold text-primary-foreground disabled:opacity-50">{busyDeliveryProof === order.id ? "جارٍ حفظ الإثبات..." : "حفظ إثبات الاستلام"}</button>
              </form>
            </div>}
            {(deliveryEventsByOrder[order.id] ?? []).length > 0 && <div className="mt-2 rounded-lg border border-border/60 p-3">
              <p className="text-xs font-bold">سجل التوصيل والاستلام</p>
              <div className="mt-2 space-y-2">
                {(deliveryEventsByOrder[order.id] ?? []).slice(0, 5).map((event) => <div key={event.id} className="border-t border-border/60 pt-2 text-[11px]">
                  <div className="flex items-center justify-between gap-2"><span className="font-semibold">{deliveryLabel(event.status)}</span><time className="text-muted-foreground">{new Date(event.created_at).toLocaleString("ar-IQ")}</time></div>
                  {event.note && <p className="mt-1 whitespace-pre-line text-muted-foreground">{event.note}</p>}
                  {event.location_text && <p className="mt-1 text-muted-foreground">المكان: {event.location_text}</p>}
                </div>)}
              </div>
            </div>}
            {order.inventory_applied_at && <p className="mt-2 text-xs font-medium text-success">تم تحديث المخزون عند إكمال الطلب · {new Date(order.inventory_applied_at).toLocaleString("ar-IQ")}</p>}
            {order.notes && <p className="mt-2 text-xs text-muted-foreground">{order.notes}</p>}
            <p className="mt-2 text-[11px] text-muted-foreground">{new Date(order.created_at).toLocaleString("ar-IQ")}</p>
            <div className="mt-3 grid gap-2 sm:grid-cols-2">
              {canManage && <select aria-label="حالة الطلب" value={order.status} onChange={(event) => void updateOrder(order, event.target.value)} className="rounded-lg border bg-background px-2 py-2 text-xs">
                {statuses.map(([value,label]) => <option key={value} value={value}>{label}</option>)}
              </select>}
              {!canManage && <span className="self-center text-xs text-muted-foreground">{order.assigned_to === user?.id ? "مسند إليك" : "للعرض فقط"}</span>}
            </div>
          </Card>;
        })}
      </div>
      {!loading && !visibleOrders.length && <Card><p className="py-5 text-center text-sm text-muted-foreground">لا توجد طلبات تطابق البحث أو الفلتر.</p></Card>}
    </section>
    <Card><p className="text-sm font-semibold">حماية وسلامة البيانات</p><p className="mt-2 text-xs leading-6 text-muted-foreground">تفاصيل الطلب تحفظ كنسخة ثابتة من اسم المنتج وسعره وقت الإنشاء. النظام يحسب المجموع تلقائياً، ويمنع خلط عملة IQD مع USD. صلاحيات القراءة والإدارة مطبقة على مستوى قاعدة البيانات.</p></Card>
  </Page>;
}

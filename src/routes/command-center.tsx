import { createFileRoute, Link } from "@tanstack/react-router";
import { getArabicErrorMessage } from "@/lib/error-messages";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Activity, Award, Bot, Coins, Inbox, RefreshCw, ShoppingCart, Wallet } from "lucide-react";
import { Card, Page, PageHeader, Pill, SectionTitle } from "@/components/app/ui";
import { useAuth } from "@/lib/auth";
import { useRole } from "@/lib/role";
import { supabase } from "@/lib/supabase";
import { recordAudit } from "@/lib/audit";
import { pageHead } from "@/lib/seo";

export const Route = createFileRoute("/command-center")({
  head: () => pageHead("مركز السيطرة", "متابعة الطلبات والرسائل والفريق والولاء والحسابات."),
  component: CommandCenterPage,
});

type Member = { user_id: string; role: string; display_name: string };
type Customer = { id: string; full_name: string; phone: string | null };
type Order = { id: string; order_number: number; status: string; payment_status: string; total_amount: number; currency_code: string; assigned_to: string | null; customer_id: string | null; created_at: string };
type Task = { id: string; status: string; assigned_to: string | null; due_at: string | null };
type Attendance = { user_id: string; worked_minutes: number | null; earned_amount: number | null; work_date: string };
type Conversation = { id: string; status: string; platform: string; last_message_at: string };
type LoyaltyAccount = { id: string; customer_id: string; points_balance: number; lifetime_points: number; tier: string; updated_at: string };
type FinanceRow = { id: string; kind: string; amount: number; currency_code: string; category: string; description: string | null; transaction_date: string };
type ProductStock = { id: string; name: string; stock_quantity: number | null; low_stock_threshold: number | null };
type ProductVariantStock = { id: string; product_id: string; sku: string | null; size_label: string | null; color_label: string | null; stock_quantity: number; };
type InventoryMovement = { id: string; product_id: string; variant_id: string | null; quantity_delta: number; reason: string; created_at: string };
type GrowthReadiness = { products: number | null; orders: number | null; orderItems: number | null; purchases: number | null; purchaseItems: number | null; inventoryMovements: number | null; returns: number | null; payments: number | null; refunds: number | null; finance: number | null; missingCosts: number | null };

const money = (value: number, currency: string) => `${Number(value || 0).toLocaleString("en-US")} ${currency === "USD" ? "$" : "د.ع"}`;
const tierName: Record<string, string> = { standard: "عادي", silver: "فضي", gold: "ذهبي", platinum: "بلاتيني" };

function CommandCenterPage() {
  const { membership, user } = useAuth();
  const { role } = useRole();
  const manager = role === "manager";
  const teamAccess = role === "manager" || role === "supervisor";
  const [members, setMembers] = useState<Member[]>([]);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [orders, setOrders] = useState<Order[]>([]);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [attendance, setAttendance] = useState<Attendance[]>([]);
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [loyalty, setLoyalty] = useState<LoyaltyAccount[]>([]);
  const [finance, setFinance] = useState<FinanceRow[]>([]);
  const [products, setProducts] = useState<ProductStock[]>([]);
  const [productVariants, setProductVariants] = useState<ProductVariantStock[]>([]);
  const [inventoryMovements, setInventoryMovements] = useState<InventoryMovement[]>([]);
  const [growthReadiness, setGrowthReadiness] = useState<GrowthReadiness | null>(null);
  const [assistantQuestion, setAssistantQuestion] = useState("");
  const [assistantAnswer, setAssistantAnswer] = useState("");
  const [listening, setListening] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const [loyaltyCustomer, setLoyaltyCustomer] = useState("");
  const [loyaltyPoints, setLoyaltyPoints] = useState("10");
  const [loyaltyAction, setLoyaltyAction] = useState<"earn" | "redeem">("earn");
  const [loyaltyNote, setLoyaltyNote] = useState("");

  const [financeKind, setFinanceKind] = useState<"income" | "expense">("income");
  const [financeAmount, setFinanceAmount] = useState("");
  const [financeCurrency, setFinanceCurrency] = useState("IQD");
  const [financeCategory, setFinanceCategory] = useState("");
  const [financeDescription, setFinanceDescription] = useState("");
  const [financeDate, setFinanceDate] = useState(() => new Date(Date.now() + 3 * 60 * 60 * 1000).toISOString().slice(0, 10));
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    if (!membership) return;
    setLoading(true);
    setError("");
    const companyId = membership.companyId;
    setGrowthReadiness(null);
    const [memberRes, customerRes, orderRes, taskRes, attendanceRes, conversationRes, loyaltyRes, financeRes, productRes, variantRes, movementRes] = await Promise.all([
      supabase.from("company_members").select("user_id,role").eq("company_id", companyId),
      supabase.from("customers").select("id,full_name,phone").eq("company_id", companyId).order("created_at", { ascending: false }).limit(300),
      supabase.from("orders").select("id,order_number,status,payment_status,total_amount,currency_code,assigned_to,customer_id,created_at").eq("company_id", companyId).order("created_at", { ascending: false }).limit(500),
      supabase.from("company_tasks").select("id,status,assigned_to,due_at").eq("company_id", companyId).limit(500),
      supabase.from("attendance_records").select("user_id,worked_minutes,earned_amount,work_date").eq("company_id", companyId).limit(1000),
      supabase.from("conversations").select("id,status,platform,last_message_at").eq("company_id", companyId).order("last_message_at", { ascending: false }).limit(500),
      supabase.from("customer_loyalty_accounts").select("id,customer_id,points_balance,lifetime_points,tier,updated_at").eq("company_id", companyId).order("updated_at", { ascending: false }).limit(300),
      manager ? supabase.from("company_financial_transactions").select("id,kind,amount,currency_code,category,description,transaction_date").eq("company_id", companyId).order("transaction_date", { ascending: false }).limit(300) : Promise.resolve({ data: [], error: null }),
      supabase.from("products").select("id,name,stock_quantity,low_stock_threshold").eq("company_id", companyId).eq("is_active", true).order("name").limit(500),
      supabase.from("product_variants").select("id,product_id,sku,size_label,color_label,stock_quantity").eq("company_id", companyId).eq("is_active", true).order("sku").limit(1000),
      manager ? supabase.from("inventory_movements").select("id,product_id,variant_id,quantity_delta,reason,created_at").eq("company_id", companyId).order("created_at", { ascending: false }).limit(300) : Promise.resolve({ data: [], error: null }),
    ]);
    const failures = [memberRes, customerRes, orderRes, taskRes, attendanceRes, conversationRes, loyaltyRes, financeRes, productRes, variantRes, movementRes].filter((r) => r.error);
    if (failures.length) setError(failures.map((r) => r.error?.message).join(" — "));
    const memberRows = (memberRes.data ?? []) as { user_id: string; role: string }[];
    const ids = memberRows.map((row) => row.user_id);
    const profileRes = ids.length ? await supabase.from("profiles").select("id,display_name").in("id", ids) : { data: [], error: null };
    const profiles = (profileRes.data ?? []) as { id: string; display_name: string }[];
    setMembers(memberRows.map((row) => ({ user_id: row.user_id, role: row.role, display_name: profiles.find((p) => p.id === row.user_id)?.display_name || "عضو فريق" })));
    setCustomers((customerRes.data ?? []) as Customer[]);
    setOrders((orderRes.data ?? []) as Order[]);
    setTasks((taskRes.data ?? []) as Task[]);
    setAttendance((attendanceRes.data ?? []) as Attendance[]);
    setConversations((conversationRes.data ?? []) as Conversation[]);
    setLoyalty((loyaltyRes.data ?? []) as LoyaltyAccount[]);
    setFinance((financeRes.data ?? []) as FinanceRow[]);
    setProducts((productRes.data ?? []) as ProductStock[]);
    setProductVariants((variantRes.data ?? []) as ProductVariantStock[]);
    setInventoryMovements((movementRes.data ?? []) as InventoryMovement[]);

    if (manager) {
      const countRequests = await Promise.all([
        supabase.from("products").select("id", { count: "exact", head: true }).eq("company_id", companyId),
        supabase.from("orders").select("id", { count: "exact", head: true }).eq("company_id", companyId),
        supabase.from("order_items").select("id", { count: "exact", head: true }).eq("company_id", companyId),
        supabase.from("company_purchase_receipts").select("id", { count: "exact", head: true }).eq("company_id", companyId),
        supabase.from("company_purchase_items").select("id", { count: "exact", head: true }).eq("company_id", companyId),
        supabase.from("inventory_movements").select("id", { count: "exact", head: true }).eq("company_id", companyId),
        supabase.from("company_order_item_returns").select("id", { count: "exact", head: true }).eq("company_id", companyId),
        supabase.from("company_order_payments").select("id", { count: "exact", head: true }).eq("company_id", companyId),
        supabase.from("company_order_payment_refunds").select("id", { count: "exact", head: true }).eq("company_id", companyId),
        supabase.from("company_financial_transactions").select("id", { count: "exact", head: true }).eq("company_id", companyId),
        supabase.from("order_items").select("id", { count: "exact", head: true }).eq("company_id", companyId).is("unit_cost", null),
      ]);
      const countValue = (index: number) => countRequests[index].error ? null : (countRequests[index].count ?? 0);
      setGrowthReadiness({
        products: countValue(0), orders: countValue(1), orderItems: countValue(2),
        purchases: countValue(3), purchaseItems: countValue(4), inventoryMovements: countValue(5),
        returns: countValue(6), payments: countValue(7), refunds: countValue(8),
        finance: countValue(9), missingCosts: countValue(10),
      });
    } else {
      setGrowthReadiness(null);
    }
    setLoading(false);
  }, [membership, manager]);

  useEffect(() => { void load(); }, [load]);

  const customerNames = useMemo(() => new Map(customers.map((customer) => [customer.id, customer.full_name])), [customers]);
  const activeOrders = orders.filter((order) => ["new", "processing", "ready"].includes(order.status));
  const waitingConversations = conversations.filter((conversation) => conversation.status === "waiting");
  const openTasks = tasks.filter((task) => !["done", "cancelled"].includes(task.status));
  const overdueTasks = openTasks.filter((task) => task.due_at && new Date(task.due_at).getTime() < Date.now());
  const completedTasks = tasks.filter((task) => task.status === "done");
  const loyaltyPointsTotal = loyalty.reduce((sum, account) => sum + account.points_balance, 0);
  const totalByCurrency = (kind: "income" | "expense", currency: string) => finance.filter((row) => row.kind === kind && row.currency_code === currency).reduce((sum, row) => sum + Number(row.amount), 0);
  const staffMetrics = members.filter((member) => member.role !== "manager").map((member) => ({
    ...member,
    doneTasks: completedTasks.filter((task) => task.assigned_to === member.user_id).length,
    openTasks: openTasks.filter((task) => task.assigned_to === member.user_id).length,
    completedOrders: orders.filter((order) => order.assigned_to === member.user_id && order.status === "completed").length,
    minutes: attendance.filter((row) => row.user_id === member.user_id).reduce((sum, row) => sum + Number(row.worked_minutes || 0), 0),
  }));

  const salesOpportunities = useMemo(() => {
    const customerMap = new Map(customers.map((customer) => [customer.id, customer]));
    const metrics = new Map<string, { count: number; lastCompletedAt: string }>();
    for (const order of orders) {
      if (order.status !== "completed" || !order.customer_id || !customerMap.has(order.customer_id)) continue;
      const current = metrics.get(order.customer_id);
      if (!current) metrics.set(order.customer_id, { count: 1, lastCompletedAt: order.created_at });
      else {
        current.count += 1;
        if (new Date(order.created_at).getTime() > new Date(current.lastCompletedAt).getTime()) current.lastCompletedAt = order.created_at;
      }
    }
    const now = Date.now();
    return [...metrics.entries()].map(([customerId, metric]) => {
      const customer = customerMap.get(customerId)!;
      const daysSince = Math.max(0, Math.floor((now - new Date(metric.lastCompletedAt).getTime()) / 86400000));
      return { customer, completedOrders: metric.count, lastCompletedAt: metric.lastCompletedAt, daysSince };
    }).filter((item) => item.daysSince >= 30)
      .sort((a, b) => b.daysSince - a.daysSince || b.completedOrders - a.completedOrders)
      .slice(0, 5);
  }, [customers, orders]);
  const completedCustomerOrders = orders.filter((order) => order.status === "completed" && order.customer_id).length;
  const lowStockProducts = products.filter((product) => product.stock_quantity !== null && product.low_stock_threshold !== null && product.stock_quantity <= product.low_stock_threshold);
  const untrackedStockProducts = products.filter((product) => product.stock_quantity === null);
  const variantProductMap = new Map(products.map((product) => [product.id, product]));
  const lowStockVariants = productVariants.filter((variant) => {
    const parent = variantProductMap.get(variant.product_id);
    return parent?.low_stock_threshold !== null && parent?.low_stock_threshold !== undefined && variant.stock_quantity <= parent.low_stock_threshold;
  });
  const positiveMovements = inventoryMovements.filter((movement) => Number(movement.quantity_delta) > 0).length;
  const negativeMovements = inventoryMovements.filter((movement) => Number(movement.quantity_delta) < 0).length;
  const movementReasonName: Record<string, string> = { purchase_receipt: "فاتورة شراء", order_fulfillment: "تنفيذ طلب", return: "إرجاع", adjustment: "تسوية مخزون" };

  const insights = useMemo(() => {
    const list: { title: string; detail: string; tone: "warning" | "success" | "primary" }[] = [];
    if (waitingConversations.length) list.push({ title: "رسائل تنتظر الرد", detail: `يوجد ${waitingConversations.length} محادثة بحالة انتظار. راجع صندوق الرسائل ووزّعها على الفريق.`, tone: "warning" });
    if (overdueTasks.length) list.push({ title: "مهام متأخرة", detail: `هناك ${overdueTasks.length} مهمة تجاوزت موعدها. راجع المسؤول والموعد.`, tone: "warning" });
    if (activeOrders.length) list.push({ title: "طلبات قيد التنفيذ", detail: `${activeOrders.length} طلب لم يُغلق بعد. تابع التجهيز والدفع حتى الإكمال.`, tone: "primary" });
    if (loyalty.length) list.push({ title: "برنامج الولاء يعمل", detail: `لدى ${loyalty.length} زبون رصيد ولاء بإجمالي ${loyaltyPointsTotal.toLocaleString("en-US")} نقطة.`, tone: "success" });
    if (!list.length) list.push({ title: "الوضع هادئ حالياً", detail: "لا توجد رسائل انتظار أو مهام متأخرة أو طلبات مفتوحة ظاهرة في البيانات الحالية.", tone: "success" });
    return list;
  }, [waitingConversations.length, overdueTasks.length, activeOrders.length, loyalty.length, loyaltyPointsTotal]);

  const intelligenceSignals = [
    ...(waitingConversations.length ? [{ key: "messages", title: "رسائل تنتظر الرد", count: waitingConversations.length, detail: "راجع صندوق الرسائل ووزّع المحادثات على الفريق.", href: "/inbox", tone: "warning" as const }] : []),
    ...(overdueTasks.length ? [{ key: "tasks", title: "مهام متأخرة", count: overdueTasks.length, detail: "راجع موعد المهمة والموظف المسؤول.", href: "/tasks", tone: "warning" as const }] : []),
    ...(lowStockProducts.length ? [{ key: "stock", title: "منتجات تحت حد المخزون", count: lowStockProducts.length, detail: "الكميات وصلت إلى حد التنبيه الذي حدده المدير.", href: "/purchases", tone: "warning" as const }] : []),
    ...(lowStockVariants.length ? [{ key: "variants", title: "متغيرات تحتاج مراجعة", count: lowStockVariants.length, detail: "المقارنة تستخدم حد المنتج كمرجع للمتغير، وليست حداً مستقلاً.", href: "/purchases", tone: "warning" as const }] : []),
    ...(activeOrders.length ? [{ key: "orders", title: "طلبات قيد التنفيذ", count: activeOrders.length, detail: "تابع التجهيز وحالة الطلب حتى الإكمال.", href: "/orders", tone: "primary" as const }] : []),
    ...(salesOpportunities.length ? [{ key: "customers", title: "فرص متابعة زبائن", count: salesOpportunities.length, detail: "عدد الفرص المعروضة من آخر 500 طلب محمّل، وليس إجمالي قاعدة الزبائن.", href: "/customers", tone: "primary" as const }] : []),
    ...(manager && growthReadiness?.missingCosts !== null && growthReadiness?.missingCosts !== undefined && growthReadiness.missingCosts > 0 ? [{ key: "costs", title: "تفاصيل مبيعات بلا تكلفة", count: growthReadiness.missingCosts, detail: "لا يمكن اعتماد هامش ربح كامل قبل استكمال تكلفة الأصناف.", href: "/reports", tone: "warning" as const }] : []),
  ] as const;

  async function submitLoyalty(event: React.FormEvent) {
    event.preventDefault();
    if (!membership || !loyaltyCustomer) return;
    const points = Number(loyaltyPoints);
    if (!Number.isInteger(points) || points <= 0) { setError("أدخل عدد نقاط صحيحاً أكبر من صفر."); return; }
    setSaving(true); setError(""); setNotice("");
    const { data, error: rpcError } = await supabase.rpc("manage_customer_loyalty", {
      p_company_id: membership.companyId,
      p_customer_id: loyaltyCustomer,
      p_points_delta: loyaltyAction === "earn" ? points : -points,
      p_note: loyaltyNote.trim() || null,
    });
    if (rpcError) setError(getArabicErrorMessage(rpcError));
    else {
      await recordAudit(membership.companyId, loyaltyAction === "earn" ? "إضافة نقاط ولاء" : "استبدال نقاط ولاء", "customer", loyaltyCustomer, { points });
      setNotice(`تم تحديث نقاط الزبون. الرصيد الجديد: ${Number(data).toLocaleString("en-US")} نقطة.`);
      setLoyaltyPoints("10"); setLoyaltyNote("");
      await load();
    }
    setSaving(false);
  }

  async function submitFinance(event: React.FormEvent) {
    event.preventDefault();
    if (!membership || !manager) return;
    const amount = Number(financeAmount);
    if (!Number.isFinite(amount) || amount <= 0 || !financeCategory.trim()) { setError("أدخل مبلغاً وتصنيفاً صحيحين."); return; }
    setSaving(true); setError(""); setNotice("");
    const { data, error: rpcError } = await supabase.rpc("create_company_financial_transaction", {
      p_company_id: membership.companyId,
      p_kind: financeKind,
      p_amount: amount,
      p_currency_code: financeCurrency,
      p_category: financeCategory.trim(),
      p_description: financeDescription.trim() || null,
      p_transaction_date: financeDate,
    });
    if (rpcError) setError(getArabicErrorMessage(rpcError));
    else {
      await recordAudit(membership.companyId, financeKind === "income" ? "تسجيل إيراد" : "تسجيل مصروف", "finance", data, { amount, currency: financeCurrency, category: financeCategory.trim() });
      setNotice("تم حفظ الحركة المالية.");
      setFinanceAmount(""); setFinanceCategory(""); setFinanceDescription("");
      await load();
    }
    setSaving(false);
  }

  function answerVoiceQuestion(rawQuestion: string) {
    const question = rawQuestion.toLowerCase()
      .replace(/[ًٌٍَُِّْـ]/g, "")
      .replace(/[أإآ]/g, "ا")
      .replace(/ة/g, "ه")
      .trim();
    const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Baghdad", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
    const dateInBaghdad = (value: string) => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Baghdad", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(value));
    const completedToday = orders.filter((order) => order.status === "completed" && dateInBaghdad(order.created_at) === today);
    const totalCompleted = (currency: string) => completedToday.filter((order) => order.currency_code === currency).reduce((sum, order) => sum + Number(order.total_amount || 0), 0);
    const moneySummary = (iqd: number, usd: number) => [iqd ? money(iqd, "IQD") : "", usd ? money(usd, "USD") : ""].filter(Boolean).join(" و ") || "لا توجد مبالغ مسجلة";
    const answers: string[] = [];
    const asksSales = /(مبيعات|باع|المبيع|البيع)/.test(question);
    const asksFinance = /(حساب|مصروف|ايراد|ارباح|ربح|فلوس)/.test(question);
    const asksStock = /(مخزون|ستوك|نواقص|ناقص|قليل|قرب يخلص|منتجات)/.test(question) && /(مخزون|ستوك|نواقص|ناقص|قليل|قرب يخلص|رصيد|كميه)/.test(question);
    const asksMessages = /(رسائل|محادثات|انبوكس|الرد)/.test(question);
    const asksTasks = /(مهام|مهمه|متاخر)/.test(question);
    const asksOrders = /(طلب|طلبات|اوردر)/.test(question) && !asksSales;
    const asksStaff = /(موظف|الموظفين|الفريق)/.test(question) && /(اكثر|افضل|احسن|مكمل|منو|مين)/.test(question);

    if (asksSales) {
      answers.push(`المبيعات: ${completedToday.length} طلب مكتمل اليوم بقيمة ${moneySummary(totalCompleted("IQD"), totalCompleted("USD"))}. هذا مجموع الطلبات المكتملة ضمن آخر 500 طلب محمّل، مو بالضرورة المبلغ المقبوض.`);
    }
    if (asksFinance) {
      if (!manager) answers.push("تفاصيل الحسابات المالية متاحة للمدير فقط.");
      else {
        const rows = finance.filter((row) => row.transaction_date === today);
        const sum = (kind: string, currency: string) => rows.filter((row) => row.kind === kind && row.currency_code === currency).reduce((total, row) => total + Number(row.amount || 0), 0);
        answers.push(`الحسابات: إيرادات اليوم ${moneySummary(sum("income", "IQD"), sum("income", "USD"))}، والمصروفات ${moneySummary(sum("expense", "IQD"), sum("expense", "USD"))}. صافي الحركات المسجلة ${moneySummary(sum("income", "IQD") - sum("expense", "IQD"), sum("income", "USD") - sum("expense", "USD"))}، وليس صافي ربح محاسبي. يعتمد على آخر 300 حركة مالية محمّلة.`);
      }
    }
    if (asksStock) {
      const tracked = products.filter((product) => product.stock_quantity !== null && product.low_stock_threshold !== null && product.stock_quantity <= product.low_stock_threshold);
      answers.push(tracked.length
        ? `المخزون: ${tracked.length} منتج وصل لحد التنبيه أو أقل: ${tracked.slice(0, 8).map((product) => `${product.name}، المتبقي ${Number(product.stock_quantity).toLocaleString("en-US")}`).join("؛ ")}.`
        : "المخزون: ماكو منتجات وصلت لحد التنبيه المسجل. المنتجات اللي ما محدد إلها حد تنبيه أو كميتها غير متتبعة ما أگدر أحكم عليها.");
    }
    if (asksMessages) answers.push(`الرسائل: ${waitingConversations.length} محادثة تنتظر الرد من أصل ${conversations.length} محادثة محمّلة (بحد أقصى 500).`);
    if (asksTasks) answers.push(`المهام: ${openTasks.length} مهمة مفتوحة، منها ${overdueTasks.length} متأخرة حسب الموعد المسجل (ضمن آخر 500 مهمة محمّلة).`);
    if (asksOrders) answers.push(`الطلبات: ${activeOrders.length} طلب مفتوح حالياً، و${completedToday.length} طلب مكتمل اليوم ضمن آخر 500 طلب محمّل.`);
    if (asksStaff) {
      const ranked = [...staffMetrics].sort((a, b) => b.completedOrders - a.completedOrders);
      answers.push(ranked.length && ranked[0].completedOrders > 0
        ? `الفريق: حسب عدد الطلبات المكتملة المسندة فقط، المتصدر ${ranked[0].display_name} بعدد ${ranked[0].completedOrders} طلب ضمن البيانات المحمّلة. هذا مو تقييم شامل لجودة الموظف.`
        : "الفريق: ما عندي طلبات مكتملة مسندة كافية حتى أحدد المتصدر.");
    }
    if (!answers.length) {
      answers.push("ما حددت المقصود بدقة. أگدر أجاوب عن المبيعات، الحسابات، المخزون، الرسائل، الطلبات، المهام، أو أداء الفريق. تگدر تجمع أكثر من سؤال بجملة وحدة.");
    }
    setAssistantQuestion(rawQuestion);
    setAssistantAnswer(answers.join("\n\n"));
  }

  function startVoiceAssistant() {
    if (typeof window === "undefined") return;
    const browser = window as Window & { SpeechRecognition?: new () => any; webkitSpeechRecognition?: new () => any };
    const SpeechRecognitionApi = browser.SpeechRecognition || browser.webkitSpeechRecognition;
    if (!SpeechRecognitionApi) {
      setAssistantAnswer("الإملاء الصوتي غير مدعوم بهذا المتصفح حالياً. اكتب سؤالك بالمربع وسأجاوبك من بيانات الشركة.");
      return;
    }
    const recognition = new SpeechRecognitionApi();
    recognition.lang = "ar-IQ";
    recognition.interimResults = false;
    recognition.maxAlternatives = 1;
    recognition.onstart = () => setListening(true);
    recognition.onend = () => setListening(false);
    recognition.onerror = () => { setListening(false); setAssistantAnswer("ما كدرت ألتقط الصوت. تأكد من إذن المايكروفون وجرّب مرة ثانية أو اكتب سؤالك."); };
    recognition.onresult = (event: any) => {
      const transcript = event.results?.[0]?.[0]?.transcript?.trim();
      if (transcript) answerVoiceQuestion(transcript);
      else setAssistantAnswer("ما وصلني كلام واضح. جرّب مرة ثانية.");
    };
    try { recognition.start(); } catch { setListening(false); setAssistantAnswer("تعذر تشغيل المايكروفون. جرّب مرة ثانية أو اكتب سؤالك."); }
  }

  if (!teamAccess) return <Page><PageHeader title="مركز السيطرة" subtitle="هذه الصفحة متاحة للمدير والمشرف فقط."/><Card>لا تملك صلاحية عرض مؤشرات الفريق والإدارة.</Card></Page>;

  return <Page>
    <div className="flex items-center justify-between gap-3">
      <PageHeader title="مركز السيطرة" subtitle={`نظرة تشغيلية موحدة لمساحة العمل: ${membership?.companyName ?? ""}`} />
      <button type="button" onClick={() => void load()} className="inline-flex items-center gap-2 rounded-xl border px-3 py-2 text-xs font-semibold hover:bg-muted"><RefreshCw className="size-4"/> تحديث</button>
    </div>
    {error && <p role="alert" className="rounded-xl bg-destructive/10 p-3 text-sm text-destructive">{error}</p>}
    {notice && <p role="status" className="rounded-xl bg-success-soft p-3 text-sm text-success">{notice}</p>}

    {manager && <Card>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p dir="ltr" className="text-xs font-extrabold tracking-[0.18em] text-primary">MADARIK INTELLIGENCE</p>
          <SectionTitle title="مركز الإشارات الذكية" hint="يجمع المؤشرات الحالية من الرسائل والمهام والطلبات والمخزون والزبائن" />
        </div>
        <Pill tone={loading ? "info" : intelligenceSignals.some((item) => item.tone === "warning") ? "warning" : "success"}>{loading ? "جارٍ التحليل" : intelligenceSignals.length ? `${intelligenceSignals.length} مؤشرات للمتابعة` : "لا توجد إشارات حالية"}</Pill>
      </div>
      {loading ? <p className="text-sm text-muted-foreground">جارٍ تجميع مؤشرات الشركة...</p> : intelligenceSignals.length ? <div className="grid gap-2 sm:grid-cols-2">
        {intelligenceSignals.map((item) => <Link key={item.key} to={item.href} className="flex items-start justify-between gap-3 rounded-xl border p-3 transition-colors hover:bg-muted/40">
          <div className="min-w-0">
            <p className="text-sm font-semibold">{item.title}</p>
            <p className="mt-1 text-xs leading-5 text-muted-foreground">{item.detail}</p>
            <span className="mt-2 inline-block text-[11px] font-semibold text-primary">فتح القسم ←</span>
          </div>
          <Pill tone={item.tone}>{item.count.toLocaleString("en-US")}</Pill>
        </Link>)}
      </div> : <div className="rounded-xl border border-dashed p-4">
        <p className="text-sm font-semibold">ماكو إشارات تحتاج متابعة ضمن البيانات المحمّلة حالياً.</p>
        <p className="mt-1 text-xs leading-5 text-muted-foreground">هذا مو ضمان لخلو النشاط من المشاكل؛ دقة المركز تعتمد على اكتمال وتحديث سجلات الشركة.</p>
      </div>}
      <p className="mt-3 text-[10px] leading-5 text-muted-foreground">المركز يعرض إشارات للمراجعة فقط، ولا يرسل رسائل أو يعدّل الطلبات أو المخزون أو البيانات المالية تلقائياً.</p>
    </Card>}

    {manager && <Card>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p dir="ltr" className="text-xs font-extrabold tracking-[0.18em] text-primary">MADARIK GROWTH</p>
          <SectionTitle title="مركز جاهزية بيانات النمو" hint="فحص مصادر البيانات قبل تفعيل تحليلات المبيعات والأرباح" />
        </div>
        <Pill tone={growthReadiness ? "info" : "warning"}>{growthReadiness ? "تم فحص المصادر" : "جارٍ فحص المصادر"}</Pill>
      </div>
      {!growthReadiness ? <p className="text-sm text-muted-foreground">جارٍ قراءة أعداد السجلات من قاعدة بيانات الشركة حسب صلاحيات المدير…</p> : <>
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          {[
            { label: "المنتجات", value: growthReadiness.products },
            { label: "الطلبات", value: growthReadiness.orders },
            { label: "تفاصيل الطلبات", value: growthReadiness.orderItems },
            { label: "سندات الشراء", value: growthReadiness.purchases },
          ].map((item) => <div key={item.label} className="rounded-xl border bg-muted/20 p-3">
            <p className="text-xs text-muted-foreground">{item.label}</p>
            <p className="mt-1 text-2xl font-extrabold tabular-nums">{item.value === null ? "—" : item.value.toLocaleString("en-US")}</p>
          </div>)}
        </div>
        <div className="mt-4 space-y-2">
          {[
            { label: "المبيعات وتفاصيلها", detail: `الطلبات: ${growthReadiness.orders ?? "غير متاح"} · تفاصيل الأصناف: ${growthReadiness.orderItems ?? "غير متاح"}`, ready: growthReadiness.orders !== null && growthReadiness.orderItems !== null && growthReadiness.orders > 0 && growthReadiness.orderItems > 0 },
            { label: "المشتريات", detail: `السندات: ${growthReadiness.purchases ?? "غير متاح"} · تفاصيل الشراء: ${growthReadiness.purchaseItems ?? "غير متاح"}`, ready: growthReadiness.purchases !== null && growthReadiness.purchaseItems !== null && growthReadiness.purchases > 0 && growthReadiness.purchaseItems > 0 },
            { label: "تتبع حركة المخزون", detail: `حركات مسجلة: ${growthReadiness.inventoryMovements ?? "غير متاح"}`, ready: growthReadiness.inventoryMovements !== null && growthReadiness.inventoryMovements > 0 },
            { label: "تكلفة الأصناف المباعة", detail: growthReadiness.missingCosts === null ? "تعذر فحص تكلفة الأصناف" : growthReadiness.orderItems === 0 ? "لا توجد تفاصيل مبيعات لاختبار التكلفة" : growthReadiness.missingCosts === 0 ? "كل تفاصيل الطلبات تحتوي تكلفة محفوظة" : `تفاصيل بلا تكلفة محفوظة: ${growthReadiness.missingCosts}`, ready: growthReadiness.missingCosts === 0 && (growthReadiness.orderItems ?? 0) > 0 },
            { label: "التحصيل والاسترجاع", detail: `دفعات: ${growthReadiness.payments ?? "غير متاح"} · استرجاعات: ${growthReadiness.refunds ?? "غير متاح"} · مرتجعات أصناف: ${growthReadiness.returns ?? "غير متاح"}`, ready: growthReadiness.payments !== null && growthReadiness.payments > 0 },
            { label: "الحركات المالية", detail: `سجلات مالية: ${growthReadiness.finance ?? "غير متاح"}`, ready: growthReadiness.finance !== null && growthReadiness.finance > 0 },
          ].map((item) => <div key={item.label} className="flex flex-col gap-2 rounded-xl border px-3 py-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="min-w-0"><p className="text-sm font-semibold">{item.label}</p><p className="mt-1 text-xs leading-5 text-muted-foreground">{item.detail}</p></div>
            <Pill tone={item.ready ? "success" : "warning"}>{item.ready ? "بيانات موجودة" : "بيانات غير كافية"}</Pill>
          </div>)}
        </div>
      </>}
      <p className="mt-3 text-[11px] leading-5 text-muted-foreground">الأعداد دقيقة حسب السجلات التي تسمح صلاحيات المدير بقراءتها. وجود سجلات لا يعني اكتمالها المحاسبي؛ لا تُعرض أرباح أو توقعات حتى تتوفر بيانات كافية وتُراجع قواعد الحساب. هذا الفحص لا يغيّر أي طلب أو مخزون أو حركة مالية.</p>
    </Card>}
    {manager && <Card>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p dir="ltr" className="text-xs font-extrabold tracking-[0.18em] text-primary">SMART INVENTORY</p>
          <SectionTitle title="ذكاء المخزون" hint="مراقبة النواقص وحركة البضاعة من سجلات الشركة" />
        </div>
        <Pill tone={loading ? "info" : lowStockProducts.length + lowStockVariants.length > 0 ? "warning" : "success"}>{loading ? "جارٍ التحليل" : lowStockProducts.length + lowStockVariants.length > 0 ? "يحتاج متابعة" : "لا توجد تنبيهات مسجلة"}</Pill>
      </div>
      {loading ? <p className="text-sm text-muted-foreground">جارٍ فحص أرصدة المخزون والحركات...</p> : error && products.length === 0 ? <p className="text-sm text-warning">تعذر تحميل بيانات المخزون. راجع صلاحيات الوصول أو أعد المحاولة.</p> : products.length === 0 ? (
        <div className="rounded-xl border border-dashed p-4">
          <p className="text-sm font-semibold">ماكو منتجات فعّالة مسجلة حالياً.</p>
          <p className="mt-1 text-xs text-muted-foreground">أضف المنتجات وسجّل فواتير الشراء حتى يبدأ مدارك بمراقبة المخزون.</p>
        </div>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            <div className="rounded-xl bg-muted/50 p-3"><p className="text-[11px] text-muted-foreground">منتجات فعّالة</p><p className="mt-1 text-xl font-extrabold tabular-nums">{products.length}</p></div>
            <div className="rounded-xl bg-muted/50 p-3"><p className="text-[11px] text-muted-foreground">منتجات تحت الحد</p><p className="mt-1 text-xl font-extrabold tabular-nums">{lowStockProducts.length}</p></div>
            <div className="rounded-xl bg-muted/50 p-3"><p className="text-[11px] text-muted-foreground">متغيرات تحت الحد</p><p className="mt-1 text-xl font-extrabold tabular-nums">{lowStockVariants.length}</p></div>
            <div className="rounded-xl bg-muted/50 p-3"><p className="text-[11px] text-muted-foreground">مخزون غير متتبع</p><p className="mt-1 text-xl font-extrabold tabular-nums">{untrackedStockProducts.length}</p></div>
          </div>
          {(lowStockProducts.length > 0 || lowStockVariants.length > 0) ? <div className="space-y-2">
            <p className="text-xs font-semibold">أصناف تحتاج مراجعة</p>
            {lowStockProducts.slice(0, 5).map((product) => <div key={product.id} className="flex items-center justify-between gap-3 rounded-xl border p-3">
              <span className="min-w-0 truncate text-xs font-semibold">{product.name}</span>
              <span className="shrink-0 text-xs text-warning">{product.stock_quantity} متوفر · الحد {product.low_stock_threshold}</span>
            </div>)}
            {lowStockVariants.slice(0, 5).map((variant) => {
              const parent = variantProductMap.get(variant.product_id);
              return <div key={variant.id} className="flex items-center justify-between gap-3 rounded-xl border p-3">
                <span className="min-w-0 truncate text-xs font-semibold">{parent?.name || "منتج"} · {[variant.size_label, variant.color_label, variant.sku].filter(Boolean).join(" / ") || "متغير"}</span>
                <span className="shrink-0 text-xs text-warning">{variant.stock_quantity} متوفر · الحد المرجعي {parent?.low_stock_threshold}</span>
              </div>;
            })}
          </div> : <p className="text-xs text-muted-foreground">لا توجد أصناف تحت حدود التنبيه المضبوطة. هذا لا يعني أن كل المنتجات لديها حد تنبيه محدد.</p>}
          <div className="rounded-xl border p-3">
            <p className="text-xs font-semibold">حركة المخزون — آخر {inventoryMovements.length} حركة محمّلة</p>
            <div className="mt-2 flex flex-wrap gap-3 text-xs">
              <span>إدخال: <strong className="tabular-nums">{positiveMovements}</strong></span>
              <span>إخراج: <strong className="tabular-nums">{negativeMovements}</strong></span>
              <span>حركات أخرى/صفرية: <strong className="tabular-nums">{inventoryMovements.length - positiveMovements - negativeMovements}</strong></span>
            </div>
            {inventoryMovements.length > 0 ? <div className="mt-2 space-y-2 border-t pt-2">
              {inventoryMovements.slice(0, 4).map((movement) => <div key={movement.id} className="flex items-center justify-between gap-3 text-[11px]">
                <span className="min-w-0 truncate">{products.find((product) => product.id === movement.product_id)?.name || "منتج"} · {movementReasonName[movement.reason] || "حركة مخزون"}</span>
                <span className={Number(movement.quantity_delta) < 0 ? "shrink-0 text-warning" : "shrink-0 text-primary"}>{Number(movement.quantity_delta) > 0 ? "+" : ""}{Number(movement.quantity_delta)}</span>
              </div>)}
            </div> : <p className="mt-2 text-[11px] text-muted-foreground">لا توجد حركات مخزون مسجلة ضمن البيانات المتاحة.</p>}
          </div>
          <p className="text-[10px] leading-5 text-muted-foreground">يعتمد تنبيه المنتج على حد المخزون الذي ضبطه المدير. المتغيرات تستخدم حد المنتج كمرجع فقط. الحركات تعرض آخر 300 سجل كحد أقصى. لا يتم تعديل الكميات أو إنشاء طلب شراء تلقائياً.</p>
        </>
      )}
      <div className="flex justify-end"><Link to="/purchases" className="text-sm font-semibold text-primary">فتح المشتريات والمخزون ←</Link></div>
    </Card>}
    {manager && <Card>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p dir="ltr" className="text-xs font-extrabold tracking-[0.18em] text-primary">AI SALES</p>
          <SectionTitle title="فرص المبيعات الذكية" hint="متابعة الزبائن اعتماداً على آخر طلب مكتمل مسجل" />
        </div>
        <Pill tone={completedCustomerOrders > 0 ? "info" : "warning"}>{completedCustomerOrders > 0 ? "تحليل أولي" : "بانتظار بيانات المبيعات"}</Pill>
      </div>
      {loading ? <p className="text-sm text-muted-foreground">جارٍ تحليل الطلبات والزبائن…</p> : completedCustomerOrders === 0 ? <div className="rounded-xl border border-dashed p-4">
        <p className="text-sm font-semibold">ماكو بيانات مبيعات مكتملة مرتبطة بزبائن حالياً.</p>
        <p className="mt-1 text-xs leading-6 text-muted-foreground">سجّل طلبات مكتملة واربطها بملفات الزبائن حتى يگدر مدارك يحدد فرص إعادة الشراء. ما راح يعرض أسماء أو فرص افتراضية.</p>
      </div> : salesOpportunities.length === 0 ? <div className="rounded-xl border border-dashed p-4">
        <p className="text-sm font-semibold">ما ظهرت حالياً فرصة متابعة تجاوزت 30 يوم.</p>
        <p className="mt-1 text-xs leading-6 text-muted-foreground">تم فحص الطلبات المكتملة المرتبطة بالزبائن ضمن آخر 500 طلب محمّل. هذا لا يعني عدم وجود زبائن في سجلات أقدم.</p>
      </div> : <div className="space-y-2">
        {salesOpportunities.map((item) => <div key={item.customer.id} className="flex flex-col gap-2 rounded-xl border p-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0">
            <p className="truncate text-sm font-semibold">{item.customer.full_name}</p>
            <p className="mt-1 text-xs text-muted-foreground">{item.customer.phone || "لا يوجد رقم هاتف مسجل"} · {item.completedOrders} طلب مكتمل · آخر شراء قبل {item.daysSince} يوم</p>
          </div>
          <Pill tone="warning">فرصة متابعة</Pill>
        </div>)}
        <p className="text-xs leading-5 text-muted-foreground">هذه قائمة متابعة مقترحة وليست توقعاً مؤكداً للشراء. تعتمد على آخر 500 طلب محمّل وملفات الزبائن المحمّلة، ولا ترسل أي رسالة تلقائياً.</p>
      </div>}
      <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
        <p className="text-[11px] text-muted-foreground">طلبات مكتملة مرتبطة بزبائن ضمن البيانات المحمّلة: {completedCustomerOrders}</p>
        <Link to="/customers" className="text-sm font-semibold text-primary">فتح ملفات الزبائن ←</Link>
      </div>
    </Card>}
    <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
      <Card><div className="flex items-center justify-between"><p className="text-xs text-muted-foreground">الطلبات المفتوحة</p><ShoppingCart className="size-4 text-muted-foreground"/></div><p className="mt-2 text-2xl font-bold">{activeOrders.length}</p><Link to="/orders" className="mt-2 inline-block text-xs font-semibold text-primary">إدارة الطلبات ←</Link></Card>
      <Card><div className="flex items-center justify-between"><p className="text-xs text-muted-foreground">رسائل تنتظر الرد</p><Inbox className="size-4 text-muted-foreground"/></div><p className="mt-2 text-2xl font-bold">{waitingConversations.length}</p><Link to="/inbox" className="mt-2 inline-block text-xs font-semibold text-primary">فتح الصندوق ←</Link></Card>
      <Card><div className="flex items-center justify-between"><p className="text-xs text-muted-foreground">مهام مكتملة</p><Activity className="size-4 text-muted-foreground"/></div><p className="mt-2 text-2xl font-bold">{completedTasks.length}<span className="ms-1 text-xs font-normal text-muted-foreground">/ {tasks.length}</span></p><Link to="/tasks" className="mt-2 inline-block text-xs font-semibold text-primary">إدارة المهام ←</Link></Card>
      <Card><div className="flex items-center justify-between"><p className="text-xs text-muted-foreground">نقاط الولاء المتداولة</p><Award className="size-4 text-muted-foreground"/></div><p className="mt-2 text-2xl font-bold">{loyaltyPointsTotal.toLocaleString("en-US")}</p><span className="mt-2 inline-block text-xs text-muted-foreground">{loyalty.length} زبون مشترك</span></Card>
    </div>

    <Card>
      <SectionTitle title="المساعد الإداري الذكي" hint="مؤشرات تلقائية من بيانات الشركة" />
      <div className="mb-3 flex items-center gap-2 text-xs text-muted-foreground"><Bot className="size-4"/> توصيات تشغيلية مبنية على الطلبات والرسائل والمهام والولاء المسجل</div>
      <div className="grid gap-3 md:grid-cols-2">
        {insights.map((item) => <div key={item.title} className="rounded-xl border p-3">
          <div className="mb-1 flex items-center gap-2"><Pill tone={item.tone}>{item.tone === "warning" ? "يحتاج متابعة" : item.tone === "success" ? "معلومة" : "متابعة"}</Pill><p className="text-sm font-semibold">{item.title}</p></div>
          <p className="text-xs leading-6 text-muted-foreground">{item.detail}</p>
        </div>)}
      </div>
      <p className="mt-3 text-[11px] text-muted-foreground">هذه النسخة تحلل البيانات المسجلة بقواعد تشغيلية، وليست اتصالاً بنموذج ذكاء اصطناعي خارجي.</p>
    </Card>

    <Card>
      <SectionTitle title="مدير مدارك الصوتي" hint="اسأل باللهجة العراقية عن بيانات شركتك"/>
      <div className="rounded-2xl border bg-muted/30 p-3">
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" onClick={startVoiceAssistant} disabled={listening || loading} className="inline-flex items-center gap-2 rounded-xl bg-primary px-4 py-3 text-sm font-bold text-primary-foreground disabled:opacity-50">{listening ? "أسمعك هسه…" : "🎙️ اسأل مدارك صوتياً"}</button>
          <span className="text-xs text-muted-foreground">{loading ? "جارٍ تحميل بيانات الشركة…" : "الإجابة تعتمد على البيانات المسجلة والمتاحة لصلاحيتك."}</span>
        </div>
        <form onSubmit={(event) => { event.preventDefault(); if (assistantQuestion.trim()) answerVoiceQuestion(assistantQuestion); }} className="mt-3 flex flex-col gap-2 sm:flex-row">
          <input value={assistantQuestion} onChange={(event) => setAssistantQuestion(event.target.value)} placeholder="مثلاً: شكد مبيعات اليوم؟" className="min-w-0 flex-1 rounded-xl border bg-background px-3 py-3 text-sm"/>
          <button type="submit" disabled={loading || !assistantQuestion.trim()} className="rounded-xl border px-4 py-3 text-sm font-semibold disabled:opacity-50">اسأل</button>
        </form>
        {assistantAnswer && <div className="mt-3 rounded-xl bg-background p-3" aria-live="polite"><p className="mb-1 text-xs font-bold text-primary">جواب مدارك</p><p className="text-sm leading-7">{assistantAnswer}</p></div>}
        <div className="mt-3 flex flex-wrap gap-2">
          {["شكد مبيعات اليوم؟","شنو المنتجات الناقصة؟","كم رسالة تنتظر الرد؟","كم مهمة متأخرة؟","منو أكثر موظف مكمل طلبات؟"].map((sample) => <button key={sample} type="button" onClick={() => answerVoiceQuestion(sample)} className="rounded-full border bg-background px-3 py-2 text-xs hover:bg-muted">{sample}</button>)}
        </div>
      </div>
      <p className="mt-3 text-[11px] text-muted-foreground">نسخة أولى: تحويل الصوت إلى نص يعتمد على دعم المتصفح وإذن المايكروفون، وقد تعالج خدمة المتصفح الصوت وفق إعداداتها وسياسة خصوصيتها. مدارك لا يخزن التسجيل الصوتي؛ فهم السؤال وحساب النتائج يتمان بقواعد واضحة من بيانات الشركة، ولا يوجد حالياً نموذج محادثة خارجي.</p>
    </Card>

    <Card>
      <SectionTitle title="أداء الفريق" hint="من الطلبات والمهام وسجلات الحضور المحفوظة" />
      {loading ? <p className="text-sm text-muted-foreground">جارٍ تحميل المؤشرات…</p> : staffMetrics.length === 0 ? <p className="text-sm text-muted-foreground">لا يوجد موظفون أو مشرفون مسجلون في هذه المساحة بعد.</p> : <div className="overflow-x-auto">
        <table className="w-full min-w-[620px] text-right text-xs">
          <thead><tr className="border-b text-muted-foreground"><th className="p-2">الموظف</th><th className="p-2">الدور</th><th className="p-2">مهام مكتملة</th><th className="p-2">مهام مفتوحة</th><th className="p-2">طلبات مكتملة</th><th className="p-2">ساعات حضور</th></tr></thead>
          <tbody>{staffMetrics.map((member) => <tr key={member.user_id} className="border-b last:border-0"><td className="p-2 font-semibold">{member.display_name}</td><td className="p-2">{member.role === "supervisor" ? "مشرف" : "موظف"}</td><td className="p-2">{member.doneTasks}</td><td className="p-2">{member.openTasks}</td><td className="p-2">{member.completedOrders}</td><td className="p-2">{(member.minutes / 60).toFixed(1)}</td></tr>)}</tbody>
        </table>
      </div>}
      <p className="mt-3 text-[11px] text-muted-foreground">التقييم الحالي إحصائي، ولا يحسب جودة الردود أو رضا الزبائن لعدم توفر قياسات موثوقة كافية بعد.</p>
    </Card>

    <Card>
      <SectionTitle title="ولاء الزبائن" hint="إضافة النقاط أو تسجيل استبدالها" />
      <form onSubmit={(event) => void submitLoyalty(event)} className="grid gap-2 sm:grid-cols-2">
        <select required value={loyaltyCustomer} onChange={(event) => setLoyaltyCustomer(event.target.value)} className="rounded-xl border bg-background px-3 py-3 text-sm"><option value="">اختر الزبون</option>{customers.map((customer) => <option key={customer.id} value={customer.id}>{customer.full_name}{customer.phone ? ` — ${customer.phone}` : ""}</option>)}</select>
        <div className="grid grid-cols-2 gap-2"><select value={loyaltyAction} onChange={(event) => setLoyaltyAction(event.target.value as "earn" | "redeem")} className="rounded-xl border bg-background px-3 py-3 text-sm"><option value="earn">إضافة نقاط</option><option value="redeem">استبدال نقاط</option></select><input required type="number" min="1" max="100000" step="1" value={loyaltyPoints} onChange={(event) => setLoyaltyPoints(event.target.value)} placeholder="عدد النقاط" className="min-w-0 rounded-xl border bg-background px-3 py-3 text-sm"/></div>
        <input value={loyaltyNote} onChange={(event) => setLoyaltyNote(event.target.value)} maxLength={300} placeholder="ملاحظة (اختياري)" className="rounded-xl border bg-background px-3 py-3 text-sm"/>
        <button disabled={saving || !customers.length} className="rounded-xl bg-primary px-4 py-3 text-sm font-semibold text-primary-foreground disabled:opacity-50">{saving ? "جارٍ الحفظ…" : "حفظ حركة النقاط"}</button>
      </form>
      <div className="mt-4 space-y-2">{loyalty.slice(0, 8).map((account) => <div key={account.id} className="flex items-center justify-between gap-3 rounded-xl bg-muted/50 px-3 py-2 text-xs"><div><p className="font-semibold">{customerNames.get(account.customer_id) ?? "زبون"}</p><p className="text-muted-foreground">{tierName[account.tier] ?? account.tier} · مجموع النقاط المكتسبة {account.lifetime_points.toLocaleString("en-US")}</p></div><p className="font-bold">{account.points_balance.toLocaleString("en-US")} نقطة</p></div>)}
        {!loyalty.length && <p className="text-xs text-muted-foreground">لا توجد أرصدة ولاء بعد. اختر زبوناً وأضف له أول نقاط.</p>}</div>
    </Card>

    {manager && <Card>
      <SectionTitle title="الحسابات والأرباح" hint="تسجيل الإيرادات والمصروفات يدوياً" />
      <div className="mb-4 grid grid-cols-2 gap-3">
        <div className="rounded-xl bg-success/10 p-3"><p className="text-xs text-muted-foreground">صافي IQD</p><p className="mt-1 font-bold">{money(totalByCurrency("income","IQD") - totalByCurrency("expense","IQD"),"IQD")}</p></div>
        <div className="rounded-xl bg-secondary p-3"><p className="text-xs text-muted-foreground">صافي USD</p><p className="mt-1 font-bold">{money(totalByCurrency("income","USD") - totalByCurrency("expense","USD"),"USD")}</p></div>
      </div>
      <form onSubmit={(event) => void submitFinance(event)} className="grid gap-2 sm:grid-cols-2">
        <select value={financeKind} onChange={(event) => setFinanceKind(event.target.value as "income" | "expense")} className="rounded-xl border bg-background px-3 py-3 text-sm"><option value="income">إيراد</option><option value="expense">مصروف</option></select>
        <input required type="number" min="0.01" step="0.01" value={financeAmount} onChange={(event) => setFinanceAmount(event.target.value)} placeholder="المبلغ" className="rounded-xl border bg-background px-3 py-3 text-sm"/>
        <select value={financeCurrency} onChange={(event) => setFinanceCurrency(event.target.value)} className="rounded-xl border bg-background px-3 py-3 text-sm"><option value="IQD">دينار عراقي IQD</option><option value="USD">دولار USD</option></select>
        <input required maxLength={80} value={financeCategory} onChange={(event) => setFinanceCategory(event.target.value)} placeholder="التصنيف: مبيعات، إيجار، رواتب…" className="rounded-xl border bg-background px-3 py-3 text-sm"/>
        <input type="date" value={financeDate} onChange={(event) => setFinanceDate(event.target.value)} className="rounded-xl border bg-background px-3 py-3 text-sm"/>
        <input maxLength={500} value={financeDescription} onChange={(event) => setFinanceDescription(event.target.value)} placeholder="تفاصيل إضافية (اختياري)" className="rounded-xl border bg-background px-3 py-3 text-sm"/>
        <button disabled={saving} className="rounded-xl bg-primary px-4 py-3 text-sm font-semibold text-primary-foreground disabled:opacity-50 sm:col-span-2">{saving ? "جارٍ الحفظ…" : "حفظ الحركة المالية"}</button>
      </form>
      <div className="mt-4 space-y-2">{finance.slice(0, 10).map((row) => <div key={row.id} className="flex items-center justify-between gap-3 rounded-xl border px-3 py-2 text-xs"><div><p className="font-semibold">{row.category}</p><p className="text-muted-foreground">{row.transaction_date}{row.description ? ` · ${row.description}` : ""}</p></div><p className={row.kind === "income" ? "font-bold text-success" : "font-bold text-destructive"}>{row.kind === "income" ? "+" : "−"} {money(Number(row.amount),row.currency_code)}</p></div>)}
        {!finance.length && <p className="text-xs text-muted-foreground">لم تُسجل حركات مالية بعد. ابدأ بإدخال أول إيراد أو مصروف.</p>}</div>
      <div className="mt-3 flex gap-4 text-xs text-muted-foreground"><span>إجمالي الإيرادات: {money(totalByCurrency("income","IQD"),"IQD")} · {money(totalByCurrency("income","USD"),"USD")}</span><span>إجمالي المصروفات: {money(totalByCurrency("expense","IQD"),"IQD")} · {money(totalByCurrency("expense","USD"),"USD")}</span></div>
      <p className="mt-3 text-[11px] text-muted-foreground">الأرقام تعتمد على الحركات التي يسجلها المدير هنا؛ لا يتم استيراد كشف البنك أو مطابقة المدفوعات تلقائياً حالياً.</p>
    </Card>}

    <div className="grid gap-3 sm:grid-cols-2">
      <Card><div className="flex items-center gap-2"><Inbox className="size-5 text-primary"/><p className="font-semibold">صندوق الرسائل الموحد</p></div><p className="mt-2 text-xs leading-6 text-muted-foreground">إدارة المحادثات المسجلة داخل النظام. استقبال وإرسال رسائل المنصات الخارجية يحتاج إكمال OAuth وربط APIs الرسمية.</p><Link to="/inbox" className="mt-3 inline-block text-sm font-semibold text-primary">الانتقال لصندوق الرسائل ←</Link></Card>
      <Card><div className="flex items-center gap-2"><ShoppingCart className="size-5 text-primary"/><p className="font-semibold">إدارة الطلبات</p></div><p className="mt-2 text-xs leading-6 text-muted-foreground">متابعة حالة الطلبات والمدفوعات وربطها بالزبائن والمنتجات والموظفين.</p><Link to="/orders" className="mt-3 inline-block text-sm font-semibold text-primary">الانتقال للطلبات ←</Link></Card>
    </div>
    {loading && <p className="text-center text-xs text-muted-foreground">جارٍ تحديث بيانات المركز…</p>}
  </Page>;
}

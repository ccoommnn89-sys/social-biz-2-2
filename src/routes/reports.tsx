import { createFileRoute } from "@tanstack/react-router";
import { getArabicErrorMessage } from "@/lib/error-messages";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Card, Page, PageHeader, Pill, SectionTitle, Stat } from "@/components/app/ui";
import { useAuth } from "@/lib/auth";
import { useRole } from "@/lib/role";
import { supabase } from "@/lib/supabase";
import { pageHead } from "@/lib/seo";
import type { Platform } from "@/lib/demo-data";

export const Route = createFileRoute("/reports")({
  head: () => pageHead("التقارير", "تقارير المحادثات والطلبات والتحصيل والمخزون."),
  component: ReportsPage,
});

const platformLabels: Record<Platform, string> = {
  instagram: "Instagram",
  facebook: "Facebook",
  whatsapp: "WhatsApp",
  tiktok: "TikTok",
};

type Period = "day" | "month";
type BranchOption = { id: string; name: string; is_default: boolean };
type Conversation = { platform: Platform; status: string };
type OrderRow = {
  id: string;
  order_number: number;
  status: string;
  currency_code: string;
  total_amount: number;
  inventory_applied_at: string | null;
  created_at: string;
};
type OrderItemRow = { id: string; order_id: string; product_name: string; quantity: number; unit_price: number; line_total: number | null; unit_cost: number | null };
type ReturnRow = { order_item_id: string; quantity: number };
type MoneyRow = { amount: number; currency_code: string; created_at: string };
type FinanceRow = {
  amount: number;
  currency_code: string;
  kind: string;
  category: string | null;
  transaction_date: string;
};
type ProductRow = {
  id: string;
  name: string;
  stock_quantity: number | null;
  low_stock_threshold: number | null;
};
type AuditRow = {
  action: string;
  entity_type: string;
  entity_id: string | null;
  created_at: string;
};

type BusinessReport = {
  orders: OrderRow[];
  items: OrderItemRow[];
  returns: ReturnRow[];
  payments: MoneyRow[];
  refunds: MoneyRow[];
  finance: FinanceRow[];
  products: ProductRow[];
  auditLogs: AuditRow[];
};

const baghdadDateKey = (date = new Date()) => {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Baghdad",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);
  const get = (type: string) => parts.find((part) => part.type === type)?.value ?? "";
  return `${get("year")}-${get("month")}-${get("day")}`;
};

function getPeriodRange(period: Period) {
  const today = baghdadDateKey();
  const [year, month, day] = today.split("-").map(Number);
  const startDate = period === "day" ? today : `${year}-${String(month).padStart(2, "0")}-01`;
  const nextDate = period === "day"
    ? new Date(Date.UTC(year, month - 1, day + 1)).toISOString().slice(0, 10)
    : new Date(Date.UTC(year, month, 1)).toISOString().slice(0, 10);
  return {
    startDate,
    endDate: nextDate,
    startAt: new Date(`${startDate}T00:00:00+03:00`).toISOString(),
    endAt: new Date(`${nextDate}T00:00:00+03:00`).toISOString(),
  };
}

const csvCell = (value: unknown) => `"${String(value ?? "").replace(/"/g, '""')}"`;
function downloadCsv(filename: string, rows: unknown[][]) {
  const csv = "\uFEFF" + rows.map((row) => row.map(csvCell).join(",")).join("\r\n");
  const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8;" }));
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
const emptyMoney = () => ({ IQD: 0, USD: 0 });
function sumMoney<T extends { amount: number; currency_code: string }>(rows: T[]) {
  const result = emptyMoney();
  for (const row of rows) {
    if (row.currency_code === "IQD" || row.currency_code === "USD") {
      result[row.currency_code] += Number(row.amount) || 0;
    }
  }
  return result;
}
function formatMoney(value: number, currency: "IQD" | "USD") {
  return `${value.toLocaleString("en-US", { maximumFractionDigits: 2 })} ${currency}`;
}
function MoneyLines({ values, loading = false }: { values: { IQD: number; USD: number }; loading?: boolean }) {
  if (loading) return <p className="mt-2 text-sm text-muted-foreground">جارٍ الحساب...</p>;
  return (
    <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-sm font-bold tabular-nums">
      <span>{formatMoney(values.IQD, "IQD")}</span>
      <span>{formatMoney(values.USD, "USD")}</span>
    </div>
  );
}

function ReportsPage() {
  const { membership } = useAuth();
  const { role } = useRole();
  const isManager = role === "manager";
  const [period, setPeriod] = useState<Period>("day");
  const [rows, setRows] = useState<Conversation[]>([]);
  const [branches, setBranches] = useState<BranchOption[]>([]);
  const [selectedBranchId, setSelectedBranchId] = useState("all");
  const [business, setBusiness] = useState<BusinessReport | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [priceReductionPercent, setPriceReductionPercent] = useState(5);

  const range = useMemo(() => getPeriodRange(period), [period]);

  const load = useCallback(async () => {
    if (!membership) return;
    setLoading(true);
    setError("");
    if (isManager) {
      setBusiness(null);
      const { data: branchRows, error: branchError } = await supabase.from("company_branches")
        .select("id,name,is_default").eq("company_id", membership.companyId).eq("is_active", true)
        .order("is_default", { ascending: false }).order("name");
      if (branchError) setError(getArabicErrorMessage(branchError));
      else setBranches((branchRows ?? []) as BranchOption[]);
    }

    const { data: conversationRows, error: conversationError } = await supabase
      .from("conversations")
      .select("platform,status")
      .eq("company_id", membership.companyId);

    if (conversationError) {
      setError(getArabicErrorMessage(conversationError));
      setRows([]);
    } else {
      setRows((conversationRows ?? []) as Conversation[]);
    }

    if (isManager) {
      let ordersQuery = supabase.from("orders")
        .select("id,order_number,status,currency_code,total_amount,inventory_applied_at,created_at")
        .eq("company_id", membership.companyId)
        .gte("created_at", range.startAt).lt("created_at", range.endAt)
        .order("created_at", { ascending: false }).limit(5000);
      let paymentsQuery = supabase.from("company_order_payments")
        .select("amount,currency_code,created_at")
        .eq("company_id", membership.companyId)
        .gte("created_at", range.startAt).lt("created_at", range.endAt).limit(5000);
      let refundsQuery = supabase.from("company_order_payment_refunds")
        .select("amount,currency_code,created_at")
        .eq("company_id", membership.companyId)
        .gte("created_at", range.startAt).lt("created_at", range.endAt).limit(5000);
      let financeQuery = supabase.from("company_financial_transactions")
        .select("amount,currency_code,kind,category,transaction_date")
        .eq("company_id", membership.companyId)
        .gte("transaction_date", range.startDate).lt("transaction_date", range.endDate).limit(5000);
      let productsQuery = supabase.from("products")
        .select("id,name,stock_quantity,low_stock_threshold")
        .eq("company_id", membership.companyId).eq("is_active", true).order("name").limit(1000);
      if (selectedBranchId !== "all") {
        ordersQuery = ordersQuery.eq("branch_id", selectedBranchId);
        paymentsQuery = paymentsQuery.eq("branch_id", selectedBranchId);
        refundsQuery = refundsQuery.eq("branch_id", selectedBranchId);
        financeQuery = financeQuery.eq("branch_id", selectedBranchId);
        productsQuery = productsQuery.eq("branch_id", selectedBranchId);
      }
      const auditQuery = supabase.from("audit_logs")
        .select("action,entity_type,entity_id,created_at")
        .eq("company_id", membership.companyId)
        .gte("created_at", range.startAt).lt("created_at", range.endAt)
        .order("created_at", { ascending: false }).limit(1000);
      const [ordersResult, paymentsResult, refundsResult, financeResult, productsResult, auditResult] = await Promise.all([
        ordersQuery, paymentsQuery, refundsQuery, financeQuery, productsQuery, auditQuery,
      ]);

      const firstError = ordersResult.error || paymentsResult.error || refundsResult.error || financeResult.error || productsResult.error || auditResult.error;
      if (firstError) {
        setError((previous) => previous || getArabicErrorMessage(firstError));
        setBusiness(null);
      } else {
        const orders = (ordersResult.data ?? []) as OrderRow[];
        const orderIds = orders.map((order) => order.id);
        let items: OrderItemRow[] = [];
        let itemsLoadFailed = false;
        if (orderIds.length) {
          let itemsQuery = supabase.from("order_items")
            .select("id,order_id,product_name,quantity,unit_price,line_total,unit_cost")
            .eq("company_id", membership.companyId).in("order_id", orderIds).limit(10000);
          if (selectedBranchId !== "all") itemsQuery = itemsQuery.eq("branch_id", selectedBranchId);
          const { data: itemRows, error: itemsError } = await itemsQuery;
          if (itemsError) {
            itemsLoadFailed = true;
            setError((previous) => previous || getArabicErrorMessage(itemsError));
          } else items = (itemRows ?? []) as OrderItemRow[];
        }
        let returnRows: ReturnRow[] = [];
        let returnsError: { message: string } | null = null;
        if (orderIds.length) {
          let returnsQuery = supabase.from("company_order_item_returns").select("order_item_id,quantity")
            .eq("company_id", membership.companyId).in("order_id", orderIds).limit(10000);
          if (selectedBranchId !== "all") returnsQuery = returnsQuery.eq("branch_id", selectedBranchId);
          const result = await returnsQuery;
          returnRows = (result.data ?? []) as ReturnRow[];
          returnsError = result.error;
        }
        if (returnsError) setError((previous) => previous || getArabicErrorMessage(returnsError));
        if (itemsLoadFailed || returnsError) {
          setBusiness(null);
        } else {
          setBusiness({
            orders,
            items,
            returns: (returnRows ?? []) as ReturnRow[],
            payments: (paymentsResult.data ?? []) as MoneyRow[],
            refunds: (refundsResult.data ?? []) as MoneyRow[],
            finance: (financeResult.data ?? []) as FinanceRow[],
            products: (productsResult.data ?? []) as ProductRow[],
            auditLogs: (auditResult.data ?? []) as AuditRow[],
          });
        }
      }
    } else {
      setBusiness(null);
    }

    setLoading(false);
  }, [membership, isManager, range, selectedBranchId]);

  useEffect(() => { void load(); }, [load]);

  const platforms = (["instagram", "facebook", "whatsapp", "tiktok"] as Platform[])
    .map((platform) => ({ platform, count: rows.filter((row) => row.platform === platform).length }));
  const open = rows.filter((row) => row.status !== "closed").length;
  const waiting = rows.filter((row) => row.status === "waiting").length;
  const ai = rows.filter((row) => row.status === "ai").length;
  const max = Math.max(1, ...platforms.map((item) => item.count));

  const orders = business?.orders ?? [];
  const validOrders = orders.filter((order) => order.status !== "cancelled");
  const completedOrders = orders.filter((order) => order.status === "completed");
  const completedOrderIds = new Set(completedOrders.filter((order) => order.inventory_applied_at).map((order) => order.id));
  const orderedValue = sumMoney(validOrders.map((order) => ({ amount: order.total_amount, currency_code: order.currency_code })));
  const collected = sumMoney(business?.payments ?? []);
  const refunded = sumMoney(business?.refunds ?? []);
  const expenses = sumMoney((business?.finance ?? []).filter((row) => row.kind === "expense" && row.category !== "استرجاع طلب"));
  const otherIncome = sumMoney((business?.finance ?? []).filter((row) => row.kind === "income" && row.category !== "تحصيل طلب"));
  const netCash = {
    IQD: collected.IQD - refunded.IQD - expenses.IQD,
    USD: collected.USD - refunded.USD - expenses.USD,
  };
  const completedItems = (business?.items ?? []).filter((item) => completedOrderIds.has(item.order_id));
  const quantityCompleted = completedItems.reduce((total, item) => total + Number(item.quantity || 0), 0);
  const orderCurrencies = new Map(orders.map((order) => [order.id, order.currency_code]));
  const returnedByItem = new Map<string, number>();
  for (const returned of business?.returns ?? []) {
    returnedByItem.set(returned.order_item_id, (returnedByItem.get(returned.order_item_id) ?? 0) + Number(returned.quantity || 0));
  }
  const netItemSalesRows: { amount: number; currency_code: string }[] = [];
  const cogsRows: { amount: number; currency_code: string }[] = [];
  let returnedQuantity = 0;
  let missingCostItems = 0;
  for (const item of completedItems) {
    const quantity = Number(item.quantity) || 0;
    const returned = Math.min(quantity, returnedByItem.get(item.id) ?? 0);
    const soldQuantity = Math.max(0, quantity - returned);
    returnedQuantity += returned;
    if (soldQuantity <= 0) continue;
    const currencyCode = orderCurrencies.get(item.order_id);
    if (!currencyCode) continue;
    const lineTotal = Number(item.line_total ?? Number(item.unit_price) * quantity) || 0;
    netItemSalesRows.push({ amount: quantity > 0 ? lineTotal * soldQuantity / quantity : 0, currency_code: currencyCode });
    if (item.unit_cost === null || item.unit_cost === undefined) missingCostItems += 1;
    else cogsRows.push({ amount: Number(item.unit_cost) * soldQuantity, currency_code: currencyCode });
  }
  const netItemSales = sumMoney(netItemSalesRows);
  const costOfGoodsSold = sumMoney(cogsRows);
  const grossProfit = {
    IQD: netItemSales.IQD - costOfGoodsSold.IQD,
    USD: netItemSales.USD - costOfGoodsSold.USD,
  };
  const costEligibleLines = completedItems.filter((item) => {
    const quantity = Number(item.quantity) || 0;
    return Math.max(0, quantity - Math.min(quantity, returnedByItem.get(item.id) ?? 0)) > 0;
  }).length;
  const costCoveragePercent = costEligibleLines > 0
    ? Math.round(((costEligibleLines - missingCostItems) / costEligibleLines) * 100)
    : null;
  const grossMarginPercent = missingCostItems === 0 ? {
    IQD: netItemSales.IQD > 0 ? (grossProfit.IQD / netItemSales.IQD) * 100 : null,
    USD: netItemSales.USD > 0 ? (grossProfit.USD / netItemSales.USD) * 100 : null,
  } : { IQD: null, USD: null };
  // Scenario only: assumes unchanged sales volume and unit costs; no live prices or stock are modified.
  const simulatedSales = {
    IQD: netItemSales.IQD * (1 - priceReductionPercent / 100),
    USD: netItemSales.USD * (1 - priceReductionPercent / 100),
  };
  const simulatedGrossProfit = {
    IQD: simulatedSales.IQD - costOfGoodsSold.IQD,
    USD: simulatedSales.USD - costOfGoodsSold.USD,
  };
  const requiredVolumeGrowth = (sales: number, costs: number) => {
    const currentProfit = sales - costs;
    const reducedContribution = sales * (1 - priceReductionPercent / 100) - costs;
    if (sales <= 0 || currentProfit <= 0 || reducedContribution <= 0) return null;
    return ((currentProfit / reducedContribution) - 1) * 100;
  };
  const requiredGrowth = {
    IQD: requiredVolumeGrowth(netItemSales.IQD, costOfGoodsSold.IQD),
    USD: requiredVolumeGrowth(netItemSales.USD, costOfGoodsSold.USD),
  };
  const lowStock = (business?.products ?? []).filter((product) =>
    product.stock_quantity !== null && product.low_stock_threshold !== null &&
    Number(product.stock_quantity) <= Number(product.low_stock_threshold)
  );
  const topProducts = useMemo(() => {
    const totals = new Map<string, number>();
    for (const item of completedItems) totals.set(item.product_name, (totals.get(item.product_name) ?? 0) + Number(item.quantity || 0));
    return [...totals.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5);
  }, [business]);

  const periodLabel = period === "day" ? "اليوم" : "هذا الشهر";
  const cancelledOrdersCount = orders.filter((order) => order.status === "cancelled").length;
  const pendingOrdersCount = orders.filter((order) => !["cancelled", "completed"].includes(order.status)).length;
  const radarSignals = [
    {
      title: "طلبات ملغاة تحتاج مراجعة",
      count: cancelledOrdersCount,
      detail: "راجع أسباب الإلغاء وتكرارها قبل خسارة مبيعات مشابهة",
      tone: "warning" as const,
    },
    {
      title: "منتجات وصلت حد التنبيه",
      count: lowStock.length,
      detail: "احتمال ضياع مبيعات إذا نفد المخزون",
      tone: "warning" as const,
    },
    {
      title: "طلبات ما زالت قيد المتابعة",
      count: pendingOrdersCount,
      detail: "تابع الطلبات المفتوحة حتى لا تتعطل عملية البيع أو التسليم",
      tone: "info" as const,
    },
    {
      title: "أصناف بلا تكلفة شراء محفوظة",
      count: missingCostItems,
      detail: "لا يمكن اعتماد ربح دقيق قبل استكمال تكلفة هذه الأصناف",
      tone: "danger" as const,
    },
  ];
  const selectedBranch = branches.find((branch) => branch.id === selectedBranchId) ?? null;
  const auditLogs = business?.auditLogs ?? [];
  const auditEntityCounts = new Map<string, number>();
  for (const entry of auditLogs) {
    if (!entry.entity_id) continue;
    const key = `${entry.entity_type}:${entry.entity_id}`;
    auditEntityCounts.set(key, (auditEntityCounts.get(key) ?? 0) + 1);
  }
  const repeatedEntityChanges = [...auditEntityCounts.values()].filter((count) => count >= 3).length;
  const auditReviewItems = auditLogs.slice(0, 6);

  function exportSelectedBranchReport() {
    if (!business || !selectedBranch) return;
    const exportRows: unknown[][] = [
      ["قسم", "رقم/اسم", "الحالة/التفاصيل", "التاريخ", "المبلغ", "العملة"],
      ...business.orders.map((order) => ["الطلبات", order.order_number, order.status, order.created_at, order.total_amount, order.currency_code]),
      ...business.payments.map((payment) => ["التحصيل", "دفعة", "مستلم", payment.created_at, payment.amount, payment.currency_code]),
      ...business.refunds.map((refund) => ["الاسترجاعات", "استرجاع", "مسترجع", refund.created_at, refund.amount, refund.currency_code]),
      ...business.finance.map((item) => ["الحركة المالية", item.category || item.kind, item.kind, item.transaction_date, item.amount, item.currency_code]),
      ["", "", "", "", "", ""],
      ["المخزون", "المنتج", "الكمية المتوفرة", "حد التنبيه", "", ""],
      ...business.products.map((product) => ["المخزون", product.name, product.stock_quantity ?? "", product.low_stock_threshold ?? "", "", ""]),
    ];
    const safeName = selectedBranch.name.replace(/[\\/:*?"<>|]/g, "-");
    downloadCsv(`مدارك-تقرير-${safeName}-${range.startDate}.csv`, exportRows);
  }

  return (
    <Page>
      <PageHeader title="التقارير" subtitle="ملخص المحادثات والعمليات التجارية المحفوظة في قاعدة بيانات الشركة." />
      {error && <p role="alert" className="rounded-xl bg-destructive/10 p-3 text-xs text-destructive">{error}</p>}

      <section>
        <SectionTitle title="تقارير خدمة العملاء" hint="بيانات المحادثات المحفوظة داخل مدارك" />
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <Stat label="إجمالي المحادثات" value={loading ? "—" : rows.length} note="كل الحالات" />
          <Stat label="محادثات مفتوحة" value={loading ? "—" : open} note="غير مغلقة" />
          <Stat label="بانتظار موظف" value={loading ? "—" : waiting} note="تحتاج متابعة" />
          <Stat label="تحت المساعد" value={loading ? "—" : ai} note="حالة مساعدة آلية" />
        </div>
        <Card className="space-y-4">
          <p className="text-sm font-semibold">المحادثات حسب المنصة</p>
          {platforms.map((item) => (
            <div key={item.platform}>
              <div className="flex justify-between text-xs">
                <span dir="ltr">{platformLabels[item.platform]}</span>
                <strong>{loading ? "—" : item.count}</strong>
              </div>
              <div className="mt-2 h-2.5 rounded-full bg-muted">
                <div className="h-2.5 rounded-full bg-primary" style={{ width: `${item.count / max * 100}%` }} />
              </div>
            </div>
          ))}
        </Card>
      </section>

      {isManager ? (
        <section className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <SectionTitle title="التقرير التجاري" hint="الطلبات والتحصيل والمصروفات والمخزون" />
            <div className="flex flex-wrap items-center gap-2">
              <select aria-label="تقرير حسب الفرع" value={selectedBranchId} onChange={(event) => setSelectedBranchId(event.target.value)} className="rounded-xl border bg-card px-3 py-2 text-xs">
                <option value="all">كل الفروع</option>
                {branches.map((branch) => <option key={branch.id} value={branch.id}>{branch.name}</option>)}
              </select>
              <div className="flex rounded-xl border bg-card p-1" role="group" aria-label="فترة التقرير">
                <button type="button" onClick={() => setPeriod("day")} aria-pressed={period === "day"}
                  className={`rounded-lg px-4 py-2 text-xs font-semibold transition-colors ${period === "day" ? "bg-primary text-primary-foreground" : "text-muted-foreground"}`}>
                  اليوم
                </button>
                <button type="button" onClick={() => setPeriod("month")} aria-pressed={period === "month"}
                  className={`rounded-lg px-4 py-2 text-xs font-semibold transition-colors ${period === "month" ? "bg-primary text-primary-foreground" : "text-muted-foreground"}`}>
                  هذا الشهر
                </button>
              </div>
            </div>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs text-muted-foreground">الفترة: {range.startDate} إلى {new Date(new Date(range.endAt).getTime() - 1).toLocaleDateString("en-CA", { timeZone: "Asia/Baghdad" })} · توقيت بغداد</p>
            <button type="button" onClick={exportSelectedBranchReport} disabled={loading || !business || !selectedBranch} className="rounded-xl bg-primary px-3 py-2 text-xs font-bold text-primary-foreground disabled:opacity-40">تنزيل ملف الفرع لـ Excel</button>
          </div>
          {selectedBranchId === "all" && <p className="text-[11px] text-muted-foreground">اختَر فرعاً واحداً حتى تنزّل ملفاً مستقلاً له يفتح ببرنامج Excel.</p>}

          <Card className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="text-sm font-extrabold">محاكي القرارات التجارية</p>
                <p className="mt-1 text-[11px] text-muted-foreground">جرّب أثر تخفيض السعر على الربح الإجمالي للفترة المحددة.</p>
              </div>
              <Pill tone="info">محاكاة فقط</Pill>
            </div>
            <div className="rounded-xl border border-border p-3">
              <div className="flex items-center justify-between gap-3">
                <label htmlFor="madarik-price-simulation" className="text-xs font-semibold">نسبة تخفيض السعر المفترضة</label>
                <strong className="text-lg tabular-nums text-primary">{priceReductionPercent}%</strong>
              </div>
              <input id="madarik-price-simulation" type="range" min="0" max="30" step="1" value={priceReductionPercent}
                onChange={(event) => setPriceReductionPercent(Number(event.target.value))}
                className="mt-3 w-full accent-primary" />
              <div className="mt-1 flex justify-between text-[10px] text-muted-foreground"><span>0%</span><span>15%</span><span>30%</span></div>
            </div>
            {missingCostItems > 0 ? (
              <p className="text-xs leading-5 text-warning">المحاكاة غير مكتملة: توجد أصناف مباعة بلا تكلفة شراء محفوظة، لذلك لا يمكن عرض ربح تقديري موثوق.</p>
            ) : (
              <>
                <div className="grid gap-2 sm:grid-cols-2">
                  <div className="rounded-xl bg-muted/50 p-3">
                    <p className="text-[11px] text-muted-foreground">الربح الإجمالي الحالي</p>
                    <MoneyLines values={grossProfit} />
                  </div>
                  <div className="rounded-xl bg-muted/50 p-3">
                    <p className="text-[11px] text-muted-foreground">الربح بعد التخفيض المفترض</p>
                    <MoneyLines values={simulatedGrossProfit} />
                  </div>
                </div>
                <div className="rounded-xl border border-border p-3">
                  <p className="text-xs font-semibold">زيادة المبيعات المطلوبة للحفاظ على الربح الحالي</p>
                  <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-sm font-bold tabular-nums">
                    <span>IQD: {requiredGrowth.IQD === null ? "غير متاح" : `${requiredGrowth.IQD.toFixed(1)}%`}</span>
                    <span>USD: {requiredGrowth.USD === null ? "غير متاح" : `${requiredGrowth.USD.toFixed(1)}%`}</span>
                  </div>
                </div>
              </>
            )}
            <p className="text-[10px] leading-5 text-muted-foreground">تقدير مبسط يفترض ثبات عدد الوحدات المباعة والتكاليف الحالية قبل حساب نمو المبيعات المطلوب. لا يغيّر أسعار المنتجات أو المخزون أو الطلبات، ولا يُعد توقعاً مضموناً.</p>
          </Card>

          <Card className="space-y-3 border-primary/20">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="text-sm font-extrabold">رادار الأموال والفرص الضائعة</p>
                <p className="mt-1 text-[11px] text-muted-foreground">مؤشرات أولية من سجلات الشركة للفترة المختارة، وليست اتهامات أو خسائر محاسبية مؤكدة.</p>
              </div>
              <Pill tone="info">MADARIK INTELLIGENCE</Pill>
            </div>
            {loading ? <p className="text-xs text-muted-foreground">جارٍ تحليل السجلات...</p> : (
              <div className="grid gap-2 sm:grid-cols-2">
                {radarSignals.map((signal) => (
                  <div key={signal.title} className="flex items-start gap-3 rounded-xl border border-border p-3">
                    <span className={`mt-0.5 grid size-9 shrink-0 place-items-center rounded-xl text-sm font-black tabular-nums ${signal.tone === "danger" ? "bg-destructive/10 text-destructive" : signal.tone === "warning" ? "bg-warning/10 text-warning" : "bg-primary/10 text-primary"}`}>
                      {signal.count.toLocaleString("en-US")}
                    </span>
                    <div className="min-w-0">
                      <p className="text-xs font-bold">{signal.title}</p>
                      <p className="mt-1 text-[11px] leading-5 text-muted-foreground">{signal.detail}</p>
                    </div>
                  </div>
                ))}
              </div>
            )}
            <p className="text-[10px] leading-5 text-muted-foreground">التنبيهات لا تنفذ أي تعديل على الطلبات أو المخزون. كل إجراء يبقى بيد المدير.</p>
          </Card>

          <Card className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="text-sm font-extrabold">مراقبة الأخطاء والتغييرات</p>
                <p className="mt-1 text-[11px] text-muted-foreground">مراجعة سجل التدقيق للشركة ضمن الفترة المحددة.</p>
              </div>
              <Pill tone={repeatedEntityChanges ? "warning" : "success"}>{loading ? "—" : repeatedEntityChanges + " يحتاج مراجعة"}</Pill>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div className="rounded-xl bg-muted/50 p-3"><p className="text-[11px] text-muted-foreground">إجمالي أحداث التدقيق</p><p className="mt-1 text-xl font-extrabold tabular-nums">{loading ? "—" : auditLogs.length}</p></div>
              <div className="rounded-xl bg-muted/50 p-3"><p className="text-[11px] text-muted-foreground">سجلات متكررة على نفس السجل</p><p className="mt-1 text-xl font-extrabold tabular-nums">{loading ? "—" : repeatedEntityChanges}</p></div>
            </div>
            {loading ? <p className="text-xs text-muted-foreground">جارٍ فحص سجل التدقيق...</p> : auditReviewItems.length ? (
              <div className="space-y-2">
                {auditReviewItems.map((entry, index) => (
                  <div key={entry.entity_id ? `${entry.entity_type}-${entry.entity_id}-${entry.created_at}` : `${entry.action}-${entry.created_at}-${index}`} className="flex items-start justify-between gap-3 border-t border-border pt-2">
                    <div className="min-w-0"><p className="text-xs font-semibold">{entry.action}</p><p className="mt-1 text-[10px] text-muted-foreground">{entry.entity_type}{entry.entity_id && auditEntityCounts.get(`${entry.entity_type}:${entry.entity_id}`) && auditEntityCounts.get(`${entry.entity_type}:${entry.entity_id}`)! >= 3 ? " · تغييرات متكررة على نفس السجل" : ""}</p></div>
                    <time className="shrink-0 text-[10px] text-muted-foreground">{new Date(entry.created_at).toLocaleString("ar-IQ")}</time>
                  </div>
                ))}
              </div>
            ) : <p className="text-xs text-muted-foreground">لا توجد أحداث تدقيق مسجلة ضمن هذه الفترة.</p>}
            <p className="text-[10px] leading-5 text-muted-foreground">التكرار إشارة للمراجعة فقط، وقد يكون عملاً طبيعياً. لا يصدر هذا القسم اتهامات ولا يحدد وجود احتيال دون تحقق بشري.</p>
          </Card>

          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <Stat label="الطلبات المسجلة" value={loading ? "—" : orders.length} note={periodLabel} />
            <Stat label="الطلبات المكتملة" value={loading ? "—" : completedOrders.length} note="تم إكمالها" />
            <Stat label="الطلبات الملغاة" value={loading ? "—" : orders.filter((order) => order.status === "cancelled").length} note="ضمن الفترة" />
            <Stat label="الكميات المنفذة" value={loading ? "—" : quantityCompleted.toLocaleString("en-US")} note="من الطلبات المكتملة والمخصوم مخزونها" />
          </div>

          <Card className="space-y-3">
            <div>
              <p className="text-sm font-semibold">قيمة الطلبات غير الملغاة</p>
              <MoneyLines values={orderedValue} loading={loading} />
              <p className="mt-1 text-[11px] text-muted-foreground">قيمة الطلبات المسجلة، وليست بالضرورة مبالغ مستلمة.</p>
            </div>
            <div className="border-t border-border pt-3">
              <p className="text-sm font-semibold">المبالغ المحصّلة فعلياً</p>
              <MoneyLines values={collected} loading={loading} />
            </div>
            <div className="border-t border-border pt-3">
              <p className="text-sm font-semibold">المبالغ المسترجعة</p>
              <MoneyLines values={refunded} loading={loading} />
            </div>
            <div className="border-t border-border pt-3">
              <p className="text-sm font-semibold">المصروفات المسجلة</p>
              <MoneyLines values={expenses} loading={loading} />
              <p className="mt-1 text-[11px] text-muted-foreground">لا تشمل استرجاعات الطلبات حتى لا تُحسب مرتين.</p>
            </div>
            <div className="border-t border-border pt-3">
              <p className="text-sm font-semibold">صافي التحصيل بعد الاسترجاعات والمصروفات</p>
              <MoneyLines values={netCash} loading={loading} />
              <p className="mt-1 text-[11px] text-muted-foreground">مؤشر تدفق نقدي، وليس صافي ربح محاسبي.</p>
            </div>
            {(otherIncome.IQD > 0 || otherIncome.USD > 0) && (
              <div className="border-t border-border pt-3">
                <p className="text-sm font-semibold">إيرادات أخرى مسجلة</p>
                <MoneyLines values={otherIncome} loading={loading} />
              </div>
            )}
          </Card>

          <div className="grid gap-3 sm:grid-cols-2">
            <Card className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <p className="text-sm font-semibold">تنبيهات المخزون</p>
                <Pill tone={lowStock.length ? "warning" : "success"}>{loading ? "—" : lowStock.length}</Pill>
              </div>
              {lowStock.length ? lowStock.slice(0, 6).map((product) => (
                <div key={product.id} className="flex items-center justify-between gap-2 border-t border-border pt-2 text-xs">
                  <span className="truncate">{product.name}</span>
                  <strong className="shrink-0 tabular-nums">{product.stock_quantity} متبقي</strong>
                </div>
              )) : <p className="text-xs text-muted-foreground">{loading ? "جارٍ الفحص..." : "لا توجد منتجات مسجلة تحت حد التنبيه."}</p>}
            </Card>
            <Card className="space-y-2">
              <p className="text-sm font-semibold">أكثر المنتجات تنفيذاً</p>
              {topProducts.length ? topProducts.map(([name, quantity]) => (
                <div key={name} className="flex items-center justify-between gap-2 border-t border-border pt-2 text-xs">
                  <span className="truncate">{name}</span>
                  <strong className="shrink-0 tabular-nums">{quantity.toLocaleString("en-US")} قطعة</strong>
                </div>
              )) : <p className="text-xs text-muted-foreground">{loading ? "جارٍ التحميل..." : "لا توجد كميات منفذة ضمن هذه الفترة."}</p>}
            </Card>
          </div>

          <Card className="space-y-3 border-primary/20">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <p dir="ltr" className="text-xs font-extrabold tracking-[0.18em] text-primary">PROFIT INTELLIGENCE</p>
                <p className="mt-1 text-sm font-extrabold">تحليل الربح الإجمالي</p>
                <p className="mt-1 text-[11px] text-muted-foreground">مبيعات الأصناف بعد المرتجعات مقابل تكلفة البضاعة المسجلة</p>
              </div>
              <Pill tone={loading ? "info" : costEligibleLines === 0 ? "warning" : missingCostItems > 0 ? "warning" : "success"}>
                {loading ? "جارٍ التحليل" : costEligibleLines === 0 ? "لا توجد بيانات كافية" : missingCostItems > 0 ? "تكاليف غير مكتملة" : "التكلفة مكتملة"}
              </Pill>
            </div>
            {loading ? <p className="text-sm text-muted-foreground">جارٍ حساب مؤشرات الربحية...</p> : costEligibleLines === 0 ? (
              <div className="rounded-xl border border-dashed p-3">
                <p className="text-sm font-semibold">لا توجد أصناف مباعة ومخصوم مخزونها ضمن الفترة.</p>
                <p className="mt-1 text-xs leading-5 text-muted-foreground">أكمل تسجيل الطلبات وتكاليف الأصناف حتى تظهر مؤشرات الربحية. لا يعرض مدارك ربحاً افتراضياً.</p>
              </div>
            ) : (
              <>
                <div className="grid gap-2 sm:grid-cols-2">
                  <div className="rounded-xl bg-muted/50 p-3">
                    <p className="text-[11px] text-muted-foreground">صافي مبيعات الأصناف</p>
                    <MoneyLines values={netItemSales} />
                  </div>
                  <div className="rounded-xl bg-muted/50 p-3">
                    <p className="text-[11px] text-muted-foreground">تكلفة البضاعة المباعة</p>
                    <MoneyLines values={costOfGoodsSold} />
                  </div>
                </div>
                <div className="rounded-xl border p-3">
                  <p className="text-xs font-semibold">الربح الإجمالي</p>
                  {missingCostItems > 0
                    ? <p className="mt-2 text-sm font-semibold text-warning">غير متاح بدقة: {missingCostItems} بند مبيعات بلا تكلفة شراء محفوظة.</p>
                    : <MoneyLines values={grossProfit} />}
                </div>
                <div className="grid gap-2 sm:grid-cols-2">
                  <div className="rounded-xl bg-muted/50 p-3">
                    <p className="text-[11px] text-muted-foreground">تغطية تكلفة الشراء</p>
                    <p className="mt-1 text-xl font-extrabold tabular-nums">{costCoveragePercent}%</p>
                    <p className="mt-1 text-[10px] text-muted-foreground">{costEligibleLines - missingCostItems} من {costEligibleLines} بنداً بتكلفة محفوظة</p>
                  </div>
                  <div className="rounded-xl bg-muted/50 p-3">
                    <p className="text-[11px] text-muted-foreground">هامش الربح الإجمالي</p>
                    {missingCostItems > 0 ? <p className="mt-1 text-sm font-semibold text-warning">غير متاح حتى تكتمل التكاليف</p> : (
                      <div className="mt-1 space-y-1 text-sm font-bold tabular-nums">
                        <p>IQD: {grossMarginPercent.IQD === null ? "—" : grossMarginPercent.IQD.toFixed(1) + "%"}</p>
                        <p>USD: {grossMarginPercent.USD === null ? "—" : grossMarginPercent.USD.toFixed(1) + "%"}</p>
                      </div>
                    )}
                  </div>
                </div>
              </>
            )}
            <p className="border-t border-border pt-3 text-[10px] leading-5 text-muted-foreground">
              يعتمد الحساب على الطلبات المكتملة التي طُبّق عليها خصم المخزون، ويطرح كميات الأصناف المرتجعة. التغطية محسوبة على بنود البيع لا عدد القطع. هذا ربح إجمالي قبل المصروفات التشغيلية والضرائب، وليس صافي ربح. الاسترجاعات النقدية والمصروفات معروضة بشكل منفصل. الكميات المرتجعة المسجلة: {returnedQuantity.toLocaleString("en-US")}.
            </p>
          </Card>
        </section>
      ) : (
        <Card>
          <p className="text-sm font-semibold">التقارير التجارية والمالية</p>
          <p className="mt-2 text-xs leading-6 text-muted-foreground">تفاصيل الطلبات والتحصيل والمصروفات متاحة لمدير الشركة فقط حسب صلاحيات قاعدة البيانات.</p>
        </Card>
      )}
      <Card>
        <p className="text-sm font-semibold">حدود تقارير التواصل</p>
        <p className="mt-2 text-xs leading-6 text-muted-foreground">
          أرقام التواصل تعرض ما هو محفوظ داخل مدارك فقط. لا تعرض أرقام المنصات الخارجية أو الرسائل الواردة مباشرة قبل إكمال ربط OAuth وWebhooks الرسمية واختبارها.
        </p>
      </Card>
    </Page>
  );
}

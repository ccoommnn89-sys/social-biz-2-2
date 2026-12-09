import { createFileRoute } from "@tanstack/react-router";
import { getArabicErrorMessage } from "@/lib/error-messages";
import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import { ArrowDownLeft, ArrowUpRight, CheckCircle2, Package, Plus, Wallet } from "lucide-react";
import { Card, Page, PageHeader, Pill, SectionTitle } from "@/components/app/ui";
import { useAuth } from "@/lib/auth";
import { useRole } from "@/lib/role";
import { supabase } from "@/lib/supabase";
import { recordAudit } from "@/lib/audit";

export const Route = createFileRoute("/debts")({
  head: () => ({ meta: [{ title: "الذمم | BIZORA" }] }),
  component: DebtsPage,
});

type Debt = {
  id: string;
  company_id: string;
  party_name: string;
  party_phone: string | null;
  direction: "receivable" | "payable";
  total_amount: number;
  paid_amount: number;
  currency_code: "IQD" | "USD";
  due_date: string | null;
  notes: string | null;
  created_at: string;
};
type DebtPayment = {
  id: string;
  debt_id: string;
  amount: number;
  payment_date: string;
  note: string | null;
  created_at: string;
};
type PaymentDraft = { amount: string; note: string };

const money = (value: number, currency: string) =>
  `${Number(value).toLocaleString("en-US", { maximumFractionDigits: 2 })} ${currency}`;
const remaining = (debt: Debt) => Math.max(0, Number(debt.total_amount) - Number(debt.paid_amount));

function DebtsPage() {
  const { membership, user } = useAuth();
  const { role } = useRole();
  const canManage = role === "manager" || role === "supervisor";
  const [debts, setDebts] = useState<Debt[]>([]);
  const [payments, setPayments] = useState<DebtPayment[]>([]);
  const [search, setSearch] = useState("");
  const [partyName, setPartyName] = useState("");
  const [partyPhone, setPartyPhone] = useState("");
  const [direction, setDirection] = useState<"receivable" | "payable">("receivable");
  const [totalAmount, setTotalAmount] = useState("");
  const [currency, setCurrency] = useState<"IQD" | "USD">("IQD");
  const [dueDate, setDueDate] = useState("");
  const [notes, setNotes] = useState("");
  const [paymentDrafts, setPaymentDrafts] = useState<Record<string, PaymentDraft>>({});
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [busyPayment, setBusyPayment] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const load = useCallback(async () => {
    if (!membership || !canManage) { setLoading(false); return; }
    setLoading(true);
    setError("");
    const { data, error: debtError } = await supabase
      .from("company_debts")
      .select("id,company_id,party_name,party_phone,direction,total_amount,paid_amount,currency_code,due_date,notes,created_at")
      .eq("company_id", membership.companyId)
      .order("created_at", { ascending: false })
      .limit(500);
    if (debtError) {
      setError(getArabicErrorMessage(debtError));
      setDebts([]);
      setPayments([]);
      setLoading(false);
      return;
    }
    const rows = (data ?? []) as Debt[];
    setDebts(rows);
    if (rows.length) {
      const { data: paymentRows, error: paymentError } = await supabase
        .from("company_debt_payments")
        .select("id,debt_id,amount,payment_date,note,created_at")
        .eq("company_id", membership.companyId)
        .order("payment_date", { ascending: false })
        .limit(500);
      if (paymentError) setError(getArabicErrorMessage(paymentError));
      else setPayments((paymentRows ?? []) as DebtPayment[]);
    } else {
      setPayments([]);
    }
    setLoading(false);
  }, [membership, canManage]);

  useEffect(() => { void load(); }, [load]);

  const visibleDebts = useMemo(() => {
    const term = search.trim().toLocaleLowerCase();
    if (!term) return debts;
    return debts.filter((debt) =>
      debt.party_name.toLocaleLowerCase().includes(term) ||
      (debt.party_phone ?? "").toLowerCase().includes(term) ||
      (debt.notes ?? "").toLocaleLowerCase().includes(term)
    );
  }, [debts, search]);

  const receivable = (code: "IQD" | "USD") => debts
    .filter((debt) => debt.direction === "receivable" && debt.currency_code === code)
    .reduce((sum, debt) => sum + remaining(debt), 0);
  const payable = (code: "IQD" | "USD") => debts
    .filter((debt) => debt.direction === "payable" && debt.currency_code === code)
    .reduce((sum, debt) => sum + remaining(debt), 0);

  async function createDebt(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!membership || !user || !canManage) return;
    const amount = Number(totalAmount);
    if (partyName.trim().length < 2 || !Number.isFinite(amount) || amount <= 0) {
      setError("تأكد من اسم الطرف والمبلغ.");
      return;
    }
    setBusy(true); setError(""); setNotice("");
    const { data, error: createError } = await supabase.rpc("create_company_debt", {
      p_company_id: membership.companyId,
      p_party_name: partyName.trim(),
      p_party_phone: partyPhone.trim() || null,
      p_direction: direction,
      p_total_amount: amount,
      p_currency_code: currency,
      p_due_date: dueDate || null,
      p_notes: notes.trim() || null,
    });
    if (createError) {
      setError(getArabicErrorMessage(createError));
    } else {
      await recordAudit(membership.companyId, "إضافة ذمة مالية", "company_debt", String(data), {
        direction, currency_code: currency, total_amount: amount,
      });
      setPartyName(""); setPartyPhone(""); setTotalAmount(""); setDueDate(""); setNotes("");
      setNotice("تم حفظ الذمة بنجاح.");
      await load();
    }
    setBusy(false);
  }

  async function recordPayment(debt: Debt) {
    if (!membership || !canManage) return;
    const draft = paymentDrafts[debt.id] ?? { amount: "", note: "" };
    const amount = Number(draft.amount);
    if (!Number.isFinite(amount) || amount <= 0) {
      setError("اكتب مبلغ تسديد صحيح.");
      return;
    }
    if (amount > remaining(debt)) {
      setError("مبلغ التسديد أكبر من المتبقي على هذه الذمة.");
      return;
    }
    setBusyPayment(debt.id); setError(""); setNotice("");
    const { error: paymentError } = await supabase.rpc("record_company_debt_payment", {
      p_company_id: membership.companyId,
      p_debt_id: debt.id,
      p_amount: amount,
      p_payment_date: null,
      p_note: draft.note.trim() || null,
    });
    if (paymentError) {
      setError(getArabicErrorMessage(paymentError));
    } else {
      await recordAudit(membership.companyId, "تسجيل تسديد ذمة", "company_debt", debt.id, {
        amount, currency_code: debt.currency_code,
      });
      setPaymentDrafts((current) => ({ ...current, [debt.id]: { amount: "", note: "" } }));
      setNotice("تم تسجيل التسديد وتحديث الرصيد المتبقي.");
      await load();
    }
    setBusyPayment("");
  }

  if (!canManage) {
    return <Page><PageHeader title="الذمم" subtitle="هذا القسم متاح للمدير والمشرف فقط." /><Card><p className="py-5 text-center text-sm text-muted-foreground">ما عندك صلاحية عرض الذمم المالية.</p></Card></Page>;
  }

  return (
    <Page>
      <PageHeader title="الذمم" subtitle="سجل المبالغ المستحقة للشركة والمبالغ التي عليها، مع متابعة التسديدات." />
      {error && <p role="alert" className="rounded-xl bg-destructive/10 px-3 py-2 text-xs text-destructive">{error}</p>}
      {notice && <p role="status" className="rounded-xl bg-success-soft px-3 py-2 text-xs text-success">{notice}</p>}

      <div className="grid grid-cols-2 gap-3">
        <Card>
          <div className="flex items-center gap-2 text-sm font-semibold"><ArrowDownLeft className="size-4 text-success" /> مستحق لنا</div>
          <p className="mt-2 text-lg font-extrabold">{money(receivable("IQD"), "IQD")}</p>
          <p className="mt-1 text-xs text-muted-foreground">{money(receivable("USD"), "USD")}</p>
        </Card>
        <Card>
          <div className="flex items-center gap-2 text-sm font-semibold"><ArrowUpRight className="size-4 text-warning" /> مستحق علينا</div>
          <p className="mt-2 text-lg font-extrabold">{money(payable("IQD"), "IQD")}</p>
          <p className="mt-1 text-xs text-muted-foreground">{money(payable("USD"), "USD")}</p>
        </Card>
      </div>

      <Card>
        <SectionTitle title="إضافة ذمة جديدة" hint="تُحفظ ضمن الشركة الحالية وبصلاحيات المدير والمشرف" />
        <form onSubmit={(event) => void createDebt(event)} className="grid gap-2 sm:grid-cols-2">
          <input required minLength={2} maxLength={140} value={partyName} onChange={(event) => setPartyName(event.target.value)} placeholder="اسم الشخص أو الجهة" className="rounded-xl border bg-background px-3 py-3 text-sm" />
          <input value={partyPhone} maxLength={40} onChange={(event) => setPartyPhone(event.target.value)} placeholder="رقم الهاتف (اختياري)" inputMode="tel" className="rounded-xl border bg-background px-3 py-3 text-sm" />
          <select value={direction} onChange={(event) => setDirection(event.target.value as "receivable" | "payable")} className="rounded-xl border bg-background px-3 py-3 text-sm">
            <option value="receivable">مستحق لنا</option>
            <option value="payable">مستحق علينا</option>
          </select>
          <div className="flex gap-2">
            <input required type="number" min="0.01" step="0.01" value={totalAmount} onChange={(event) => setTotalAmount(event.target.value)} placeholder="المبلغ الكلي" className="min-w-0 flex-1 rounded-xl border bg-background px-3 py-3 text-sm" />
            <select value={currency} onChange={(event) => setCurrency(event.target.value as "IQD" | "USD")} className="rounded-xl border bg-background px-3 py-3 text-sm">
              <option value="IQD">IQD</option><option value="USD">USD</option>
            </select>
          </div>
          <label className="grid gap-1 text-xs text-muted-foreground">تاريخ الاستحقاق (اختياري)
            <input type="date" value={dueDate} onChange={(event) => setDueDate(event.target.value)} className="rounded-xl border bg-background px-3 py-3 text-sm text-foreground" />
          </label>
          <textarea value={notes} maxLength={1000} onChange={(event) => setNotes(event.target.value)} rows={2} placeholder="ملاحظات..." className="rounded-xl border bg-background px-3 py-3 text-sm sm:col-span-2" />
          <button disabled={busy} className="inline-flex items-center justify-center gap-2 rounded-xl bg-primary px-5 py-3 text-sm font-bold text-primary-foreground disabled:opacity-50 sm:col-span-2">
            <Plus className="size-4 text-emerald-500" />{busy ? "جارٍ الحفظ..." : "حفظ الذمة"}
          </button>
        </form>
      </Card>

      <section>
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <SectionTitle title="سجل الذمم" hint={loading ? "جارٍ التحميل..." : visibleDebts.length + " سجل"} />
          <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="بحث بالاسم أو الهاتف" className="w-full max-w-xs rounded-xl border bg-background px-3 py-2.5 text-sm" />
        </div>
        <div className="grid gap-3 lg:grid-cols-2">
          {visibleDebts.map((debt) => {
            const balance = remaining(debt);
            const debtPayments = payments.filter((payment) => payment.debt_id === debt.id);
            const draft = paymentDrafts[debt.id] ?? { amount: "", note: "" };
            const isPaid = balance <= 0;
            return (
              <Card key={debt.id} className="min-w-0">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="truncate font-bold">{debt.party_name}</p>
                    {debt.party_phone && <p dir="ltr" className="mt-1 text-start text-xs text-muted-foreground">{debt.party_phone}</p>}
                  </div>
                  <Pill tone={isPaid ? "success" : debt.direction === "receivable" ? "primary" : "warning"}>{isPaid ? "مكتملة" : debt.direction === "receivable" ? "مستحق لنا" : "مستحق علينا"}</Pill>
                </div>
                <div className="mt-4 grid grid-cols-3 gap-2 rounded-xl bg-muted/50 p-3 text-center">
                  <div><p className="text-[10px] text-muted-foreground">الإجمالي</p><p className="mt-1 text-xs font-bold">{money(Number(debt.total_amount), debt.currency_code)}</p></div>
                  <div><p className="text-[10px] text-muted-foreground">المسدّد</p><p className="mt-1 text-xs font-bold text-success">{money(Number(debt.paid_amount), debt.currency_code)}</p></div>
                  <div><p className="text-[10px] text-muted-foreground">المتبقي</p><p className="mt-1 text-xs font-extrabold">{money(balance, debt.currency_code)}</p></div>
                </div>
                {debt.due_date && <p className="mt-3 text-xs text-muted-foreground">الاستحقاق: {new Date(debt.due_date + "T00:00:00").toLocaleDateString("ar-IQ")}</p>}
                {debt.notes && <p className="mt-2 whitespace-pre-wrap text-sm text-muted-foreground">{debt.notes}</p>}
                {!isPaid && <div className="mt-4 grid gap-2 rounded-xl border p-3">
                  <p className="text-xs font-bold">تسجيل تسديد</p>
                  <input type="number" min="0.01" max={balance} step="0.01" value={draft.amount} onChange={(event) => setPaymentDrafts((current) => ({ ...current, [debt.id]: { ...draft, amount: event.target.value } }))} placeholder="مبلغ التسديد" className="rounded-lg border bg-background px-3 py-2.5 text-sm" />
                  <input value={draft.note} maxLength={500} onChange={(event) => setPaymentDrafts((current) => ({ ...current, [debt.id]: { ...draft, note: event.target.value } }))} placeholder="ملاحظة للتسديد (اختياري)" className="rounded-lg border bg-background px-3 py-2.5 text-sm" />
                  <button type="button" disabled={busyPayment === debt.id} onClick={() => void recordPayment(debt)} className="rounded-lg bg-primary px-3 py-2.5 text-xs font-bold text-primary-foreground disabled:opacity-50">
                    {busyPayment === debt.id ? "جارٍ تسجيل التسديد..." : "تأكيد التسديد"}
                  </button>
                </div>}
                <div className="mt-4">
                  <p className="flex items-center gap-2 text-xs font-bold"><Wallet className="size-4 text-violet-500" /> سجل التسديدات ({debtPayments.length})</p>
                  {debtPayments.length ? <div className="mt-2 space-y-2">{debtPayments.slice(0, 4).map((payment) => (
                    <div key={payment.id} className="flex items-center justify-between gap-3 rounded-lg bg-muted/40 px-3 py-2 text-xs">
                      <div><p className="font-semibold">{money(Number(payment.amount), debt.currency_code)}</p><p className="mt-1 text-[10px] text-muted-foreground">{new Date(payment.payment_date + "T00:00:00").toLocaleDateString("ar-IQ")}{payment.note ? " · " + payment.note : ""}</p></div>
                      <CheckCircle2 className="size-4 shrink-0 text-success" />
                    </div>
                  ))}</div> : <p className="mt-2 text-xs text-muted-foreground">لا توجد تسديدات مسجلة.</p>}
                </div>
                <p className="mt-3 text-[10px] text-muted-foreground">تاريخ التسجيل: {new Date(debt.created_at).toLocaleDateString("ar-IQ")}</p>
              </Card>
            );
          })}
        </div>
        {!loading && visibleDebts.length === 0 && <Card><p className="py-5 text-center text-sm text-muted-foreground">{debts.length ? "ماكو نتائج تطابق البحث." : "ماكو ذمم مسجلة بعد. أضف أول ذمة من النموذج أعلاه."}</p></Card>}
      </section>
      <Card><p className="text-xs leading-6 text-muted-foreground">الذمم والتسديدات محفوظة في قاعدة بيانات الشركة. لا يمكن تسجيل تسديد يتجاوز الرصيد المتبقي، وتُسجل كل دفعة في سجل مستقل. المدير والمشرف فقط يملكان صلاحية العرض والإضافة والتسديد.</p></Card>
    </Page>
  );
}

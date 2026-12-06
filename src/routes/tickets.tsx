import { createFileRoute } from "@tanstack/react-router";
import { getArabicErrorMessage } from "@/lib/error-messages";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Card, Page, PageHeader, Pill, SectionTitle } from "@/components/app/ui";
import { useAuth } from "@/lib/auth";
import { useRole } from "@/lib/role";
import { supabase } from "@/lib/supabase";
import { recordAudit } from "@/lib/audit";
import { pageHead } from "@/lib/seo";

export const Route = createFileRoute("/tickets")({
  head: () => pageHead("الشكاوى وتذاكر الدعم", "تسجيل شكاوى الزبائن ومتابعة حلها."),
  component: TicketsPage,
});

type TicketRow = {
  id: string; ticket_number: number; customer_id: string | null; subject: string;
  description: string | null; category: string; status: string; priority: string;
  source: string; assigned_to: string | null; created_at: string; resolved_at: string | null;
};
type Customer = { id: string; full_name: string; phone: string | null };
type Member = { user_id: string; role: string; display_name: string | null };
const statuses = [["open","مفتوحة"],["in_progress","قيد المعالجة"],["waiting_customer","بانتظار الزبون"],["resolved","تم الحل"],["closed","مغلقة"]] as const;
const categories = [["complaint","شكوى"],["inquiry","استفسار"],["technical","مشكلة فنية"],["return","استرجاع"],["other","أخرى"]] as const;
const priorities = [["low","منخفضة"],["normal","عادية"],["high","عالية"],["urgent","عاجلة"]] as const;
const sources = [["manual","يدوي"],["instagram","Instagram"],["facebook","Facebook"],["whatsapp","WhatsApp"],["tiktok","TikTok"],["website","الموقع"],["phone","اتصال"]] as const;
const label = (items: readonly (readonly [string,string])[], key: string) => items.find((x) => x[0] === key)?.[1] ?? key;
const tone = (status: string): "primary" | "warning" | "success" | "danger" | "muted" =>
  status === "resolved" ? "success" : status === "closed" ? "muted" : status === "waiting_customer" ? "warning" : status === "in_progress" ? "primary" : "danger";

function TicketsPage() {
  const { membership, user } = useAuth();
  const { role } = useRole();
  const canManage = role === "manager" || role === "supervisor";
  const [tickets, setTickets] = useState<TicketRow[]>([]);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [members, setMembers] = useState<Member[]>([]);
  const [subject, setSubject] = useState("");
  const [description, setDescription] = useState("");
  const [customerId, setCustomerId] = useState("");
  const [assignedTo, setAssignedTo] = useState("");
  const [category, setCategory] = useState("complaint");
  const [priority, setPriority] = useState("normal");
  const [source, setSource] = useState("manual");
  const [statusFilter, setStatusFilter] = useState("all");
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const load = useCallback(async () => {
    if (!membership) return;
    setLoading(true); setError("");
    let query = supabase.from("support_tickets")
      .select("id,ticket_number,customer_id,subject,description,category,status,priority,source,assigned_to,created_at,resolved_at")
      .eq("company_id", membership.companyId).order("created_at", { ascending: false }).limit(300);
    if (role === "agent" && user) query = query.eq("assigned_to", user.id);
    const { data, error: fetchError } = await query;
    if (fetchError) setError(getArabicErrorMessage(fetchError));
    else setTickets((data ?? []) as TicketRow[]);
    setLoading(false);
  }, [membership, role, user]);
  useEffect(() => { void load(); }, [load]);
  useEffect(() => {
    if (!membership || !canManage) return;
    Promise.all([
      supabase.from("customers").select("id,full_name,phone").eq("company_id", membership.companyId).order("full_name").limit(500),
      supabase.from("company_members").select("user_id,role").eq("company_id", membership.companyId),
    ]).then(async ([c,m]) => {
      if (c.error || m.error) { setError(c.error?.message ?? m.error?.message ?? "تعذر تحميل البيانات"); return; }
      setCustomers((c.data ?? []) as Customer[]);
      const ids = (m.data ?? []).map((row) => row.user_id);
      const { data: profiles } = ids.length ? await supabase.from("profiles").select("id,display_name").in("id", ids) : { data: [] as {id:string;display_name:string|null}[] };
      setMembers((m.data ?? []).map((row) => ({
        user_id: row.user_id, role: row.role,
        display_name: profiles?.find((profile) => profile.id === row.user_id)?.display_name ?? null,
      })) as Member[]);
    });
  }, [membership, canManage]);

  const visible = useMemo(() => {
    const term = search.trim().toLocaleLowerCase();
    return tickets.filter((ticket) =>
      (statusFilter === "all" || ticket.status === statusFilter) &&
      (!term || ticket.subject.toLocaleLowerCase().includes(term) || String(ticket.ticket_number).includes(term) || (ticket.description ?? "").toLocaleLowerCase().includes(term))
    );
  }, [tickets, search, statusFilter]);

  async function createTicket(event: React.FormEvent) {
    event.preventDefault();
    if (!membership || !canManage) return;
    setBusy(true); setError(""); setNotice("");
    const { data, error: createError } = await supabase.rpc("create_company_ticket", {
      p_company_id: membership.companyId, p_customer_id: customerId || null,
      p_subject: subject.trim(), p_description: description.trim() || null,
      p_category: category, p_priority: priority, p_source: source,
      p_assigned_to: assignedTo || null,
    });
    if (createError) setError(getArabicErrorMessage(createError));
    else {
      await recordAudit(membership.companyId, "إنشاء تذكرة دعم", "support_ticket", data, { category, priority, assigned_to: assignedTo || null });
      setSubject(""); setDescription(""); setCustomerId(""); setAssignedTo("");
      setCategory("complaint"); setPriority("normal"); setSource("manual");
      setNotice("تم تسجيل التذكرة وحفظها.");
      await load();
    }
    setBusy(false);
  }

  async function changeStatus(ticket: TicketRow, nextStatus: string) {
    if (!membership) return;
    setError(""); setNotice("");
    const { data, error: updateError } = await supabase.rpc("update_company_ticket_status", {
      p_ticket_id: ticket.id, p_status: nextStatus,
    });
    if (updateError) setError(getArabicErrorMessage(updateError));
    else if (!data) setError("التذكرة غير موجودة أو لا تملك صلاحية تحديثها.");
    else {
      await recordAudit(membership.companyId, "تحديث حالة تذكرة دعم", "support_ticket", ticket.id, { from: ticket.status, to: nextStatus });
      setNotice("تم تحديث حالة التذكرة.");
      await load();
    }
  }

  return <Page>
    <PageHeader title="الشكاوى وتذاكر الدعم" subtitle="سجل كل شكوى أو استفسار، عيّن المسؤول، وتابع الحل حتى الإغلاق." />
    {error && <p role="alert" className="rounded-xl bg-destructive/10 px-3 py-2 text-xs text-destructive">{error}</p>}
    {notice && <p role="status" className="rounded-xl bg-success-soft px-3 py-2 text-xs text-success">{notice}</p>}
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
      <Card><p className="text-xs text-muted-foreground">كل التذاكر</p><p className="mt-1 text-2xl font-extrabold">{tickets.length}</p></Card>
      <Card><p className="text-xs text-muted-foreground">مفتوحة</p><p className="mt-1 text-2xl font-extrabold">{tickets.filter((x) => x.status === "open").length}</p></Card>
      <Card><p className="text-xs text-muted-foreground">قيد المعالجة</p><p className="mt-1 text-2xl font-extrabold">{tickets.filter((x) => x.status === "in_progress").length}</p></Card>
      <Card><p className="text-xs text-muted-foreground">تم حلها</p><p className="mt-1 text-2xl font-extrabold">{tickets.filter((x) => ["resolved","closed"].includes(x.status)).length}</p></Card>
    </div>
    {canManage && <Card>
      <SectionTitle title="تسجيل تذكرة جديدة" />
      <form onSubmit={(event) => void createTicket(event)} className="grid gap-2 sm:grid-cols-2">
        <input required minLength={2} maxLength={180} value={subject} onChange={(event) => setSubject(event.target.value)} placeholder="عنوان الشكوى أو الاستفسار" className="rounded-xl border bg-background px-3 py-3 text-sm sm:col-span-2" />
        <textarea value={description} onChange={(event) => setDescription(event.target.value)} rows={3} placeholder="تفاصيل المشكلة..." className="rounded-xl border bg-background px-3 py-3 text-sm sm:col-span-2" />
        <select value={customerId} onChange={(event) => setCustomerId(event.target.value)} className="rounded-xl border bg-background px-3 py-3 text-sm"><option value="">بدون ربط زبون</option>{customers.map((c) => <option key={c.id} value={c.id}>{c.full_name}{c.phone ? " — " + c.phone : ""}</option>)}</select>
        <select value={assignedTo} onChange={(event) => setAssignedTo(event.target.value)} className="rounded-xl border bg-background px-3 py-3 text-sm"><option value="">بدون إسناد</option>{members.map((m) => <option key={m.user_id} value={m.user_id}>{m.display_name || m.user_id.slice(0,8)} — {m.role === "manager" ? "مدير" : m.role === "supervisor" ? "مشرف" : "موظف"}</option>)}</select>
        <select value={category} onChange={(event) => setCategory(event.target.value)} className="rounded-xl border bg-background px-3 py-3 text-sm">{categories.map(([v,l]) => <option key={v} value={v}>{l}</option>)}</select>
        <select value={priority} onChange={(event) => setPriority(event.target.value)} className="rounded-xl border bg-background px-3 py-3 text-sm">{priorities.map(([v,l]) => <option key={v} value={v}>الأولوية: {l}</option>)}</select>
        <select value={source} onChange={(event) => setSource(event.target.value)} className="rounded-xl border bg-background px-3 py-3 text-sm sm:col-span-2">{sources.map(([v,l]) => <option key={v} value={v}>المصدر: {l}</option>)}</select>
        <button disabled={busy} className="rounded-xl bg-primary px-5 py-3 text-sm font-bold text-primary-foreground disabled:opacity-50 sm:col-span-2">{busy ? "جارٍ الحفظ..." : "تسجيل التذكرة"}</button>
      </form>
    </Card>}
    <section>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <SectionTitle title="سجل التذاكر" hint={loading ? "جارٍ التحميل..." : visible.length + " تذكرة"} />
        <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row">
          <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="بحث برقم أو عنوان التذكرة" className="min-w-0 rounded-xl border bg-background px-3 py-2.5 text-sm" />
          <select value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)} className="rounded-xl border bg-background px-3 py-2.5 text-sm"><option value="all">كل الحالات</option>{statuses.map(([v,l]) => <option key={v} value={v}>{l}</option>)}</select>
        </div>
      </div>
      <div className="grid gap-3 md:grid-cols-2">
        {visible.map((ticket) => {
          const customer = customers.find((c) => c.id === ticket.customer_id);
          const member = members.find((m) => m.user_id === ticket.assigned_to);
          return <Card key={ticket.id}>
            <div className="flex items-start justify-between gap-2"><div><p className="font-bold">#{ticket.ticket_number} · {ticket.subject}</p><p className="mt-1 text-xs text-muted-foreground">{customer?.full_name ?? (ticket.customer_id ? "زبون مرتبط" : "بدون زبون")} · {label(sources,ticket.source)}</p></div><Pill tone={tone(ticket.status)}>{label(statuses,ticket.status)}</Pill></div>
            {ticket.description && <p className="mt-3 whitespace-pre-wrap text-sm text-muted-foreground">{ticket.description}</p>}
            <div className="mt-3 flex flex-wrap gap-2"><Pill>{label(categories,ticket.category)}</Pill><Pill tone={ticket.priority === "urgent" ? "danger" : ticket.priority === "high" ? "warning" : "muted"}>{label(priorities,ticket.priority)}</Pill></div>
            <p className="mt-2 text-xs text-muted-foreground">المسؤول: {ticket.assigned_to ? (member?.display_name || (canManage ? ticket.assigned_to.slice(0,8) : "أنت")) : "غير مسند"}</p>
            <p className="mt-2 text-[11px] text-muted-foreground">{new Date(ticket.created_at).toLocaleString("ar-IQ")}</p>
            <select aria-label="تغيير حالة التذكرة" value={ticket.status} onChange={(event) => void changeStatus(ticket,event.target.value)} className="mt-3 w-full rounded-lg border bg-background px-2 py-2.5 text-xs">{statuses.map(([v,l]) => <option key={v} value={v}>{l}</option>)}</select>
          </Card>;
        })}
      </div>
      {!loading && !visible.length && <Card><p className="py-5 text-center text-sm text-muted-foreground">لا توجد تذاكر تطابق البحث.</p></Card>}
    </section>
    <Card><p className="text-sm font-semibold">ربط القنوات</p><p className="mt-2 text-xs leading-6 text-muted-foreground">التذاكر تُسجل وتُدار داخل النظام حالياً. تحويل رسائل Instagram وFacebook وWhatsApp تلقائياً إلى تذاكر ينتظر اكتمال الربط الرسمي للمنصات.</p></Card>
  </Page>;
}

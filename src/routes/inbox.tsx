import { createFileRoute } from "@tanstack/react-router";
import { getArabicErrorMessage } from "@/lib/error-messages";
import { useCallback, useEffect, useMemo, useState } from "react";
import { ArrowRight, RefreshCw, Send, UserRound } from "lucide-react";
import { Card, Page, PageHeader, PlatformBadge, Pill } from "@/components/app/ui";
import { platformLabels, type Platform } from "@/lib/demo-data";
import { useAuth } from "@/lib/auth";
import { supabase } from "@/lib/supabase";
import { recordAudit } from "@/lib/audit";
import { useRole } from "@/lib/role";
import { pageHead } from "@/lib/seo";

export const Route = createFileRoute("/inbox")({
  head: () => pageHead("صندوق الرسائل الموحّد", "محادثات مساحة شركتك المحفوظة في قاعدة البيانات."),
  component: InboxPage,
});

type Conversation = {
  id: string; company_id: string; platform: Platform; customer_name: string;
  status: "ai" | "human" | "waiting" | "closed"; assigned_to: string | null;
  last_message_at: string; channel_id: string | null; customer_id: string | null;
};
type CustomerOption = { id: string; full_name: string; phone: string | null };
type Message = { id: string; sender_type: "customer" | "agent" | "ai" | "system"; body: string; created_at: string; };
const filters: ("all" | Platform)[] = ["all", "instagram", "facebook", "whatsapp", "tiktok"];
const statusLabels = { ai: "المساعد الذكي", human: "موظف بشري", waiting: "بانتظار موظف", closed: "مغلقة" };
const statusTone = { ai: "primary", human: "success", waiting: "warning", closed: "muted" } as const;

function InboxPage() {
  const { membership, user } = useAuth();
  const { role } = useRole();
  const [filter, setFilter] = useState<"all" | Platform>("all");
  const [items, setItems] = useState<Conversation[]>([]);
  const [customerOptions, setCustomerOptions] = useState<CustomerOption[]>([]);
  const canManage = role === "manager" || role === "supervisor";
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [draft, setDraft] = useState("");
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const loadConversations = useCallback(async () => {
    if (!membership) return;
    setLoading(true); setError("");
    let query = supabase.from("conversations").select("id,company_id,platform,customer_name,status,assigned_to,last_message_at,channel_id,customer_id").eq("company_id", membership.companyId).order("last_message_at", { ascending: false }).limit(100);
    if (role === "agent" && user) query = query.eq("assigned_to", user.id);
    const { data, error: fetchError } = await query;
    if (fetchError) setError(getArabicErrorMessage(fetchError));
    else {
      setItems((data ?? []) as Conversation[]);
      if (selectedId && !(data ?? []).some((row) => row.id === selectedId)) setSelectedId(null);
    }
    setLoading(false);
  }, [membership, role, user, selectedId]);

  const loadMessages = useCallback(async (conversationId: string) => {
    const { data, error: fetchError } = await supabase.from("messages").select("id,sender_type,body,created_at").eq("conversation_id", conversationId).order("created_at", { ascending: true }).limit(300);
    if (fetchError) setError(getArabicErrorMessage(fetchError));
    else setMessages((data ?? []) as Message[]);
  }, []);

  useEffect(() => { void loadConversations(); }, [loadConversations]);
  useEffect(() => {
    if (!membership || !canManage) { setCustomerOptions([]); return; }
    supabase.from("customers").select("id,full_name,phone").eq("company_id", membership.companyId).order("full_name")
      .then(({ data, error: fetchError }) => {
        if (fetchError) setError(getArabicErrorMessage(fetchError));
        else setCustomerOptions((data ?? []) as CustomerOption[]);
      });
  }, [membership, canManage]);
  useEffect(() => {
    if (!selectedId) { setMessages([]); return; }
    void loadMessages(selectedId);
    const channel = supabase.channel("inbox-" + selectedId)
      .on("postgres_changes", { event: "*", schema: "public", table: "messages", filter: "conversation_id=eq." + selectedId }, () => { void loadMessages(selectedId); })
      .subscribe();
    return () => { void supabase.removeChannel(channel); };
  }, [selectedId, loadMessages]);

  const visible = useMemo(() => items.filter((c) => filter === "all" || c.platform === filter), [items, filter]);
  const selected = items.find((c) => c.id === selectedId);

  async function linkCustomer(customerId: string) {
    if (!selected || !membership || !canManage) return;
    setError(""); setNotice("");
    const { error: updateError } = await supabase.from("conversations")
      .update({ customer_id: customerId || null, updated_at: new Date().toISOString() })
      .eq("id", selected.id).eq("company_id", membership.companyId);
    if (updateError) setError(getArabicErrorMessage(updateError));
    else {
      await recordAudit(membership.companyId, "ربط محادثة بملف زبون", "conversation", selected.id, { customer_id: customerId || null });
      setNotice("تم تحديث ارتباط المحادثة بملف الزبون.");
      await loadConversations();
    }
  }

  async function sendMessage() {
    if (!selected || !user || !membership || !draft.trim()) return;
    setSending(true); setError(""); setNotice("");
    const { error: insertError } = await supabase.from("messages").insert({
      company_id: membership.companyId, conversation_id: selected.id, sender_type: "agent",
      sender_user_id: user.id, body: draft.trim(), delivery_status: "internal",
    });
    if (insertError) setError(getArabicErrorMessage(insertError));
    else {
      setDraft("");
      await recordAudit(membership.companyId,"إضافة رد داخلي","conversation",selected.id);
      setNotice("حُفظ الرد داخل سجل المحادثة. لم يُرسل إلى منصة التواصل لأن الحسابات الخارجية غير مربوطة بعد.");
      await loadMessages(selected.id);
      await supabase.from("conversations").update({ status: "human", last_message_at: new Date().toISOString() }).eq("id", selected.id);
      await loadConversations();
    }
    setSending(false);
  }

  async function takeConversation() {
    if (!selected || !user || !membership) return;
    setError(""); setNotice("");
    if (role === "agent") {
      const { data, error: updateError } = await supabase.rpc("claim_conversation", { target_conversation: selected.id });
      if (updateError) setError(getArabicErrorMessage(updateError));
      else if (!data) setError("المحادثة استلمها موظف آخر أو لم تعد متاحة.");
      else { await recordAudit(membership.companyId,"استلام محادثة","conversation",selected.id); setNotice("تم استلام المحادثة وإسنادها إلى حسابك."); await loadConversations(); }
    } else {
      const { error: updateError } = await supabase.from("conversations").update({ assigned_to: user.id, status: "human" }).eq("id", selected.id);
      if (updateError) setError(getArabicErrorMessage(updateError));
      else { await recordAudit(membership.companyId,"إسناد محادثة إلى المدير","conversation",selected.id); setNotice("تم إسناد المحادثة إلى حسابك."); await loadConversations(); }
    }
  }

  return (
    <Page>
      <div className="flex items-center justify-between gap-3">
        <PageHeader title="صندوق الرسائل الموحّد" subtitle={membership ? "المحادثات المحفوظة لشركة " + membership.companyName : "قاعدة البيانات"} />
        <button onClick={() => void loadConversations()} className="rounded-xl border p-2 hover:bg-muted" aria-label="تحديث"><RefreshCw className="size-4"/></button>
      </div>
      <div className="flex gap-2 overflow-x-auto pb-1">
        {filters.map((f) => <button key={f} onClick={() => setFilter(f)} className={`shrink-0 rounded-full px-3.5 py-1.5 text-xs font-semibold ${filter === f ? "bg-primary text-primary-foreground" : "border bg-card text-muted-foreground"}`}>{f === "all" ? "الكل" : platformLabels[f]}</button>)}
      </div>
      {error && <p role="alert" className="rounded-xl bg-destructive/10 px-3 py-2 text-xs text-destructive">{error}</p>}
      {notice && <p role="status" className="rounded-xl bg-success-soft px-3 py-2 text-xs leading-6 text-success">{notice}</p>}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[340px_minmax(0,1fr)]">
        <Card className={`p-0 sm:p-0 ${selected ? "hidden lg:block" : ""}`}>
          {loading ? <p className="p-6 text-center text-sm text-muted-foreground">جارٍ تحميل المحادثات...</p> : visible.length ? <ul className="divide-y">{visible.map((c) => <li key={c.id}>
            <button onClick={() => setSelectedId(c.id)} className={`w-full px-4 py-3 text-start hover:bg-muted/60 ${c.id === selectedId ? "bg-secondary/70" : ""}`}>
              <div className="flex items-center justify-between gap-2"><p className="truncate text-sm font-semibold">{c.customer_name}</p><PlatformBadge p={c.platform}/></div>
              <div className="mt-2 flex items-center gap-2"><Pill tone={statusTone[c.status]}>{statusLabels[c.status]}</Pill><span className="text-[11px] text-muted-foreground">{new Date(c.last_message_at).toLocaleString("ar-IQ")}</span></div>
            </button>
          </li>)}</ul> : <div className="p-7 text-center"><p className="font-semibold">ماكو محادثات محفوظة بعد</p><p className="mt-2 text-xs leading-6 text-muted-foreground">ستظهر هنا المحادثات بعد ربط قناة رسمية أو إدخالها عبر النظام.</p></div>}
        </Card>
        <Card className={`flex min-h-[460px] flex-col p-0 sm:p-0 ${selected ? "" : "hidden lg:flex"}`}>
          {selected ? <>
            <div className="flex items-center gap-3 border-b px-4 py-3">
              <button aria-label="رجوع" onClick={() => setSelectedId(null)} className="rounded-lg p-1.5 hover:bg-muted lg:hidden"><ArrowRight className="size-4"/></button>
              <div className="min-w-0 flex-1"><div className="flex items-center gap-2"><p className="truncate font-semibold">{selected.customer_name}</p><PlatformBadge p={selected.platform}/></div><p className="text-xs text-muted-foreground">{statusLabels[selected.status]}</p>{canManage && <select aria-label="ربط المحادثة بملف زبون" value={selected.customer_id ?? ""} onChange={(event) => void linkCustomer(event.target.value)} className="mt-2 max-w-full rounded-lg border bg-background px-2 py-1.5 text-xs"><option value="">بدون ملف زبون مرتبط</option>{customerOptions.map((customer) => <option key={customer.id} value={customer.id}>{customer.full_name}{customer.phone ? " — " + customer.phone : ""}</option>)}</select>}</div>
              {selected.assigned_to === user?.id ? <Pill tone="success">مسندة إليك</Pill> : role === "agent" ? <button onClick={() => void takeConversation()} className="rounded-xl bg-primary px-3 py-2 text-xs font-semibold text-primary-foreground">استلام المحادثة</button> : <Pill>غير مسندة</Pill>}
            </div>
            <div className="flex-1 space-y-3 overflow-y-auto bg-muted/40 p-4">
              {messages.length ? messages.map((m) => <div key={m.id} className={`flex ${m.sender_type === "customer" ? "justify-start" : "justify-end"}`}><div className={`max-w-[82%] rounded-2xl px-3.5 py-2 text-sm ${m.sender_type === "customer" ? "border bg-card" : m.sender_type === "ai" ? "bg-secondary text-secondary-foreground" : "bg-primary text-primary-foreground"}`}><p className="mb-0.5 text-[10px] opacity-70">{m.sender_type === "customer" ? "العميل" : m.sender_type === "ai" ? "المساعد الذكي" : m.sender_type === "system" ? "النظام" : "الموظف"}</p>{m.body}</div></div>) : <p className="py-8 text-center text-xs text-muted-foreground">لا توجد رسائل محفوظة لهذه المحادثة.</p>}
            </div>
            <form onSubmit={(e) => { e.preventDefault(); void sendMessage(); }} className="border-t p-3">
              <div className="flex items-center gap-2 rounded-xl border bg-background px-3 py-2"><input value={draft} onChange={(e) => setDraft(e.target.value)} placeholder="اكتب ملاحظة أو رد داخلي..." className="min-w-0 flex-1 bg-transparent text-base outline-none sm:text-sm"/><button disabled={sending || !draft.trim()} aria-label="حفظ الرد الداخلي" className="rounded-lg bg-primary p-2 text-primary-foreground disabled:opacity-50"><Send className="size-4"/></button></div>
              <p className="mt-2 text-[10px] text-muted-foreground">يُحفظ الرد داخلياً فقط ولا يُرسل للعميل قبل ربط المنصة.</p>
            </form>
          </> : <div className="grid flex-1 place-items-center p-8 text-center text-sm text-muted-foreground"><div><UserRound className="mx-auto mb-2 size-8 opacity-40"/>اختر محادثة من القائمة</div></div>}
        </Card>
      </div>
    </Page>
  );
}

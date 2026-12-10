import { createFileRoute } from "@tanstack/react-router";
import { getArabicErrorMessage } from "@/lib/error-messages";
import { useCallback, useEffect, useState, type FormEvent } from "react";
import { MessageCircle, Send, RefreshCw } from "lucide-react";
import { Card, Page, PageHeader } from "@/components/app/ui";
import { useAuth } from "@/lib/auth";
import { supabase } from "@/lib/supabase";
import { pageHead } from "@/lib/seo";

export const Route = createFileRoute("/team-chat")({
  head: () => pageHead("كروب الفريق", "محادثة جماعية لجميع أعضاء الشركة."),
  component: TeamChatPage,
});

type GroupMessage = {
  id: string;
  company_id: string;
  sender_id: string;
  body: string;
  created_at: string;
};
type MemberProfile = { id: string; display_name: string | null };

function TeamChatPage() {
  const { membership, user } = useAuth();
  const [messages, setMessages] = useState<GroupMessage[]>([]);
  const [names, setNames] = useState<Record<string, string>>({});
  const [draft, setDraft] = useState("");
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");

  const loadMessages = useCallback(async () => {
    if (!membership || !user) return;
    const { data, error: queryError } = await supabase
      .from("company_group_messages")
      .select("id,company_id,sender_id,body,created_at")
      .eq("company_id", membership.companyId)
      .order("created_at", { ascending: true })
      .limit(500);
    if (queryError) { setError(getArabicErrorMessage(queryError)); setLoading(false); return; }
    const rows = (data ?? []) as GroupMessage[];
    setMessages(rows);
    const ids = [...new Set(rows.map((item) => item.sender_id))];
    if (ids.length) {
      const { data: profiles, error: profileError } = await supabase
        .from("profiles").select("id,display_name").in("id", ids);
      if (!profileError) {
        const next: Record<string, string> = {};
        for (const profile of (profiles ?? []) as MemberProfile[]) {
          next[profile.id] = profile.display_name?.trim() || "عضو فريق";
        }
        setNames(next);
      }
    }
    setError("");
    setLoading(false);
  }, [membership, user]);

  useEffect(() => { void loadMessages(); }, [loadMessages]);
  useEffect(() => {
    if (!membership) return;
    const channel = supabase.channel("company-group-chat-" + membership.companyId)
      .on("postgres_changes", {
        event: "*", schema: "public", table: "company_group_messages",
        filter: "company_id=eq." + membership.companyId,
      }, () => { void loadMessages(); })
      .subscribe();
    return () => { void supabase.removeChannel(channel); };
  }, [membership, loadMessages]);

  async function sendMessage(event: FormEvent) {
    event.preventDefault();
    const body = draft.trim();
    if (!membership || !user || !body || sending) return;
    setSending(true);
    setError("");
    const { error: sendError } = await supabase.from("company_group_messages").insert({
      company_id: membership.companyId,
      sender_id: user.id,
      body,
    });
    if (sendError) setError(getArabicErrorMessage(sendError));
    else { setDraft(""); await loadMessages(); }
    setSending(false);
  }

  return <Page>
    <PageHeader title="كروب الفريق" subtitle="محادثة عامة تجمع المدير والمشرفين وجميع الموظفين." />
    {error && <p role="alert" className="rounded-xl bg-destructive/10 px-3 py-2 text-xs text-destructive">{error}</p>}
    <Card className="flex min-h-[min(65dvh,34rem)] min-w-0 flex-col p-0">
      <div className="flex items-center gap-3 border-b p-4">
        <span className="grid size-11 place-items-center rounded-full bg-primary/10 text-primary"><MessageCircle className="size-5"/></span>
        <div className="min-w-0 flex-1">
          <p className="font-bold">كروب الشركة العام</p>
          <p className="text-xs text-muted-foreground">كل أعضاء الشركة يگدرون يقرون ويرسلون رسائل</p>
        </div>
        <button type="button" onClick={() => { setLoading(true); void loadMessages(); }} className="rounded-lg border p-2" aria-label="تحديث"><RefreshCw className="size-4 text-sky-500"/></button>
      </div>
      <div className="flex-1 space-y-3 overflow-y-auto p-4">
        {loading ? <p className="py-10 text-center text-sm text-muted-foreground">جارٍ تحميل رسائل الكروب...</p> :
          messages.map((message) => {
            const mine = message.sender_id === user?.id;
            return <div key={message.id} className={`flex ${mine ? "justify-start" : "justify-end"}`}>
              <div className={`max-w-[88%] rounded-2xl px-4 py-3 ${mine ? "rounded-br-sm bg-primary text-primary-foreground" : "rounded-bl-sm bg-muted text-foreground"}`}>
                {!mine && <p className="mb-1 text-xs font-bold">{names[message.sender_id] || "عضو فريق"}</p>}
                <p className="whitespace-pre-wrap break-words text-sm leading-6">{message.body}</p>
                <p className={`mt-1 text-[10px] ${mine ? "text-primary-foreground/70" : "text-muted-foreground"}`}>{new Date(message.created_at).toLocaleString("ar-IQ", { hour: "2-digit", minute: "2-digit", day: "numeric", month: "short" })}</p>
              </div>
            </div>;
          })}
        {!loading && !messages.length && <div className="grid min-h-48 place-items-center text-center text-sm text-muted-foreground"><div><MessageCircle className="mx-auto mb-2 size-8 text-sky-500 opacity-70"/><p>الكروب فارغ. اكتب أول رسالة للفريق.</p></div></div>}
      </div>
      <form onSubmit={(event) => void sendMessage(event)} className="flex items-end gap-2 border-t p-3">
        <textarea value={draft} onChange={(event) => setDraft(event.target.value)} rows={2} maxLength={4000}
          placeholder="اكتب رسالة لكل الفريق..." className="max-h-36 min-h-12 flex-1 resize-y rounded-xl border bg-background px-3 py-3 text-sm outline-none focus:ring-2 focus:ring-primary/30"/>
        <button type="submit" disabled={sending || !draft.trim()} className="grid size-12 shrink-0 place-items-center rounded-xl bg-primary text-primary-foreground disabled:opacity-50" aria-label="إرسال الرسالة"><Send className="size-4"/></button>
      </form>
    </Card>
    <p className="text-xs leading-6 text-muted-foreground">هذه مساحة جماعية واحدة خاصة بأعضاء الشركة المسجلين فقط؛ الرسائل لا تظهر لأي شخص من خارج الشركة.</p>
  </Page>;
}

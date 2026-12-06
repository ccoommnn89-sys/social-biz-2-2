import { createFileRoute } from "@tanstack/react-router";
import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { MessageCircle, Send, RefreshCw, Mic, Square } from "lucide-react";
import { Card, Page, PageHeader, Pill } from "@/components/app/ui";
import { useAuth } from "@/lib/auth";
import { useRole, roleLabels } from "@/lib/role";
import { supabase } from "@/lib/supabase";
import { pageHead } from "@/lib/seo";

export const Route = createFileRoute("/team-chat")({
  head: () => pageHead("دردشة الفريق", "مراسلات داخلية خاصة بين المدير وأعضاء الفريق."),
  component: TeamChatPage,
});

type Contact = { user_id: string; display_name: string; role: "manager" | "supervisor" | "agent" };
type ChatMessage = {
  id: string;
  company_id: string;
  sender_id: string;
  recipient_id: string;
  body: string;
  created_at: string;
  read_at: string | null;
};

function TeamChatPage() {
  const { membership, user } = useAuth();
  const { role } = useRole();
  const [contacts, setContacts] = useState<Contact[]>([]);
  const [selectedId, setSelectedId] = useState("");
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [unread, setUnread] = useState<Record<string, number>>({});
  const [draft, setDraft] = useState("");
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [recording, setRecording] = useState(false);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  const selected = useMemo(() => contacts.find((item) => item.user_id === selectedId) ?? null, [contacts, selectedId]);

  const loadContacts = useCallback(async () => {
    if (!membership || !user) return;
    let rows: Contact[] = [];
    // المدير يقرأ أعضاء شركته مباشرة حتى لا تتوقف إضافة المحادثات على RPC جهات الاتصال.
    if (role === "manager") {
      const { data: memberRows, error: memberError } = await supabase
        .from("company_members")
        .select("user_id,role")
        .eq("company_id", membership.companyId)
        .neq("user_id", user.id);
      if (memberError) { setError(memberError.message); setLoading(false); return; }
      const ids = (memberRows ?? []).map((item) => item.user_id);
      const { data: profiles, error: profileError } = ids.length
        ? await supabase.from("profiles").select("id,display_name").in("id", ids)
        : { data: [], error: null };
      if (profileError) { setError(profileError.message); setLoading(false); return; }
      rows = (memberRows ?? []).map((item) => ({
        user_id: item.user_id,
        role: item.role,
        display_name: profiles?.find((p) => p.id === item.user_id)?.display_name || "عضو فريق",
      })) as Contact[];
    } else {
      const { data, error: queryError } = await supabase.rpc("get_internal_chat_contacts", { p_company_id: membership.companyId });
      if (queryError) { setError(queryError.message); setLoading(false); return; }
      rows = (data ?? []) as Contact[];
    }
    setContacts(rows);
    setSelectedId((current) => rows.some((item) => item.user_id === current) ? current : rows[0]?.user_id ?? "");
    setError("");
    setLoading(false);
  }, [membership, user, role]);

  const loadUnread = useCallback(async () => {
    if (!membership || !user) return;
    const { data, error: queryError } = await supabase.from("internal_chat_messages")
      .select("sender_id")
      .eq("company_id", membership.companyId)
      .eq("recipient_id", user.id)
      .is("read_at", null);
    if (queryError) { setError(queryError.message); return; }
    const counts: Record<string, number> = {};
    for (const row of data ?? []) counts[row.sender_id] = (counts[row.sender_id] ?? 0) + 1;
    setUnread(counts);
  }, [membership, user]);

  const loadMessages = useCallback(async (contactId: string) => {
    if (!membership || !user || !contactId) { setMessages([]); return; }
    const { data, error: queryError } = await supabase.from("internal_chat_messages")
      .select("id,company_id,sender_id,recipient_id,body,created_at,read_at")
      .eq("company_id", membership.companyId)
      .or(`and(sender_id.eq.${user.id},recipient_id.eq.${contactId}),and(sender_id.eq.${contactId},recipient_id.eq.${user.id})`)
      .order("created_at", { ascending: true })
      .limit(300);
    if (queryError) { setError(queryError.message); return; }
    const hydrated = await Promise.all((data ?? []).map(async (item) => {
      const message = item as ChatMessage;
      if (!message.body.startsWith("[[audio:") || !message.body.endsWith("]]")) return message;
      const path = message.body.slice(8, -2);
      const { data: signed } = await supabase.storage.from("team-chat-audio").createSignedUrl(path, 3600);
      return { ...message, audio_url: signed?.signedUrl };
    }));
    setMessages(hydrated);
    const { error: readError } = await supabase.from("internal_chat_messages")
      .update({ read_at: new Date().toISOString() })
      .eq("company_id", membership.companyId)
      .eq("sender_id", contactId)
      .eq("recipient_id", user.id)
      .is("read_at", null);
    if (readError) setError(readError.message);
    else {
      setUnread((current) => ({ ...current, [contactId]: 0 }));
      void loadUnread();
    }
    setError((current) => current === queryError?.message ? "" : current);
  }, [membership, user, loadUnread]);

  useEffect(() => { void loadContacts(); void loadUnread(); }, [loadContacts, loadUnread]);
  useEffect(() => { if (selectedId) void loadMessages(selectedId); else setMessages([]); }, [selectedId, loadMessages]);

  useEffect(() => {
    if (!membership || !user) return;
    const channel = supabase.channel("team-chat-" + membership.companyId + "-" + user.id)
      .on("postgres_changes", {
        event: "*", schema: "public", table: "internal_chat_messages",
        filter: "company_id=eq." + membership.companyId,
      }, () => {
        if (selectedId) void loadMessages(selectedId);
        void loadUnread();
      })
      .subscribe();
    return () => { void supabase.removeChannel(channel); };
  }, [membership, user, selectedId, loadMessages, loadUnread]);

  async function sendMessage(event: FormEvent) {
    event.preventDefault();
    const body = draft.trim();
    if (!membership || !user || !selected || !body || sending) return;
    setSending(true); setError(""); setNotice("");
    const { error: sendError } = await supabase.from("internal_chat_messages").insert({
      company_id: membership.companyId,
      sender_id: user.id,
      recipient_id: selected.user_id,
      body,
    });
    if (sendError) setError(sendError.message);
    else {
      setDraft("");
      await loadMessages(selected.user_id);
      await loadUnread();
    }
    setSending(false);
  }


  async function startVoiceRecording() {
    if (!membership || !user || !selected || recording) return;
    try {
      if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") throw new Error("تسجيل الصوت غير مدعوم بهذا المتصفح.");
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;
      const mimeType = MediaRecorder.isTypeSupported("audio/mp4") ? "audio/mp4" : MediaRecorder.isTypeSupported("audio/webm") ? "audio/webm" : "";
      const recorder = new MediaRecorder(stream, mimeType ? { mimeType } : undefined);
      const chunks: BlobPart[] = [];
      recorder.ondataavailable = (event) => { if (event.data.size) chunks.push(event.data); };
      recorder.onstop = async () => {
        try {
          const blob = new Blob(chunks, { type: recorder.mimeType || "audio/webm" });
          if (!blob.size) throw new Error("التسجيل الصوتي فارغ.");
          const extension = blob.type.includes("mp4") ? "mp4" : "webm";
          const path = membership.companyId + "/" + user.id + "/" + crypto.randomUUID() + "." + extension;
          const { error: uploadError } = await supabase.storage.from("team-chat-audio").upload(path, blob, { contentType: blob.type, upsert: false });
          if (uploadError) throw uploadError;
          const { error: messageError } = await supabase.from("internal_chat_messages").insert({ company_id: membership.companyId, sender_id: user.id, recipient_id: selected.user_id, body: "[[audio:" + path + "]]" });
          if (messageError) throw messageError;
          await loadMessages(selected.user_id); await loadUnread();
        } catch (err) { setError(err instanceof Error ? err.message : "تعذر إرسال التسجيل الصوتي."); }
        finally { stream.getTracks().forEach((track) => track.stop()); streamRef.current = null; setRecording(false); recorderRef.current = null; }
      };
      recorderRef.current = recorder; recorder.start(); setRecording(true); setError("");
    } catch (err) { setError(err instanceof Error ? err.message : "تعذر بدء التسجيل."); }
  }

  function stopVoiceRecording() {
    if (recorderRef.current?.state === "recording") recorderRef.current.stop();
  }

  const roleLabel = (value: string) => roleLabels[value as keyof typeof roleLabels] ?? "عضو فريق";
  const totalUnread = Object.values(unread).reduce((sum, value) => sum + value, 0);

  useEffect(() => () => { streamRef.current?.getTracks().forEach((track) => track.stop()); }, []);

  return <Page>
    <div className="flex items-start justify-between gap-3">
      <PageHeader title="دردشة الفريق" subtitle={role === "manager" ? "راسل الموظفين والمشرفين بشكل خاص من داخل التطبيق." : "محادثة خاصة مع إدارة الشركة."} />
      <Pill tone={totalUnread ? "warning" : "success"}>{totalUnread} جديدة</Pill>
    </div>
    {error && <p role="alert" className="rounded-xl bg-destructive/10 px-3 py-2 text-xs text-destructive">{error}</p>}
    <div className="grid min-h-[560px] gap-3 lg:grid-cols-[280px_minmax(0,1fr)]">
      <Card className="min-h-0 p-3">
        <div className="mb-3 flex items-center justify-between gap-2">
          <p className="font-bold">جهات الاتصال</p>
          <button type="button" onClick={() => { void loadContacts(); void loadUnread(); }} className="rounded-lg border p-2" aria-label="تحديث"><RefreshCw className="size-4"/></button>
        </div>
        {loading ? <p className="p-4 text-center text-sm text-muted-foreground">جارٍ تحميل الفريق...</p> :
          contacts.length ? <div className="space-y-1">
            {contacts.map((contact) => <button key={contact.user_id} type="button" onClick={() => setSelectedId(contact.user_id)}
              className={`flex w-full items-center gap-3 rounded-xl p-3 text-start transition-colors ${selectedId === contact.user_id ? "bg-primary/10 ring-1 ring-primary/20" : "hover:bg-muted"}`}>
              <span className="grid size-10 shrink-0 place-items-center rounded-full bg-secondary text-sm font-bold">{contact.display_name.slice(0, 1)}</span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-semibold">{contact.display_name}</span>
                <span className="mt-1 block text-[11px] text-muted-foreground">{roleLabel(contact.role)}</span>
              </span>
              {!!unread[contact.user_id] && <span className="grid min-w-5 place-items-center rounded-full bg-primary px-1.5 py-1 text-[10px] font-bold text-primary-foreground">{unread[contact.user_id]}</span>}
            </button>)}
          </div> : <p className="py-8 text-center text-sm leading-6 text-muted-foreground">{role === "manager" ? "ماكو أعضاء فريق آخرين بعد. أضف موظفاً حتى تبدأ المحادثة." : "لا توجد جهة اتصال إدارية متاحة حالياً."}</p>}
      </Card>

      <Card className="flex min-h-[520px] min-w-0 flex-col p-0">
        {selected ? <>
          <div className="flex items-center gap-3 border-b p-4">
            <span className="grid size-10 place-items-center rounded-full bg-secondary"><MessageCircle className="size-5"/></span>
            <div className="min-w-0"><p className="truncate font-bold">{selected.display_name}</p><p className="text-xs text-muted-foreground">{roleLabel(selected.role)} · محادثة خاصة</p></div>
          </div>
          <div className="flex-1 space-y-3 overflow-y-auto p-4">
            {messages.map((message) => {
              const mine = message.sender_id === user?.id;
              return <div key={message.id} className={`flex ${mine ? "justify-start" : "justify-end"}`}>
                <div className={`max-w-[85%] rounded-2xl px-4 py-3 ${mine ? "rounded-br-sm bg-primary text-primary-foreground" : "rounded-bl-sm bg-muted text-foreground"}`}>
                  {message.audio_url ? <audio controls preload="none" src={message.audio_url} className="max-w-full"/> : <p className="whitespace-pre-wrap break-words text-sm leading-6">{message.body}</p> }
                  <p className={`mt-1 text-[10px] ${mine ? "text-primary-foreground/70" : "text-muted-foreground"}`}>{new Date(message.created_at).toLocaleString("ar-IQ", { hour: "2-digit", minute: "2-digit", day: "numeric", month: "short" })}{mine && message.read_at ? " · تمت القراءة" : ""}</p>
                </div>
              </div>;
            })}
            {!messages.length && <div className="grid h-full min-h-48 place-items-center text-center text-sm text-muted-foreground"><div><MessageCircle className="mx-auto mb-2 size-8 opacity-40"/><p>ابدأ المحادثة برسالة جديدة.</p></div></div>}
          </div>
          <form onSubmit={(event) => void sendMessage(event)} className="flex items-end gap-2 border-t p-3">
            <textarea value={draft} onChange={(event) => setDraft(event.target.value)} rows={2} maxLength={4000}
              placeholder="اكتب رسالتك..." className="max-h-36 min-h-12 flex-1 resize-y rounded-xl border bg-background px-3 py-3 text-sm outline-none focus:ring-2 focus:ring-primary/30"/>
            <button type="button" disabled={sending || !selected || recording} onClick={() => void startVoiceRecording()} className="grid size-12 shrink-0 place-items-center rounded-xl border text-primary disabled:opacity-50" aria-label="تسجيل رسالة صوتية"><Mic className="size-4"/></button>
            {recording && <button type="button" onClick={stopVoiceRecording} className="grid size-12 shrink-0 place-items-center rounded-xl bg-destructive text-white" aria-label="إيقاف وإرسال التسجيل"><Square className="size-4"/></button>}
            <button type="submit" disabled={sending || !draft.trim()} className="grid size-12 shrink-0 place-items-center rounded-xl bg-primary text-primary-foreground disabled:opacity-50" aria-label="إرسال الرسالة">
              <Send className="size-4"/>
            </button>
          </form>
        </> : <div className="grid flex-1 place-items-center p-6 text-center text-sm text-muted-foreground"><div><MessageCircle className="mx-auto mb-3 size-10 opacity-40"/><p>{loading ? "جارٍ تحميل الدردشة..." : "اختر شخصاً من القائمة لبدء المحادثة."}</p></div></div>}
      </Card>
    </div>
    <p className="text-xs leading-6 text-muted-foreground">المحادثات خاصة بين المدير وكل عضو من الفريق. الموظف والمشرف لا يستطيعان فتح محادثات الآخرين. الرسائل النصية والصوتية خاصة، وتصل مباشرة عند اتصال التطبيق. استخدم زر الميكروفون لتسجيل رسالة صوتية ثم أوقف التسجيل لإرسالها.</p>
  </Page>;
}

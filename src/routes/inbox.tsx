import "./inbox-premium.css";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { createPortal } from "react-dom";
import { getArabicErrorMessage } from "@/lib/error-messages";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ArrowRight, RefreshCw, Send, UserRound, Utensils, Plus, Minus, Search, ShoppingBasket, X, Paperclip, Mic, Square, FileText, LoaderCircle, Camera, ShoppingBag, ReceiptText, Ruler, Truck, Headset, ClipboardList, Phone, Video, MoreVertical, CheckCheck, Smile, Crown, ShoppingCart, ChevronDown, MapPin, ImagePlus } from "lucide-react";
import { Card, Page, PageHeader, PlatformBadge, Pill } from "@/components/app/ui";
import { platformLabels, conversations as demoConversations, type Platform } from "@/lib/demo-data";
import { useAuth } from "@/lib/auth";
import { supabase } from "@/lib/supabase";
import { recordAudit } from "@/lib/audit";
import { useRole } from "@/lib/role";
import { pageHead } from "@/lib/seo";

export const Route = createFileRoute("/inbox")({
  validateSearch: (search: Record<string, unknown>) => ({
    status: (["all", "open", "ai", "waiting", "human", "closed"].includes(String(search.status))
      ? String(search.status)
      : "all") as "all" | "open" | "ai" | "waiting" | "human" | "closed",
  }),
  head: () => pageHead("صندوق الرسائل الموحّد", "محادثات مساحة شركتك المحفوظة في قاعدة البيانات."),
  component: InboxPage,
});

type Conversation = {
  id: string; company_id: string; platform: Platform; customer_name: string;
  status: "ai" | "human" | "waiting" | "closed"; assigned_to: string | null;
  last_message_at: string; channel_id: string | null; customer_id: string | null; branch_id: string;
};
type CustomerOption = { id: string; full_name: string; phone: string | null };
type BranchOption = { id: string; name: string };
type Message = { id: string; sender_type: "customer" | "agent" | "ai" | "system"; body: string; created_at: string; attachment_path?: string | null; attachment_name?: string | null; attachment_mime_type?: string | null; attachment_size_bytes?: number | null; attachment_kind?: "image" | "video" | "audio" | "file" | null; attachment_url?: string | null; };
type MenuItem = { id: string; name: string; description: string; price: number; currency_code: string; category_id: string | null; is_available: boolean };
type CartLine = { item: MenuItem; quantity: number };
type RestaurantQuote = { id: string; status: "pending_customer" | "confirmed" | "sent_to_kitchen" | "cancelled" | "expired"; order_id: string | null; total_amount: number; currency_code: string; created_at: string };
type SalesProduct = { id: string; name: string; description?: string | null; price: number; currency_code: string; is_active: boolean; image_path?: string | null };
type SalesVariant = { id: string; product_id: string; sku: string | null; size_label: string | null; color_label: string | null; price: number; stock_quantity: number; is_active: boolean };
type SalesLine = { product: SalesProduct; variant: SalesVariant | null; quantity: number; unit_price: number };
type SalesAssignee = { user_id: string; display_name: string };
const filters: ("all" | Platform)[] = ["all", "instagram", "facebook", "whatsapp", "tiktok"];
const statusLabels = { ai: "المساعد الذكي", human: "موظف بشري", waiting: "بانتظار موظف", closed: "مغلقة" };
const statusTone = { ai: "primary", human: "success", waiting: "warning", closed: "muted" } as const;

function InboxPage() {
  const { membership } = useAuth();
  const { role } = useRole();
  if (role === "agent" && membership?.employeeType !== "electronic") {
    return <Page><PageHeader title="صندوق الرسائل" description="هذا القسم متاح للمدير والمشرف والموظف الإلكتروني فقط." /><Card className="p-6 text-center"><p className="font-bold">غير مسموح بالوصول</p><p className="mt-2 text-sm text-muted-foreground">صندوق رسائل الزبائن غير متاح للموظف الحضوري.</p></Card></Page>;
  }
  return <InboxContent />;
}

function InboxContent() {
  const navigate = useNavigate();
  const { membership, user } = useAuth();
  const { role } = useRole();
  const { status: initialStatus } = Route.useSearch();
  const [statusFilter, setStatusFilter] = useState<"all" | "open" | "ai" | "waiting" | "human" | "closed">(initialStatus);
  const [filter, setFilter] = useState<"all" | Platform>("all");
  const [inboxTab, setInboxTab] = useState<"all" | "unread" | "groups">("all");
  const [inboxSearch, setInboxSearch] = useState("");
  const [branchFilter, setBranchFilter] = useState("all");
  const [branches, setBranches] = useState<BranchOption[]>([]);
  const [items, setItems] = useState<Conversation[]>([]);
  const [isRestaurant, setIsRestaurant] = useState(false);
  const [customerOptions, setCustomerOptions] = useState<CustomerOption[]>([]);
  const canManage = role === "manager" || role === "supervisor";
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [demoSelectedId, setDemoSelectedId] = useState<string | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [messagesLoading, setMessagesLoading] = useState(false);
  const [conversationAssignees, setConversationAssignees] = useState<{ user_id: string; display_name: string }[]>([]);
  const [hasOlderMessages, setHasOlderMessages] = useState(false);
  const [loadingOlderMessages, setLoadingOlderMessages] = useState(false);
  const olderScrollAnchorRef = useRef<{ scrollTop: number; scrollHeight: number } | null>(null);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const messagesScrollRef = useRef<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const cameraInputRef = useRef<HTMLInputElement | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const recordingStreamRef = useRef<MediaStream | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const [uploadingAttachment, setUploadingAttachment] = useState(false);
  const [recording, setRecording] = useState(false);
  const [draft, setDraft] = useState("");
  const [chatViewport, setChatViewport] = useState({ height: 0, top: 0 });
  const [composerMenuOpen, setComposerMenuOpen] = useState(false);
  const [emojiPickerOpen, setEmojiPickerOpen] = useState(false);
  const [chatMenuOpen, setChatMenuOpen] = useState(false);
  const [customerInfoOpen, setCustomerInfoOpen] = useState(false);
  const [teamGroupOpen, setTeamGroupOpen] = useState(false);
  const [teamGroupMessages, setTeamGroupMessages] = useState<{id:string;sender_id:string;body:string;created_at:string}[]>([]);
  const [teamGroupDraft, setTeamGroupDraft] = useState("");
  const [teamGroupSending, setTeamGroupSending] = useState(false);

  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [menuOpen, setMenuOpen] = useState(false);
  const [menuItems, setMenuItems] = useState<MenuItem[]>([]);
  const [menuSearch, setMenuSearch] = useState("");
  const [cart, setCart] = useState<CartLine[]>([]);
  const [menuLoading, setMenuLoading] = useState(false);
  const [quoteSaving, setQuoteSaving] = useState(false);
  const [quotes, setQuotes] = useState<RestaurantQuote[]>([]);
  const [quoteLink, setQuoteLink] = useState("");
  const [quoteWhatsAppUrl, setQuoteWhatsAppUrl] = useState("");
  const [dispatchingQuote, setDispatchingQuote] = useState<string | null>(null);
  const [cancelingQuote, setCancelingQuote] = useState<string | null>(null);
  const canCreateSalesOrder = canManage || (role === "agent" && membership?.employeeType === "electronic");
  const [salesOpen, setSalesOpen] = useState(false);
  const [salesPanelKey, setSalesPanelKey] = useState<"invoice" | "sizes" | "products">("products");
  const [salesProducts, setSalesProducts] = useState<SalesProduct[]>([]);
  const [salesVariants, setSalesVariants] = useState<SalesVariant[]>([]);
  const [salesLines, setSalesLines] = useState<SalesLine[]>([]);
  const [salesSearch, setSalesSearch] = useState("");
  const [salesVariantChoice, setSalesVariantChoice] = useState<Record<string, string>>({});
  const [salesAssignees, setSalesAssignees] = useState<SalesAssignee[]>([]);
  const [salesAssignedTo, setSalesAssignedTo] = useState("");
  const [salesCustomerName, setSalesCustomerName] = useState("");
  const [salesCustomerPhone, setSalesCustomerPhone] = useState("");
  const [salesAddress, setSalesAddress] = useState("");
  const [salesBusy, setSalesBusy] = useState(false);
  const [salesShippingOpen, setSalesShippingOpen] = useState(false);
  const [uploadingProductImage, setUploadingProductImage] = useState<string | null>(null);


  const loadConversations = useCallback(async () => {
    if (!membership) return;
    setLoading(true); setError("");
    let query = supabase.from("conversations").select("id,company_id,platform,customer_name,status,assigned_to,last_message_at,channel_id,customer_id,branch_id").eq("company_id", membership.companyId).order("last_message_at", { ascending: false }).limit(100);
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
    setMessagesLoading(true);
    const { data, error: fetchError } = await supabase.from("messages")
      .select("id,sender_type,body,created_at,attachment_path,attachment_name,attachment_mime_type,attachment_size_bytes,attachment_kind")
      .eq("conversation_id", conversationId)
      .order("created_at", { ascending: false })
      .limit(50);
    if (fetchError) { setError(getArabicErrorMessage(fetchError)); setMessagesLoading(false); }
    else {
      const hydrated = await Promise.all((data ?? []).map(async (row) => {
        const message = row as Message;
        if (!message.attachment_path) return message;
        const { data: signed } = await supabase.storage.from("inbox-attachments").createSignedUrl(message.attachment_path, 3600);
        return { ...message, attachment_url: signed?.signedUrl ?? null };
      }));
      setHasOlderMessages(hydrated.length === 50);
      setMessages(hydrated.reverse());
      setMessagesLoading(false);
    }
  }, []);

  useEffect(() => { void loadConversations(); }, [loadConversations]);
  useEffect(() => {
    if (!membership || role !== "manager") { setBranches([]); setBranchFilter("all"); return; }
    let active = true;
    supabase.from("company_branches").select("id,name").eq("company_id",membership.companyId).eq("is_active",true).order("is_default",{ascending:false}).then(({data,error:branchError})=>{
      if(!active)return;
      if(branchError)setError(getArabicErrorMessage(branchError));else setBranches((data??[]) as BranchOption[]);
    });
    return ()=>{active=false};
  },[membership,role]);
  useEffect(() => {
    if (!membership) { setIsRestaurant(false); return; }
    let active = true;
    supabase.from("company_business_units").select("category_code").eq("company_id", membership.companyId)
      .then(({ data, error: categoryError }) => {
        if (!active) return;
        if (categoryError) { setError(getArabicErrorMessage(categoryError)); setIsRestaurant(false); }
        else setIsRestaurant((data ?? []).some((unit) => unit.category_code === "food_restaurants"));
      });
    return () => { active = false; };
  }, [membership]);
  useEffect(() => {
    if (!membership || !canManage) { setCustomerOptions([]); return; }
    supabase.from("customers").select("id,full_name,phone").eq("company_id", membership.companyId).order("full_name")
      .then(({ data, error: fetchError }) => {
        if (fetchError) setError(getArabicErrorMessage(fetchError));
        else setCustomerOptions((data ?? []) as CustomerOption[]);
      });
  }, [membership, canManage]);
  useEffect(() => {
    if (!selectedId || !membership || !isRestaurant) { setMenuItems([]); setCart([]); setMenuOpen(false); return; }
    let active = true;
    setMenuLoading(true);
    supabase.from("restaurant_menu_items").select("id,name,description,price,currency_code,category_id,is_available")
      .eq("company_id", membership.companyId).eq("is_available", true).order("sort_order").then(({ data, error: menuError }) => {
        if (!active) return;
        if (menuError) setError(getArabicErrorMessage(menuError));
        else setMenuItems((data ?? []) as MenuItem[]);
        setMenuLoading(false);
      });
    return () => { active = false; };
  }, [selectedId, membership, isRestaurant]);


  useEffect(() => {
    if (!selectedId || !membership || !canCreateSalesOrder) {
      setSalesProducts([]); setSalesVariants([]); setSalesAssignees([]); return;
    }
    let active = true;
    Promise.all([
      supabase.from("products").select("id,name,description,price,currency_code,is_active,image_path").eq("company_id", membership.companyId).eq("is_active", true).order("name"),
      supabase.from("product_variants").select("id,product_id,sku,size_label,color_label,price,stock_quantity,is_active").eq("company_id", membership.companyId).eq("is_active", true),
      role === "agent" ? supabase.from("company_members").select("user_id,role,employee_type").eq("company_id", membership.companyId).eq("employee_type", "onsite") : Promise.resolve({ data: [], error: null }),
    ]).then(async ([p, v, m]) => {
      if (!active) return;
      if (p.error || v.error || m.error) { setError(getArabicErrorMessage(p.error || v.error || m.error)); return; }
      setSalesProducts((p.data ?? []) as SalesProduct[]);
      setSalesVariants((v.data ?? []) as SalesVariant[]);
      const ids = (m.data ?? []).map((row) => row.user_id);
      if (ids.length) {
        const { data: profiles } = await supabase.from("profiles").select("id,display_name").in("id", ids);
        if (active) setSalesAssignees(ids.map((id) => ({ user_id: id, display_name: profiles?.find((p) => p.id === id)?.display_name ?? "موظف حضوري" })));
      } else setSalesAssignees([]);
    });
    return () => { active = false; };
  }, [selectedId, membership, canCreateSalesOrder, role]);

  useEffect(() => {
    if (!selectedId) { setMessages([]); setMessagesLoading(false); setHasOlderMessages(false); setCart([]); setMenuOpen(false); setSalesOpen(false); setSalesLines([]); return; }
    setMessages([]);
    setMessagesLoading(true);
    setHasOlderMessages(false);
    void loadMessages(selectedId);
    const channel = supabase.channel("inbox-" + selectedId)
      .on("postgres_changes", { event: "*", schema: "public", table: "messages", filter: "conversation_id=eq." + selectedId }, () => { void loadMessages(selectedId); })
      .subscribe();
    return () => { void supabase.removeChannel(channel); };
  }, [selectedId, loadMessages]);

  useEffect(() => {
    if (!membership) return;
    const channel = supabase.channel("inbox-list-" + membership.companyId)
      .on("postgres_changes", { event: "*", schema: "public", table: "conversations", filter: "company_id=eq." + membership.companyId }, () => { void loadConversations(); })
      .subscribe();
    return () => { void supabase.removeChannel(channel); };
  }, [membership, loadConversations]);

  useEffect(() => {
    return () => {
      recordingStreamRef.current?.getTracks().forEach((track) => track.stop());
    };
  }, []);

  useEffect(() => {
    if (!selectedId || typeof document === "undefined") return;
    const previousBodyOverflow = document.body.style.overflow;
    const previousHtmlOverflow = document.documentElement.style.overflow;
    const previousBodyBackground = document.body.style.backgroundColor;
    const previousHtmlBackground = document.documentElement.style.backgroundColor;
    const previousBodyOverscroll = document.body.style.overscrollBehavior;
    const previousHtmlOverscroll = document.documentElement.style.overscrollBehavior;
    document.body.style.overflow = "hidden";
    document.documentElement.style.overflow = "hidden";
    document.body.style.backgroundColor = "#111b21";
    document.documentElement.style.backgroundColor = "#111b21";
    document.body.style.overscrollBehavior = "none";
    document.documentElement.style.overscrollBehavior = "none";
    return () => {
      document.body.style.overflow = previousBodyOverflow;
      document.documentElement.style.overflow = previousHtmlOverflow;
      document.body.style.backgroundColor = previousBodyBackground;
      document.documentElement.style.backgroundColor = previousHtmlBackground;
      document.body.style.overscrollBehavior = previousBodyOverscroll;
      document.documentElement.style.overscrollBehavior = previousHtmlOverscroll;
    };
  }, [selectedId]);

  // Track the actually visible viewport. Mobile Safari keeps the layout
  // viewport behind the keyboard, so 100dvh alone can leave the composer hidden.
  useEffect(() => {
    if (!selectedId || typeof window === "undefined") return;
    const viewport = window.visualViewport;
    const updateViewport = () => {
      setChatViewport({
        height: Math.round(viewport?.height ?? window.innerHeight),
        top: Math.max(0, Math.round(viewport?.offsetTop ?? 0)),
      });
    };
    updateViewport();
    viewport?.addEventListener("resize", updateViewport);
    viewport?.addEventListener("scroll", updateViewport);
    window.addEventListener("resize", updateViewport);
    window.addEventListener("orientationchange", updateViewport);
    return () => {
      viewport?.removeEventListener("resize", updateViewport);
      viewport?.removeEventListener("scroll", updateViewport);
      window.removeEventListener("resize", updateViewport);
      window.removeEventListener("orientationchange", updateViewport);
    };
  }, [selectedId]);

  useEffect(() => {
    const container = messagesScrollRef.current;
    if (!container) return;
    // Keep the latest message visible inside the message pane when messages
    // arrive or the keyboard changes the available viewport height.
    const frame = window.requestAnimationFrame(() => {
      const anchor = olderScrollAnchorRef.current;
      if (anchor) {
        container.scrollTop = anchor.scrollTop + (container.scrollHeight - anchor.scrollHeight);
        olderScrollAnchorRef.current = null;
      } else {
        container.scrollTop = container.scrollHeight;
      }
    });
    return () => window.cancelAnimationFrame(frame);
  }, [messages, selectedId, chatViewport.height]);

  const normalizedInboxSearch = inboxSearch.trim().toLocaleLowerCase("ar");
  const visible = useMemo(() => items.filter((c) =>
    (filter === "all" || c.platform === filter) &&
    (role !== "manager" || branchFilter === "all" || c.branch_id === branchFilter) &&
    (statusFilter === "all" ||
      (statusFilter === "open" ? c.status !== "closed" : c.status === statusFilter)) &&
    (!normalizedInboxSearch || c.customer_name.toLocaleLowerCase("ar").includes(normalizedInboxSearch))
  ), [items, filter, statusFilter, branchFilter, role, normalizedInboxSearch]);
  const selected = items.find((c) => c.id === selectedId);
  const selectedCustomer = selected?.customer_id ? customerOptions.find((customer) => customer.id === selected.customer_id) : undefined;
  const demoVisible = demoConversations.filter((c) =>
    (filter === "all" || c.platform === filter) &&
    (statusFilter === "all" || (statusFilter === "open" ? c.status !== "closed" : c.status === statusFilter)) &&
    (inboxTab !== "unread" || c.unread > 0) &&
    (!normalizedInboxSearch || [c.customer, c.company, c.preview].some((value) => value.toLocaleLowerCase("ar").includes(normalizedInboxSearch)))
  );
  const selectedDemo = demoConversations.find((c) => c.id === demoSelectedId);
  const filteredMenu = menuItems.filter((item) => item.name.toLocaleLowerCase("ar").includes(menuSearch.trim().toLocaleLowerCase("ar")));
  const cartTotal = cart.reduce((sum, line) => sum + Number(line.item.price) * line.quantity, 0);
  const cartCount = cart.reduce((sum, line) => sum + line.quantity, 0);
  function addMenuItem(item: MenuItem) {
    setCart((current) => {
      const existing = current.find((line) => line.item.id === item.id);
      return existing ? current.map((line) => line.item.id === item.id ? { ...line, quantity: line.quantity + 1 } : line) : [...current, { item, quantity: 1 }];
    });
  }
  function changeMenuQuantity(itemId: string, delta: number) {
    setCart((current) => current.map((line) => line.item.id === itemId ? { ...line, quantity: line.quantity + delta } : line).filter((line) => line.quantity > 0));
  }

  function toggleSalesPanel(panel: "invoice" | "sizes" | "products") {
    setMenuOpen(false);
    if (salesPanelKey === panel) setSalesOpen((open) => !open);
    else {
      setSalesPanelKey(panel);
      setSalesOpen(true);
    }
  }

  async function addStoreLocationToDraft() {
    if (!selected || !membership) return;
    setComposerMenuOpen(false); setError("");
    const { data, error: branchError } = await supabase.from("company_branches").select("name,address").eq("company_id", membership.companyId).eq("id", selected.branch_id).maybeSingle();
    if (branchError) { setError(getArabicErrorMessage(branchError)); return; }
    const address = data?.address?.trim();
    if (!address) { setError("عنوان المتجر غير مسجل لهذا الفرع. أضف عنوان الفرع من إعدادات الفروع أولاً."); return; }
    const mapUrl = "https://www.google.com/maps/search/?api=1&query=" + encodeURIComponent(address);
    setDraft((current) => (current.trim() ? current.trim() + "\n\n" : "") + "📍 موقع المتجر - " + (data?.name || "الفرع") + "\n" + mapUrl);
    setNotice("أُضيف رابط موقع الفرع إلى مربع الرسالة. راجعه قبل الإرسال.");
  }

  function addCurrentLocationToDraft() {
    setComposerMenuOpen(false);
    if (!navigator.geolocation) { setError("تحديد الموقع غير مدعوم في هذا الجهاز."); return; }
    navigator.geolocation.getCurrentPosition((position) => {
      const url = "https://www.google.com/maps?q=" + position.coords.latitude + "," + position.coords.longitude;
      setDraft((current) => (current.trim() ? current.trim() + "\n\n" : "") + "📍 موقعي الحالي: " + url);
      setNotice("أُضيف موقع جهازك إلى الرسالة. راجعه قبل الإرسال.");
    }, () => setError("تعذر تحديد موقعك. اسمح للمتصفح بالوصول للموقع وحاول مجدداً."), { enableHighAccuracy: true, timeout: 12000 });
  }

  const loadTeamGroupMessages = useCallback(async () => {
    if (!membership) return;
    const { data, error: groupError } = await supabase.from("company_group_messages").select("id,sender_id,body,created_at").eq("company_id", membership.companyId).order("created_at", { ascending: true }).limit(200);
    if (groupError) setError(getArabicErrorMessage(groupError));
    else setTeamGroupMessages((data ?? []) as {id:string;sender_id:string;body:string;created_at:string}[]);
  }, [membership]);

  useEffect(() => { if (teamGroupOpen) void loadTeamGroupMessages(); }, [teamGroupOpen, loadTeamGroupMessages]);
  useEffect(() => {
    if (!selected || !membership || !canManage) {
      setConversationAssignees([]);
      return;
    }
    let active = true;
    supabase.from("company_members")
      .select("user_id")
      .eq("company_id", membership.companyId)
      .eq("branch_id", selected.branch_id)
      .eq("role", "agent")
      .eq("employee_type", "electronic")
      .then(async ({ data, error: membersError }) => {
        if (!active) return;
        if (membersError) { setError(getArabicErrorMessage(membersError)); setConversationAssignees([]); return; }
        const ids = (data ?? []).map((member) => member.user_id);
        if (!ids.length) { setConversationAssignees([]); return; }
        const { data: profiles, error: profilesError } = await supabase.from("profiles").select("id,display_name").in("id", ids);
        if (!active) return;
        if (profilesError) { setError(getArabicErrorMessage(profilesError)); setConversationAssignees([]); return; }
        setConversationAssignees(ids.map((id) => ({
          user_id: id,
          display_name: profiles?.find((profile) => profile.id === id)?.display_name || "موظف إلكتروني",
        })));
      });
    return () => { active = false; };
  }, [selected?.id, selected?.branch_id, membership, canManage]);

  useEffect(() => {
    if (!teamGroupOpen || !membership) return;
    const channel = supabase.channel("company-group-" + membership.companyId)
      .on("postgres_changes", { event: "*", schema: "public", table: "company_group_messages", filter: "company_id=eq." + membership.companyId }, () => { void loadTeamGroupMessages(); })
      .subscribe();
    return () => { void supabase.removeChannel(channel); };
  }, [teamGroupOpen, membership, loadTeamGroupMessages]);

  async function sendTeamGroupMessage() {
    if (!membership || !user || !teamGroupDraft.trim() || teamGroupSending) return;
    setTeamGroupSending(true);
    const { error: groupError } = await supabase.from("company_group_messages").insert({ company_id: membership.companyId, sender_id: user.id, body: teamGroupDraft.trim() });
    if (groupError) setError(getArabicErrorMessage(groupError));
    else { setTeamGroupDraft(""); await loadTeamGroupMessages(); }
    setTeamGroupSending(false);
  }

  function toggleQuickDraft(message: string) {
    setMenuOpen(false);
    setSalesOpen(false);
    setDraft((current) => current === message ? "" : message);
  }

  const loadQuotes = useCallback(async (conversationId: string) => {
    if (!membership || !isRestaurant) { setQuotes([]); return; }
    const { data, error: quoteError } = await supabase.from("restaurant_order_quotes")
      .select("id,status,order_id,total_amount,currency_code,created_at")
      .eq("company_id", membership.companyId).eq("conversation_id", conversationId).order("created_at", { ascending: false }).limit(10);
    if (quoteError) setError(getArabicErrorMessage(quoteError));
    else setQuotes((data ?? []) as RestaurantQuote[]);
  }, [membership, isRestaurant]);

  useEffect(() => {
    setQuoteLink(""); setQuoteWhatsAppUrl("");
    if (!selectedId || !membership || !isRestaurant) { setQuotes([]); return; }
    void loadQuotes(selectedId);
  }, [selectedId, membership, loadQuotes, isRestaurant]);

  async function saveQuoteToConversation() {
    if (!isRestaurant || !selected || !user || !membership || !cart.length || quoteSaving) return;
    setQuoteSaving(true); setError(""); setNotice(""); setQuoteLink(""); setQuoteWhatsAppUrl("");
    const { data, error: quoteError } = await supabase.rpc("create_restaurant_order_quote", {
      p_company_id: membership.companyId, p_conversation_id: selected.id,
      p_items: cart.map((line) => ({ item_id: line.item.id, quantity: line.quantity })),
    });
    if (quoteError || !data?.token || !data?.quote_id) {
      setError(getArabicErrorMessage(quoteError ?? new Error("تعذر إنشاء عرض الطلب")));
    } else {
      const link = "https://xgumnyoqwdhsywlhiayr.supabase.co/functions/v1/restaurant-order-confirm?token=" + data.token;
      setQuoteLink(link);
      const itemLines = cart.map((line) => `${line.item.name} × ${line.quantity} = ${(Number(line.item.price) * line.quantity).toLocaleString("en-US")} ${line.item.currency_code}`);
      const totalLine = `المجموع: ${Number(data.total_amount).toLocaleString("en-US")} ${data.currency_code}`;
      const body = ["عرض طلب بانتظار تأكيد الزبون", ...itemLines, totalLine, "رابط مراجعة وتأكيد الزبون: " + link, "لن يُرسل للمطبخ قبل تأكيد الزبون."].join("\n");
      const digits = String(data.customer_phone ?? "").replace(/\D/g, "");
      const waNumber = digits.startsWith("00") ? digits.slice(2) : digits.startsWith("0") ? "964" + digits.slice(1) : digits;
      const waMessage = ["مرحباً، هذا عرض طلبك من المطعم:", ...itemLines, totalLine, "راجع التفاصيل وأكد الطلب من هنا:", link].join("\n");
      if (waNumber.length >= 10 && waNumber.length <= 15) setQuoteWhatsAppUrl(`https://wa.me/${waNumber}?text=${encodeURIComponent(waMessage)}`);
      const { error: insertError } = await supabase.from("messages").insert({ company_id: membership.companyId, conversation_id: selected.id, sender_type: "agent", sender_user_id: user.id, body, delivery_status: "internal" });
      if (insertError) setError("تم إنشاء العرض، لكن تعذر حفظ ملخصه بالمحادثة: " + getArabicErrorMessage(insertError));
      else setNotice(waNumber.length >= 10 && waNumber.length <= 15 ? "العرض جاهز. افتح واتساب واضغط إرسال لإيصاله للزبون." : "تم إنشاء رابط التأكيد. لا يوجد رقم هاتف محفوظ للزبون؛ انسخ الرابط وأرسله له يدوياً.");
      await recordAudit(membership.companyId, "إنشاء عرض طلب بموافقة الزبون", "conversation", selected.id, { quote_id: data.quote_id, item_count: cart.length, total: data.total_amount });
      setCart([]); setMenuOpen(false); await loadMessages(selected.id); await loadQuotes(selected.id);
    }
    setQuoteSaving(false);
  }

  async function dispatchQuote(quote: RestaurantQuote) {
    if (!isRestaurant || !membership || quote.status !== "confirmed" || dispatchingQuote) return;
    setDispatchingQuote(quote.id); setError(""); setNotice("");
    const { data, error: dispatchError } = await supabase.rpc("dispatch_confirmed_restaurant_quote", { p_quote_id: quote.id });
    if (dispatchError) setError(getArabicErrorMessage(dispatchError));
    else {
      await recordAudit(membership.companyId, "إرسال طلب مؤكد للمطبخ", "order", data, { quote_id: quote.id });
      setNotice("تم إنشاء الطلب في قسم الطلبات وإرساله إلى قائمة المطبخ.");
      if (selected) await loadQuotes(selected.id);
    }
    setDispatchingQuote(null);
  }

  async function cancelQuote(quote: RestaurantQuote) {
    if (!isRestaurant || !membership || !["pending_customer", "confirmed"].includes(quote.status) || cancelingQuote) return;
    if (!window.confirm("تأكيد إلغاء عرض الطلب؟ سيبقى محفوظاً بحالة ملغي.")) return;
    setCancelingQuote(quote.id); setError(""); setNotice("");
    const { error: cancelError } = await supabase.rpc("cancel_restaurant_order_quote", { p_quote_id: quote.id });
    if (cancelError) setError(getArabicErrorMessage(cancelError));
    else {
      await recordAudit(membership.companyId, "إلغاء عرض طلب مطعم", "conversation", selected?.id ?? quote.id, { quote_id: quote.id });
      setNotice("تم إلغاء العرض وحفظه في سجل المحادثة.");
      if (selected) await loadQuotes(selected.id);
    }
    setCancelingQuote(null);
  }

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

  async function uploadAttachment(file: File) {
    if (!selected || !user || !membership || uploadingAttachment) return;
    if (file.size <= 0 || file.size > 25 * 1024 * 1024) {
      setError("حجم الملف يجب أن يكون أقل من 25 ميغابايت.");
      return;
    }
    const mime = file.type || "application/octet-stream";
    const kind: "image" | "video" | "audio" | "file" = mime.startsWith("image/") ? "image" : mime.startsWith("video/") ? "video" : mime.startsWith("audio/") ? "audio" : "file";
    const allowed = new Set([
      "image/jpeg","image/png","image/webp","image/gif","image/heic",
      "video/mp4","video/quicktime","video/webm",
      "audio/mpeg","audio/mp4","audio/webm","audio/ogg","audio/wav","audio/aac","audio/3gpp",
      "application/pdf","application/msword","application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      "application/vnd.ms-excel","application/vnd.openxmlformats-officedocument.spreadsheetml.sheet","text/plain","application/zip"
    ]);
    if (!allowed.has(mime)) {
      setError("نوع الملف غير مدعوم حالياً. جرّب صورة أو فيديو MP4 أو تسجيل صوتي أو PDF أو مستند Office.");
      return;
    }
    setUploadingAttachment(true); setError(""); setNotice("");
    const extension = file.name.includes(".") ? file.name.split(".").pop()?.toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, 10) : "";
    const path = membership.companyId + "/" + selected.id + "/" + crypto.randomUUID() + (extension ? "." + extension : "");
    const { error: uploadError } = await supabase.storage.from("inbox-attachments").upload(path, file, { contentType: mime, upsert: false });
    if (uploadError) {
      setError("تعذر رفع المرفق: " + getArabicErrorMessage(uploadError));
      setUploadingAttachment(false);
      return;
    }
    const { error: insertError } = await supabase.from("messages").insert({
      company_id: membership.companyId,
      conversation_id: selected.id,
      sender_type: "agent",
      sender_user_id: user.id,
      body: "مرفق: " + file.name,
      delivery_status: "internal",
      attachment_path: path,
      attachment_name: file.name,
      attachment_mime_type: mime,
      attachment_size_bytes: file.size,
      attachment_kind: kind,
    });
    if (insertError) {
      await supabase.storage.from("inbox-attachments").remove([path]);
      setError("رُفع الملف لكن تعذر ربطه بالمحادثة: " + getArabicErrorMessage(insertError));
    } else {
      await recordAudit(membership.companyId, "إرفاق ملف بالمحادثة", "conversation", selected.id, { kind, size_bytes: file.size });
      setNotice("تم حفظ المرفق داخل مدارك. لم يُرسل إلى حساب الزبون الخارجي.");
      await loadMessages(selected.id);
      await supabase.from("conversations").update({ status: "human", last_message_at: new Date().toISOString() }).eq("id", selected.id);
      await loadConversations();
    }
    setUploadingAttachment(false);
  }

  async function toggleVoiceRecording() {
    if (recording && recorderRef.current) {
      recorderRef.current.stop();
      return;
    }
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") {
      setError("تسجيل الصوت غير مدعوم في هذا المتصفح. استخدم إرفاق ملف صوتي.");
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      recordingStreamRef.current = stream;
      audioChunksRef.current = [];
      const preferred = ["audio/mp4", "audio/webm;codecs=opus", "audio/webm"].find((type) => MediaRecorder.isTypeSupported(type));
      const recorder = preferred ? new MediaRecorder(stream, { mimeType: preferred }) : new MediaRecorder(stream);
      recorderRef.current = recorder;
      recorder.ondataavailable = (event) => { if (event.data.size > 0) audioChunksRef.current.push(event.data); };
      recorder.onstop = () => {
        const blob = new Blob(audioChunksRef.current, { type: recorder.mimeType || "audio/mp4" });
        const normalizedType = blob.type.includes("webm") ? "audio/webm" : blob.type.includes("ogg") ? "audio/ogg" : "audio/mp4";
        const extension = normalizedType === "audio/webm" ? "webm" : normalizedType === "audio/ogg" ? "ogg" : "m4a";
        stream.getTracks().forEach((track) => track.stop());
        recordingStreamRef.current = null;
        recorderRef.current = null;
        setRecording(false);
        if (blob.size > 0) void uploadAttachment(new File([blob], "voice-" + Date.now() + "." + extension, { type: normalizedType }));
      };
      recorder.start();
      setRecording(true); setError(""); setNotice("التسجيل يعمل. اضغط زر الإيقاف لحفظ الرسالة الصوتية.");
    } catch {
      setError("لم نتمكن من تشغيل المايكروفون. اسمح للمتصفح باستخدام المايكروفون ثم حاول مجدداً.");
    }
  }


  function addSalesProduct(product: SalesProduct) {
    const variants = salesVariants.filter((variant) => variant.product_id === product.id);
    if (variants.length && !salesVariantChoice[product.id]) { setError("اختَر المقاس أو اللون أولاً."); return; }
    const variant = variants.find((row) => row.id === salesVariantChoice[product.id]) ?? null;
    if (variant && variant.stock_quantity <= 0) { setError("هذا المقاس أو اللون نفد من المخزون."); return; }
    const unitPrice = Number(variant?.price ?? product.price);
    setSalesLines((current) => {
      const existing = current.find((line) => line.product.id === product.id && line.variant?.id === (variant?.id ?? null));
      return existing
        ? current.map((line) => line.product.id === product.id && line.variant?.id === (variant?.id ?? null) ? { ...line, quantity: line.quantity + 1 } : line)
        : [...current, { product, variant, quantity: 1, unit_price: unitPrice }];
    });
    setError("");
  }

  async function createOrderFromChat() {
    if (!selected || !membership || !user || !canCreateSalesOrder || !salesLines.length || salesBusy) return;
    const isOnlineAgent = role === "agent" && membership.employeeType === "electronic";
    if (isOnlineAgent && (!salesCustomerName.trim() || !salesCustomerPhone.trim() || !salesAssignedTo)) {
      setError("أدخل اسم الزبون ورقم هاتفه واختر موظف التجهيز أو التوصيل."); return;
    }
    if (salesLines.some((line) => line.variant && line.quantity > line.variant.stock_quantity)) {
      setError("إحدى الكميات أكبر من المخزون المتاح للمقاس المحدد."); return;
    }
    const currency = salesLines[0].product.currency_code || "IQD";
    if (salesLines.some((line) => line.product.currency_code !== currency)) { setError("لا يمكن جمع منتجات بعملات مختلفة في فاتورة واحدة."); return; }
    setSalesBusy(true); setError(""); setNotice("");
    const { data: orderId, error: createError } = await supabase.rpc("create_company_order_with_delivery", {
      p_company_id: membership.companyId,
      p_customer_id: canManage ? selected.customer_id : null,
      p_currency_code: currency,
      p_notes: "أُنشئ من محادثة مدارك: " + selected.id,
      p_items: salesLines.map((line) => ({ product_id: line.product.id, quantity: line.quantity, ...(line.variant ? { variant_id: line.variant.id } : {}) })),
      p_assigned_to: isOnlineAgent ? salesAssignedTo : null,
      p_customer_name: salesCustomerName.trim() || selected.customer_name,
      p_customer_phone: isOnlineAgent ? salesCustomerPhone.trim() : salesCustomerPhone.trim() || null,
      p_delivery_address: salesAddress.trim() || null,
    });
    if (createError || !orderId) { setError(getArabicErrorMessage(createError ?? new Error("تعذر إنشاء الطلب."))); setSalesBusy(false); return; }
    await recordAudit(membership.companyId, "إنشاء طلب من محادثة", "order", orderId, { conversation_id: selected.id, item_count: salesLines.length });
    const [orderResult, lineResult] = await Promise.all([
      supabase.from("orders").select("order_number,customer_name,customer_phone,delivery_address,total_amount,currency_code").eq("company_id", membership.companyId).eq("id", orderId).single(),
      supabase.from("order_items").select("product_name,quantity,unit_price,line_total").eq("company_id", membership.companyId).eq("order_id", orderId).order("created_at"),
    ]);
    if (orderResult.error || lineResult.error || !orderResult.data) { setError("تم إنشاء الطلب، لكن تعذر تجهيز الفاتورة. الطلب محفوظ في قسم الطلبات."); setSalesBusy(false); return; }
    const savedOrder = orderResult.data;
    const savedLines = lineResult.data ?? [];
    const invoiceText = [
      "فاتورة طلب", "مدارك MADARIK", "",
      "اسم الزبون: " + (savedOrder.customer_name || selected.customer_name),
      "رقم الهاتف: " + (savedOrder.customer_phone || "غير مسجل"),
      "العنوان: " + (savedOrder.delivery_address || "غير مسجل"),
      "رقم الطلب: " + savedOrder.order_number, "", "تفاصيل المنتجات:",
      ...savedLines.flatMap((line, index) => [
        (index + 1) + ". " + line.product_name,
        "العدد: " + line.quantity,
        "سعر القطعة: " + Number(line.unit_price).toLocaleString("en-US") + " " + savedOrder.currency_code,
        "المجموع: " + Number(line.line_total).toLocaleString("en-US") + " " + savedOrder.currency_code, "",
      ]),
      "مجموع القطع: " + savedLines.reduce((sum, line) => sum + Number(line.quantity), 0),
      "مجموع الحساب: " + Number(savedOrder.total_amount).toLocaleString("en-US") + " " + savedOrder.currency_code,
    ].join("\n");
    const { error: invoiceError } = await supabase.rpc("save_company_order_invoice", { p_order_id: orderId, p_invoice_text: invoiceText });
    const summary = [
      "تم إنشاء طلب رقم #" + savedOrder.order_number,
      ...savedLines.map((line) => line.product_name + " × " + line.quantity + " = " + Number(line.line_total).toLocaleString("en-US") + " " + savedOrder.currency_code),
      "الإجمالي: " + Number(savedOrder.total_amount).toLocaleString("en-US") + " " + savedOrder.currency_code,
      invoiceError ? "تعذر حفظ نص الفاتورة؛ الطلب محفوظ ويمكن مراجعته من قسم الطلبات." : "الفاتورة الكاملة محفوظة في الطلب.",
    ].join("\n");
    const { error: messageError } = await supabase.from("messages").insert({
      company_id: membership.companyId, conversation_id: selected.id, sender_type: "agent", sender_user_id: user.id,
      body: summary, delivery_status: "internal",
    });
    if (messageError) setError("الطلب محفوظ، لكن تعذر إضافة ملخصه إلى المحادثة.");
    else setNotice("تم إنشاء الطلب وحفظ الفاتورة وربط ملخصها بالمحادثة. لم يتم إرسالها خارج مدارك.");
    setSalesLines([]); setSalesOpen(false); setSalesAssignedTo(""); setSalesCustomerName(""); setSalesCustomerPhone(""); setSalesAddress("");
    await loadMessages(selected.id); await loadConversations();
    setSalesBusy(false);
  }

  async function loadOlderMessages() {
    if (!selected || loadingOlderMessages || !hasOlderMessages || !messages.length) return;
    const container = messagesScrollRef.current;
    if (container) olderScrollAnchorRef.current = { scrollTop: container.scrollTop, scrollHeight: container.scrollHeight };
    setLoadingOlderMessages(true);
    const oldestCreatedAt = messages[0].created_at;
    const { data, error: olderError } = await supabase.from("messages")
      .select("id,sender_type,body,created_at,attachment_path,attachment_name,attachment_mime_type,attachment_size_bytes,attachment_kind")
      .eq("conversation_id", selected.id)
      .lt("created_at", oldestCreatedAt)
      .order("created_at", { ascending: false })
      .limit(50);
    if (olderError) {
      olderScrollAnchorRef.current = null;
      setError(getArabicErrorMessage(olderError));
      setLoadingOlderMessages(false);
      return;
    }
    const hydrated = await Promise.all((data ?? []).map(async (row) => {
      const message = row as Message;
      if (!message.attachment_path) return message;
      const { data: signed } = await supabase.storage.from("inbox-attachments").createSignedUrl(message.attachment_path, 3600);
      return { ...message, attachment_url: signed?.signedUrl ?? null };
    }));
    setHasOlderMessages(hydrated.length === 50);
    setMessages((current) => {
      const existingIds = new Set(current.map((message) => message.id));
      const olderUnique = hydrated.filter((message) => !existingIds.has(message.id)).reverse();
      return [...olderUnique, ...current];
    });
    setLoadingOlderMessages(false);
  }

  async function sendMessage() {
    if (!selected || !user || !membership || !draft.trim()) return;
    if (selected.status === "closed") { setError("المحادثة مغلقة. أعد فتحها قبل إضافة رد جديد."); return; }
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
      if (selected.status === "closed") { setError("لا يمكن استلام محادثة مغلقة."); return; }
      if (selected.assigned_to && selected.assigned_to !== user.id) {
        setError("المحادثة مسندة حالياً إلى موظف آخر. لا يمكن استلامها بهذه الحالة.");
        return;
      }
      const { data, error: updateError } = await supabase.from("conversations")
        .update({ assigned_to: user.id, status: "human", updated_at: new Date().toISOString() })
        .eq("id", selected.id).eq("company_id", membership.companyId)
        .is("assigned_to", null).select("id").maybeSingle();
      if (updateError) setError(getArabicErrorMessage(updateError));
      else if (!data) setError("تعذر استلام المحادثة؛ ربما استلمها مستخدم آخر. حدّث القائمة وحاول مجدداً.");
      else {
        await recordAudit(membership.companyId,"استلام محادثة بواسطة المدير أو المشرف","conversation",selected.id);
        setNotice("تم استلام المحادثة وإيقاف وضع المساعد لهذه المحادثة. الردود الحالية تُحفظ داخلياً فقط.");
        await loadConversations();
      }
    }
  }

  async function assignConversationTo(userId: string) {
    if (!selected || !membership || !canManage) return;
    const nextAssignee = userId || null;
    if (nextAssignee && !conversationAssignees.some((member) => member.user_id === nextAssignee)) {
      setError("الموظف المحدد غير متاح ضمن موظفي الفرع الإلكترونيين.");
      return;
    }
    setError("");
    const { data, error: assignError } = await supabase.from("conversations")
      .update({ assigned_to: nextAssignee, status: nextAssignee ? "human" : "waiting", updated_at: new Date().toISOString() })
      .eq("id", selected.id)
      .eq("company_id", membership.companyId)
      .eq("branch_id", selected.branch_id)
      .select("id")
      .maybeSingle();
    if (assignError) { setError(getArabicErrorMessage(assignError)); return; }
    if (!data) { setError("تعذر إسناد المحادثة. تحقق من صلاحيات الفرع ثم أعد المحاولة."); return; }
    await recordAudit(membership.companyId, nextAssignee ? "إسناد أو نقل محادثة" : "إلغاء إسناد محادثة", "conversation", selected.id, { assigned_to: nextAssignee });
    setNotice(nextAssignee ? "تم تحديث الموظف المسؤول عن المحادثة." : "أُعيدت المحادثة إلى قائمة انتظار الموظفين.");
    await loadConversations();
  }

  async function updateConversationStatus(nextStatus: "human" | "closed") {
    if (!selected || !membership || !canManage) return;
    setChatMenuOpen(false);
    setError("");
    const { data, error: updateError } = await supabase
      .from("conversations")
      .update({ status: nextStatus, updated_at: new Date().toISOString() })
      .eq("id", selected.id)
      .eq("company_id", membership.companyId)
      .select("id")
      .maybeSingle();
    if (updateError) {
      setError(getArabicErrorMessage(updateError));
      return;
    }
    if (!data) {
      setError("تعذر تغيير حالة المحادثة. تحقق من صلاحياتك ثم حدّث القائمة.");
      return;
    }
    await recordAudit(membership.companyId, nextStatus === "closed" ? "إغلاق محادثة" : "إعادة فتح محادثة", "conversation", selected.id);
    setNotice(nextStatus === "closed" ? "تم إغلاق المحادثة." : "تمت إعادة فتح المحادثة.");
    await loadConversations();
  }

  return (
    <Page>
      <section dir="rtl" className="madarik-inbox-premium flex h-[100dvh] min-h-0 min-w-0 flex-col overflow-hidden bg-[#0b141a] text-[#e9edef] sm:rounded-2xl sm:border sm:border-[#26343b]">
        <header className="flex min-h-[calc(52px+env(safe-area-inset-top))] shrink-0 items-center justify-between border-b border-white/10 bg-[#0b141a] px-4 pt-[env(safe-area-inset-top)]">
          <div className="flex items-center gap-3"><button type="button" onClick={() => navigate({ to: "/" })} aria-label="العودة إلى الصفحة الرئيسية" className="inbox-plain-control grid size-9 place-items-center rounded-full text-2xl text-[#e9edef] hover:bg-white/10">›</button><div className="flex flex-col leading-tight"><h1 className="text-[19px] font-extrabold tracking-tight text-slate-900">المحادثات</h1><span className="text-[11px] font-medium text-slate-500">كل محادثاتك في مكان واحد</span></div><button type="button" onClick={() => setTeamGroupOpen(true)} className="inbox-plain-control rounded-full bg-[#202d34] px-3 py-1.5 text-[11px] font-bold text-white">مجموعة الفريق</button></div>
          <button onClick={() => void loadConversations()} className="grid size-9 place-items-center rounded-full text-[#d7e0e4] hover:bg-white/10" aria-label="تحديث المحادثات"><RefreshCw className="size-5"/></button>
        </header>
        <div className="madarik-inbox-hero mx-3 mt-3 shrink-0 overflow-hidden rounded-[24px] border border-violet-400/30 px-4 py-4">
          <div className="flex items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="text-[10px] font-bold tracking-[.22em] text-violet-300">MADARIK · وَصْلُكَ بِالزبائن</p>
              <h2 className="mt-2 text-[19px] font-extrabold text-white">مركز الرسائل الموحّد</h2>
              <p className="mt-1 text-[11px] text-violet-100/75">إدارة محادثات منصات التواصل من مكان واحد</p>
              <div className="mt-3 inline-flex items-center gap-2 rounded-full border border-violet-300/20 bg-black/20 px-3 py-1.5 text-[11px] text-violet-100"><span className="size-2 rounded-full bg-emerald-400 shadow-[0_0_10px_#34d399]"/> {visible.length} محادثة ظاهرة</div>
            </div>
            <div className="madarik-hero-orbit grid size-[104px] shrink-0 place-items-center rounded-full">
              <div className="grid size-[76px] place-items-center rounded-full border border-violet-300/40 bg-[#17102f] text-[48px] font-black italic text-violet-400">M</div>
            </div>
          </div>
          <div className="mt-3 flex items-center gap-2 text-[11px] font-bold">
            <span className="rounded-xl bg-gradient-to-br from-fuchsia-500 to-orange-400 px-2.5 py-1.5 text-white">◎ Instagram</span>
            <span className="rounded-xl bg-blue-600 px-2.5 py-1.5 text-white">f Facebook</span>
            <span className="rounded-xl bg-emerald-600 px-2.5 py-1.5 text-white">◉ WhatsApp</span>
            <span className="rounded-xl bg-black px-2.5 py-1.5 text-white">♪ TikTok</span>
          </div>
        </div>
        <div className="shrink-0 space-y-2 px-3 pb-2 pt-3">
          <label className="flex h-[42px] items-center gap-2 rounded-full bg-[#202d34] px-3 text-[#8fa0a8]">
            <Search className="size-4 shrink-0"/><input value={inboxSearch} onChange={(event)=>setInboxSearch(event.target.value)} placeholder="بحث" aria-label="بحث في المحادثات" className="min-w-0 flex-1 bg-transparent text-right text-[14px] font-medium text-white outline-none placeholder:text-[#8fa0a8]"/>
          </label>
          <div className="flex items-center gap-2 overflow-x-auto pb-1">
            {[{value:"all",label:"الكل"},{value:"open",label:"مفتوحة"},{value:"waiting",label:"بانتظار موظف"},{value:"ai",label:"المساعد الذكي"},{value:"human",label:"مع الموظف"},{value:"closed",label:"مغلقة"}].map(({value,label})=><button key={value} type="button" onClick={()=>setStatusFilter(value as typeof statusFilter)} aria-pressed={statusFilter===value} className={"madarik-filter-chip inbox-plain-control shrink-0 rounded-full px-3 py-1.5 text-[12px] font-semibold transition-colors "+(statusFilter===value?"is-active":"")}>{label}</button>)}
          </div>
          <div className="flex gap-2 overflow-x-auto pb-1">
            {filters.map((f) => <button key={f} onClick={() => setFilter(f)} className={"inbox-plain-control shrink-0 rounded-full px-3 py-1.5 text-[11px] font-semibold "+(filter===f?"bg-[#0b8055] text-white":"bg-[#202d34] text-[#91a1a9]")}>{f === "all" ? "كل المنصات" : platformLabels[f]}</button>)}
          </div>
          {role === "manager" && <div className="flex items-center gap-2 text-[#dce5e9]"><label htmlFor="inbox-branch-filter" className="text-[11px] font-semibold">الفرع</label><select id="inbox-branch-filter" value={branchFilter} onChange={e=>setBranchFilter(e.target.value)} className="min-w-32 rounded-lg border border-[#3a4a52] bg-[#202d34] px-2 py-1.5 text-[11px] text-white"><option value="all">كل الفروع</option>{branches.map(b=><option key={b.id} value={b.id}>{b.name}</option>)}</select></div>}
        </div>
      <div className="relative min-h-0 min-w-0 flex-1 overflow-y-auto overscroll-y-contain touch-pan-y" style={{ WebkitOverflowScrolling: "touch" }}>
        {error && <p role="alert" className="mx-4 mb-3 rounded-xl bg-red-950/50 px-3 py-2 text-xs text-red-200">{error}</p>}
        {notice && <p role="status" className="mx-4 mb-3 rounded-xl bg-[#123b2e] px-3 py-2 text-xs leading-6 text-[#b8f0d0]">{notice}</p>}
        {loading && visible.length===0 ? <p className="py-10 text-center text-sm text-[#91a1a9]">جارٍ تحميل المحادثات...</p> : visible.length ? <ul aria-label="المحادثات الحقيقية" className="space-y-0">
          {visible.map((c)=><li key={c.id}><button onClick={()=>{setDemoSelectedId(null);setSelectedId(c.id);}} className="madarik-conversation-row inbox-plain-control flex min-h-[96px] w-full min-w-0 items-center gap-4 px-4 py-3 text-right hover:bg-white/[0.035]" aria-pressed={selectedId===c.id}>
            <div className="grid size-[60px] shrink-0 place-items-center rounded-full bg-[#7968ad] text-white"><UserRound className="size-8"/></div>
            <div className="min-w-0 flex-1"><div className="flex items-center justify-between gap-3"><p className="min-w-0 truncate text-[19px] font-extrabold text-[#e9edef]">{c.customer_name}</p><span className="shrink-0 text-[14px] font-medium text-[#91a1a9]">{new Date(c.last_message_at).toLocaleDateString("ar-IQ",{day:"numeric",month:"numeric"})}</span></div><p className="mt-0.5 truncate text-[12px] text-[#91a1a9]">{platformLabels[c.platform]} · محادثة محفوظة</p><p className="mt-0.5 truncate text-[10px] text-[#70828b]">{statusLabels[c.status]}</p></div>
          </button></li>)}
        </ul> : !loading ? <p className="px-6 py-12 text-center text-sm text-[#91a1a9]">ماكو محادثات حقيقية مطابقة للبحث.</p> : null}
        {demoVisible.length > 0 && <section aria-label="المحادثات التجريبية" className="mx-3 mb-4 mt-3 overflow-hidden rounded-xl border border-dashed border-amber-500/40 bg-amber-950/10">
          <div className="border-b border-amber-500/20 px-4 py-2"><p className="text-[11px] font-bold text-amber-200">أمثلة تجريبية منفصلة — ليست محادثات زبائن حقيقية</p></div>
          <ul className="space-y-0">
            {demoVisible.map((c)=><li key={c.id}><button onClick={()=>{setSelectedId(null);setDemoSelectedId(c.id);}} className="madarik-conversation-row inbox-plain-control flex min-h-[96px] w-full items-center gap-4 px-4 py-3 text-right hover:bg-white/[0.035]" aria-pressed={demoSelectedId===c.id}>
              <div className="grid size-[60px] shrink-0 place-items-center rounded-full bg-[#7968ad] text-white"><UserRound className="size-8"/></div>
              <div className="min-w-0 flex-1"><div className="flex items-center justify-between gap-3"><p className="truncate text-[19px] font-extrabold text-[#e9edef]">{c.customer}</p><span className="shrink-0 text-[14px] font-medium text-[#91a1a9]">{c.time}</span></div><p className="mt-0.5 truncate text-[12px] text-[#91a1a9]">{c.preview}</p><p className="mt-0.5 truncate text-[10px] text-[#657780]">{c.company} · {platformLabels[c.platform]} · اختبار</p></div>
            </button></li>)}
          </ul>
        </section>}
        <button type="button" onClick={()=>setNotice("إنشاء محادثة جديدة غير متاح في وضع الاختبار الحالي. ستظهر المحادثات عند وصولها عبر القنوات الرسمية بعد ربطها.")} aria-label="محادثة جديدة" className="fixed bottom-[calc(env(safe-area-inset-bottom)+1rem)] left-[calc(env(safe-area-inset-left)+1rem)] z-30 grid size-12 place-items-center rounded-2xl bg-[#20c875] text-[#071b16] shadow-xl hover:bg-[#18b969]"><span className="relative grid size-8 place-items-center rounded-lg bg-[#06251b] text-[#20c875]"><Plus className="size-5"/><span className="absolute -bottom-1 -right-1 text-sm">●</span></span></button>
      </div>
      </section>
      {teamGroupOpen && typeof document !== "undefined" ? createPortal(<div dir="rtl" className="fixed inset-0 z-[2147483647] flex flex-col bg-[#0b141a] text-[#e9edef]" style={{paddingTop:"env(safe-area-inset-top)",paddingBottom:"env(safe-area-inset-bottom)"}}><header className="flex min-h-[68px] items-center gap-3 border-b border-white/10 bg-[#111b21] px-4"><button type="button" onClick={() => setTeamGroupOpen(false)} aria-label="رجوع" className="grid size-10 place-items-center rounded-full hover:bg-white/10"><ArrowRight className="size-5"/></button><div className="min-w-0 flex-1"><p className="font-bold">مجموعة فريق العمل</p><p className="text-[11px] text-[#aebac1]">مجموعة داخلية لموظفي الشركة</p></div></header><div className="min-h-0 flex-1 space-y-3 overflow-y-auto px-3 py-4">{teamGroupMessages.length ? teamGroupMessages.map((message) => <div key={message.id} className={"flex "+(message.sender_id===user?.id?"justify-end":"justify-start")}><div className={"max-w-[85%] rounded-2xl px-3 py-2 text-sm leading-6 "+(message.sender_id===user?.id?"bg-[#075e45] text-white":"bg-[#202c33] text-[#e9edef]")}><p>{message.body}</p><p className="mt-1 text-[9px] text-white/55">{message.sender_id===user?.id?"أنت":"عضو بالفريق"} · {new Date(message.created_at).toLocaleTimeString("ar-IQ",{hour:"2-digit",minute:"2-digit"})}</p></div></div>) : <p className="mt-10 text-center text-xs text-[#aebac1]">ماكو رسائل بعد. ابدأ محادثة الفريق.</p>}</div><form onSubmit={(event)=>{event.preventDefault();void sendTeamGroupMessage();}} className="flex shrink-0 items-center gap-2 border-t border-white/10 bg-[#111b21] p-3"><input value={teamGroupDraft} onChange={(event)=>setTeamGroupDraft(event.target.value)} placeholder="اكتب رسالة للفريق..." className="min-w-0 flex-1 rounded-full bg-[#202c33] px-4 py-3 text-sm text-white outline-none"/><button type="submit" disabled={!teamGroupDraft.trim()||teamGroupSending} className="grid size-11 shrink-0 place-items-center rounded-full bg-[#00c875] text-[#071b16] disabled:opacity-40"><Send className="size-5"/></button></form></div>,document.body) : null}
      {selectedDemo && typeof document !== "undefined" ? createPortal(<div dir="rtl" className="fixed inset-0 z-[2147483647] flex h-auto min-h-0 w-auto flex-col overflow-hidden bg-[#0b141a] text-[#e9edef]" style={{position:"fixed",top:0,right:0,bottom:0,left:0,width:"auto",height:"auto",boxSizing:"border-box",paddingTop:"env(safe-area-inset-top)",paddingBottom:"env(safe-area-inset-bottom)",isolation:"isolate"}}><header className="flex min-h-[76px] shrink-0 items-center gap-3 border-b border-white/10 bg-[#111b21] px-3"><button onClick={()=>setDemoSelectedId(null)} aria-label="رجوع" className="grid size-10 place-items-center rounded-full hover:bg-white/10"><ArrowRight className="size-5"/></button><div className="grid size-10 shrink-0 place-items-center rounded-full bg-[#263b43] text-lg font-bold">{selectedDemo.customer.slice(0,1)}</div><div className="min-w-0 flex-1"><p className="truncate font-bold">{selectedDemo.customer}</p><p className="text-xs text-[#aebac1]">{platformLabels[selectedDemo.platform]} · {selectedDemo.company}</p></div><span className="rounded-full bg-[#183b32] px-2 py-1 text-[10px] text-[#69d9a8]">تجريبي</span></header><div className="flex-1 space-y-3 overflow-y-auto bg-[#0b141a] px-3 py-5">{selectedDemo.messages.map((m,i)=><div key={selectedDemo.id+"-"+i} className={"flex "+(m.from==="customer"?"justify-start":"justify-end")}><div className={"max-w-[86%] rounded-2xl px-3 py-2.5 text-sm leading-7 shadow "+(m.from==="customer"?"rounded-tr-sm bg-[#202c33] text-[#e9edef]":"rounded-tl-sm bg-[#005c4b] text-white")}><p>{m.text}</p><p className="mt-1 text-[9px] text-white/55">{m.from==="customer"?"الزبون":m.from==="system"?"النظام":m.from==="ai"?"المساعد الذكي":"الموظف"} · رسالة اختبار</p></div></div>)}</div><div className="shrink-0 border-t border-white/10 bg-[#111b21] px-3 py-3"><div className="rounded-xl border border-[#39464d] bg-[#202c33] px-3 py-3 text-center text-xs leading-6 text-[#b7c5cc]">هذه محادثة تجريبية للعرض فقط. لن تُرسل رسائل ولن تُحفظ أي تغييرات.</div></div></div>, document.body) : null}{selected && typeof document !== "undefined" ? createPortal(<div dir="rtl" className="madarik-inbox-chat-premium inbox-chat-plain-buttons fixed inset-x-0 z-[2147483647] flex h-auto min-h-0 w-auto flex-col overflow-hidden overscroll-none bg-[#0b141a] text-[#e9edef]" style={{ position: "fixed", top: chatViewport.top, left: 0, right: 0, bottom: chatViewport.height ? Math.max(0, window.innerHeight - chatViewport.top - chatViewport.height) + "px" : 0, width: "auto", height: "auto", boxSizing: "border-box", minHeight: 0, maxHeight: "none", paddingTop: "env(safe-area-inset-top)", paddingBottom: "env(safe-area-inset-bottom)", backgroundColor: "#0b141a", isolation: "isolate", zIndex: 2147483647 }}>
          {selected ? <>
            <div className="madarik-chat-header relative z-10 flex min-h-[82px] shrink-0 items-center gap-2 border-b border-[#262626] bg-[#111111] px-3 py-2 text-white shadow-lg sm:px-4">
              <button type="button" aria-label="العودة إلى الصفحة الرئيسية" onClick={() => setSelectedId(null)} className="grid size-9 shrink-0 place-items-center rounded-full text-white hover:bg-white/10"><ArrowRight className="size-6"/></button>
              <div className="grid size-10 shrink-0 place-items-center rounded-full bg-[#263b43] text-sm font-bold text-white">{selected.customer_name.slice(0,1)}</div>
              <div className="min-w-0 flex-1"><p className="truncate text-[15px] font-bold text-white">{selected.customer_name}</p><p className="text-[10px] text-[#aebac1]">{platformLabels[selected.platform]}</p></div><div className="relative shrink-0"><button type="button" aria-label="خيارات المحادثة" onClick={() => setChatMenuOpen((open) => !open)} className="inbox-plain-control grid size-9 place-items-center rounded-full text-white hover:bg-white/10"><ChevronDown className="size-5"/></button>{chatMenuOpen && <div className="absolute left-0 top-10 z-50 min-w-44 rounded-xl border border-[#39464d] bg-[#17232a] p-1 shadow-xl">{canManage && <div className="madarik-assignee-menu border-b border-white/10 px-2 py-2"><label className="mb-1 block text-[10px] font-semibold text-[#aebbd0]">الموظف المسؤول</label><select aria-label="تغيير الموظف المسؤول" value={selected.assigned_to ?? ""} disabled={selected.status === "closed"} onChange={(event) => void assignConversationTo(event.target.value)} className="madarik-assignee-menu-select w-full rounded-lg border border-white/10 bg-[#0d1423] px-2 py-2 text-[11px] text-white disabled:opacity-50"><option value="">بانتظار الإسناد</option>{selected.assigned_to && !conversationAssignees.some((member) => member.user_id === selected.assigned_to) && <option value={selected.assigned_to}>المسؤول الحالي</option>}{conversationAssignees.map((member) => <option key={member.user_id} value={member.user_id}>{member.display_name}</option>)}</select></div>}<button type="button" onClick={() => { setChatMenuOpen(false); setCustomerInfoOpen((open) => !open); }} className="block w-full rounded-lg px-3 py-2 text-right text-xs text-white hover:bg-white/10">معلومات العميل</button><button type="button" onClick={() => { setChatMenuOpen(false); void loadMessages(selected.id); }} className="block w-full rounded-lg px-3 py-2 text-right text-xs text-white hover:bg-white/10">تحديث المحادثة</button>{canManage && <button type="button" onClick={() => void updateConversationStatus(selected.status === "closed" ? "human" : "closed")} className="block w-full rounded-lg px-3 py-2 text-right text-xs text-white hover:bg-white/10">{selected.status === "closed" ? "إعادة فتح المحادثة" : "إغلاق المحادثة"}</button>}<button type="button" onClick={() => { setChatMenuOpen(false); setTeamGroupOpen(true); }} className="block w-full rounded-lg px-3 py-2 text-right text-xs text-white hover:bg-white/10">مجموعة فريق العمل</button><button type="button" onClick={() => { setChatMenuOpen(false); void navigator.clipboard.writeText(selected.id).then(() => setNotice("تم نسخ رقم المحادثة.")); }} className="block w-full rounded-lg px-3 py-2 text-right text-xs text-white hover:bg-white/10">نسخ رقم المحادثة</button></div>}</div>
              {canManage && <select aria-label="إسناد المحادثة" value={selected.assigned_to ?? ""} disabled={selected.status === "closed"} onChange={(event) => void assignConversationTo(event.target.value)} className="madarik-assignee-select max-w-[150px] min-w-0 rounded-lg border border-white/10 bg-[#0d1423] px-2 py-2 text-[10px] text-white disabled:opacity-50"><option value="">بانتظار الإسناد</option>{selected.assigned_to && !conversationAssignees.some((member) => member.user_id === selected.assigned_to) && <option value={selected.assigned_to}>المسؤول الحالي</option>}{conversationAssignees.map((member) => <option key={member.user_id} value={member.user_id}>{member.display_name}</option>)}</select>}
              {selected.assigned_to === user?.id ? <span className="shrink-0 rounded-full bg-[#0b8055] px-2 py-1 text-[10px] font-bold text-white">مستلم</span> : role === "agent" || (canManage && selected.status !== "closed" && !selected.assigned_to) ? <button onClick={() => void takeConversation()} className="shrink-0 rounded-full bg-[#0b8055] px-2.5 py-2 text-[10px] font-bold text-white">استلام</button> : null}
            </div>
            {customerInfoOpen && canManage && <div className="border-b border-white/10 bg-[#121c30] px-4 py-3 text-xs text-[#e6ebf5]"><div className="mb-2 flex items-center justify-between"><p className="font-bold">معلومات العميل</p><button type="button" onClick={() => setCustomerInfoOpen(false)} className="rounded-lg px-2 py-1 text-[#aebbd0] hover:bg-white/10">إغلاق</button></div>{selectedCustomer ? <div className="grid gap-1"><p>{selectedCustomer.full_name}</p><p dir="ltr" className="text-right text-[#aebbd0]">{selectedCustomer.phone || "رقم الهاتف غير مسجل"}</p></div> : <p className="text-[#aebbd0]">لا يوجد ملف عميل مرتبط بهذه المحادثة أو لا تتوفر بيانات إضافية.</p>}</div>}
            {isRestaurant && quotes.length > 0 && <div className="border-b bg-card p-3"><div className="mb-2 flex items-center justify-between"><p className="text-xs font-bold">عروض الطلبات</p><button type="button" onClick={() => selected && void loadQuotes(selected.id)} className="text-[11px] text-primary">تحديث الحالة</button></div><div className="space-y-2">{quotes.map((quote) => <div key={quote.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border p-2.5"><div><p className="text-xs font-semibold">{Number(quote.total_amount).toLocaleString("en-US")} {quote.currency_code}</p><p className="mt-1 text-[10px] text-muted-foreground">{quote.status === "pending_customer" ? "بانتظار تأكيد الزبون" : quote.status === "confirmed" ? "الزبون أكد الطلب" : quote.status === "sent_to_kitchen" ? "أُرسل للمطبخ" : quote.status === "expired" ? "انتهت الصلاحية" : "ملغي"}</p></div>{quote.status === "confirmed" && <button type="button" disabled={dispatchingQuote === quote.id} onClick={() => void dispatchQuote(quote)} className="rounded-lg bg-primary px-3 py-2 text-xs font-bold text-primary-foreground disabled:opacity-50">{dispatchingQuote === quote.id ? "جارٍ الإرسال..." : "إرسال للمطبخ"}</button>}{quote.status === "pending_customer" && <Pill tone="warning">بانتظار الزبون</Pill>}{["pending_customer", "confirmed"].includes(quote.status) && <button type="button" disabled={cancelingQuote === quote.id} onClick={() => void cancelQuote(quote)} className="rounded-lg border border-destructive/30 px-3 py-2 text-xs font-semibold text-destructive disabled:opacity-50">{cancelingQuote === quote.id ? "جارٍ الإلغاء..." : "إلغاء العرض"}</button>}{quote.status === "sent_to_kitchen" && <Pill tone="success">قيد التحضير</Pill>}</div>)}</div></div>}
            {isRestaurant && quoteLink && <div className="border-b bg-primary/5 p-3"><p className="mb-2 text-xs font-semibold">رابط تأكيد الزبون — صالح لمدة 24 ساعة</p><p dir="ltr" className="break-all rounded-lg border bg-background p-2 text-[11px]">{quoteLink}</p><button type="button" onClick={() => void navigator.clipboard.writeText(quoteLink).then(() => setNotice("تم نسخ رابط التأكيد."))} className="mt-2 w-full rounded-lg bg-primary px-3 py-2 text-xs font-bold text-primary-foreground">نسخ رابط التأكيد</button>{quoteWhatsAppUrl && <button type="button" onClick={() => { window.open(quoteWhatsAppUrl, "_blank", "noopener,noreferrer"); setNotice("فتحنا محادثة واتساب برسالة العرض جاهزة. اضغط إرسال داخل واتساب."); }} className="mt-2 w-full rounded-lg border border-emerald-600 px-3 py-2 text-xs font-bold text-emerald-700">فتح واتساب لإرسال العرض</button>}</div>}
            {isRestaurant && menuOpen && <div className="border-b bg-card p-3 sm:p-4">
              <div className="mb-3 flex items-center justify-between gap-2"><div className="flex items-center gap-2"><Utensils className="size-4 text-primary"/><div><p className="text-sm font-bold">قائمة الطعام</p><p className="text-[11px] text-muted-foreground">أضف الوجبات للطلب بدون مغادرة المحادثة</p></div></div><button type="button" onClick={() => setMenuOpen(false)} className="rounded-lg p-2 hover:bg-muted" aria-label="إغلاق القائمة"><X className="size-4"/></button></div>
              <div className="mb-3 flex items-center gap-2 rounded-xl border bg-background px-3 py-2"><Search className="size-4 text-muted-foreground"/><input value={menuSearch} onChange={(event) => setMenuSearch(event.target.value)} placeholder="ابحث عن وجبة..." className="min-w-0 flex-1 bg-transparent text-sm outline-none"/></div>
              {menuLoading ? <p className="py-5 text-center text-xs text-muted-foreground">جارٍ تحميل القائمة...</p> : filteredMenu.length ? <div className="grid max-h-56 grid-cols-1 gap-2 overflow-y-auto sm:grid-cols-2">{filteredMenu.map((item) => <div key={item.id} className="flex items-center justify-between gap-2 rounded-xl border p-3"><div className="min-w-0"><p className="truncate text-sm font-semibold">{item.name}</p>{item.description && <p className="mt-0.5 line-clamp-1 text-[11px] text-muted-foreground">{item.description}</p>}<p className="mt-1 text-xs font-bold text-primary">{Number(item.price).toLocaleString("en-US")} {item.currency_code}</p></div><button type="button" onClick={() => addMenuItem(item)} className="grid size-9 shrink-0 place-items-center rounded-xl bg-primary text-primary-foreground" aria-label={"إضافة " + item.name}><Plus className="size-4"/></button></div>)}</div> : <p className="rounded-xl bg-muted/50 px-3 py-5 text-center text-xs text-muted-foreground">ماكو وجبات متاحة بالقائمة حالياً. أضف الوجبات من إدارة قائمة المطعم.</p>}
              {cart.length > 0 && <div className="mt-3 rounded-xl border border-primary/20 bg-primary/5 p-3"><div className="mb-2 flex items-center justify-between"><p className="flex items-center gap-2 text-sm font-bold"><ShoppingBasket className="size-4"/>الطلب الحالي ({cartCount})</p><button type="button" onClick={() => setCart([])} className="text-[11px] text-muted-foreground">مسح الكل</button></div><div className="space-y-2">{cart.map((line) => <div key={line.item.id} className="flex items-center justify-between gap-2 text-xs"><span className="min-w-0 flex-1 truncate">{line.item.name} — {(Number(line.item.price) * line.quantity).toLocaleString("en-US")}</span><div className="flex items-center gap-2"><button type="button" onClick={() => changeMenuQuantity(line.item.id, -1)} className="grid size-7 place-items-center rounded-lg border bg-background" aria-label="تقليل الكمية"><Minus className="size-3"/></button><span className="w-4 text-center font-bold">{line.quantity}</span><button type="button" onClick={() => changeMenuQuantity(line.item.id, 1)} className="grid size-7 place-items-center rounded-lg border bg-background" aria-label="زيادة الكمية"><Plus className="size-3"/></button></div></div>)}</div><div className="mt-3 flex items-center justify-between border-t pt-2 text-sm font-extrabold"><span>المجموع</span><span>{cartTotal.toLocaleString("en-US")} IQD</span></div><button type="button" disabled={quoteSaving} onClick={() => void saveQuoteToConversation()} className="mt-3 w-full rounded-xl bg-primary px-4 py-3 text-sm font-bold text-primary-foreground disabled:opacity-50">{quoteSaving ? "جارٍ الحفظ..." : "حفظ عرض السعر بالمحادثة"}</button><p className="mt-2 text-[10px] leading-5 text-muted-foreground">يُحفظ العرض داخلياً للمراجعة فقط؛ الإرسال الفعلي للزبون يحتاج ربط واتساب الرسمي وتأكيده قبل المطبخ.</p></div>}
            </div>}
            <div ref={messagesScrollRef} className="madarik-message-scroll relative min-h-0 flex-1 space-y-3 overflow-x-hidden overflow-y-auto overscroll-contain bg-[#090909] px-3 py-4 sm:px-[clamp(1rem,5vw,4rem)] sm:py-5" style={{ backgroundImage: "radial-gradient(rgba(255,255,255,.075) .8px, transparent .8px), radial-gradient(rgba(255,255,255,.045) .8px, transparent .8px)", backgroundPosition: "0 0, 11px 11px", backgroundSize: "22px 22px" }}>
              {hasOlderMessages && <div className="flex justify-center pb-2"><button type="button" onClick={() => void loadOlderMessages()} disabled={loadingOlderMessages} className="rounded-full border border-white/10 bg-[#182238] px-4 py-2 text-[11px] font-semibold text-[#c8d3e7] disabled:opacity-50">{loadingOlderMessages ? "جارٍ تحميل الرسائل..." : "تحميل رسائل أقدم"}</button></div>}
            <div className="mx-auto mb-4 w-fit rounded-lg border border-black/5 bg-[#182229] px-3 py-1.5 text-[10px] font-medium text-[#c5d1d8] shadow-sm">بداية المحادثة</div>
              {messagesLoading && messages.length === 0 ? <p className="mx-auto mt-10 w-fit rounded-xl bg-card/85 px-4 py-3 text-center text-xs text-muted-foreground shadow-sm">جارٍ تحميل الرسائل...</p> : messages.length ? messages.map((m) => <div key={m.id} className={m.sender_type === "customer" ? "flex justify-start" : m.sender_type === "system" ? "flex justify-center" : "flex justify-end"}>
                {m.sender_type === "system" ? <div className="max-w-[90%] rounded-xl bg-card/80 px-3 py-1.5 text-center text-[11px] text-muted-foreground shadow-sm">{m.body}<span className="ms-2 text-[9px] opacity-70">{new Date(m.created_at).toLocaleTimeString("ar-IQ",{hour:"2-digit",minute:"2-digit"})}</span></div> :
                <div className={"relative max-w-[88%] rounded-[18px] px-3.5 py-2.5 text-[14px] leading-[1.5rem] shadow-[0_2px_3px_rgba(0,0,0,.22)] sm:max-w-[72%] " + (m.sender_type === "customer" ? "rounded-tr-[5px] bg-[#242629] text-[#f5f5f5]" : m.sender_type === "ai" ? "rounded-tl-[5px] bg-[#343044] text-[#eee8ff]" : "rounded-tl-[5px] bg-[#075e45] text-white")}>
                  
                  <p dir="auto" className="whitespace-pre-wrap break-words">{m.body}</p>
                  {m.attachment_url && m.attachment_kind === "image" && <><a href={m.attachment_url} target="_blank" rel="noreferrer" className="mt-2 block"><img src={m.attachment_url} alt={m.attachment_name || "صورة مرفقة"} className="max-h-64 max-w-full rounded-xl object-contain" loading="lazy"/></a>{m.sender_type === "customer" && canCreateSalesOrder && <button type="button" onClick={() => { toggleSalesPanel("products"); setSalesSearch(""); }} className="mt-2 flex w-full items-center justify-center gap-2 rounded-lg border border-[#00a884]/50 bg-[#00a884]/10 px-3 py-2 text-xs font-bold text-[#00d6a0]"><ShoppingBag className="size-4"/>إضافة منتج من صورة الزبون</button>}</> }
                  {m.attachment_url && m.attachment_kind === "video" && <video src={m.attachment_url} controls playsInline className="mt-2 max-h-64 w-full rounded-xl"/>}
                  {m.attachment_url && m.attachment_kind === "audio" && <audio src={m.attachment_url} controls className="mt-2 max-w-full"/>}
                  {m.attachment_url && m.attachment_kind === "file" && <a href={m.attachment_url} target="_blank" rel="noreferrer" className="mt-2 flex items-center gap-2 rounded-xl border border-current/15 bg-black/5 p-3 text-xs font-semibold underline-offset-2 hover:underline"><FileText className="size-5 shrink-0"/><span className="min-w-0 break-all">{m.attachment_name || "فتح الملف"}</span></a>}
                  {m.attachment_path && !m.attachment_url && <p className="mt-1 text-xs opacity-70">تعذر تحميل معاينة المرفق. أعد فتح المحادثة.</p>}
                  <div className="mt-1 flex items-center justify-end gap-1 text-[10px] text-white/60"><span>{new Date(m.created_at).toLocaleTimeString("ar-IQ",{hour:"2-digit",minute:"2-digit"})}</span>{m.sender_type !== "customer" && <CheckCheck className="size-3.5 text-sky-300" aria-label="تم الحفظ داخل مدارك"/>}</div>
                </div>}
              </div>) : <p className="mx-auto mt-10 w-fit rounded-xl bg-card/85 px-4 py-3 text-center text-xs text-muted-foreground shadow-sm">لا توجد رسائل بعد. ابدأ المحادثة من هنا.</p>}
              <div ref={messagesEndRef} />
            </div>
            {isRestaurant && <div className="border-t px-3 pt-3"><button type="button" onClick={() => { setSalesOpen(false); setMenuOpen((open) => !open); }} className={`flex w-full items-center justify-center gap-2 rounded-xl border px-3 py-2.5 text-sm font-semibold ${menuOpen ? "border-primary bg-primary/10 text-primary" : "bg-card hover:bg-muted"}`}><Utensils className="size-4"/>قائمة الطعام {cartCount > 0 && <span className="rounded-full bg-primary px-2 py-0.5 text-[10px] text-primary-foreground">{cartCount}</span>}</button></div>}

            {canCreateSalesOrder && salesOpen && <div className="absolute bottom-[calc(9.2rem+env(safe-area-inset-bottom))] left-3 right-3 z-40 border border-[#34454d] rounded-2xl bg-[#101a20] p-2 shadow-2xl">
              {salesOpen && <div className="mt-2 max-h-[48dvh] space-y-3 overflow-y-auto overscroll-contain rounded-xl border border-[#34454d] bg-[#17232a] p-3 text-[#e9edef]">
                <div className="flex items-center gap-2"><Search className="size-4 text-[#aebac1]"/><input value={salesSearch} onChange={(e)=>setSalesSearch(e.target.value)} placeholder="ابحث عن منتج..." className="min-w-0 flex-1 rounded-lg border border-[#40515a] bg-[#202c33] px-3 py-2 text-sm outline-none"/></div>
                <div className="space-y-2">
                  {salesProducts.filter((p)=>p.name.toLocaleLowerCase("ar").includes(salesSearch.trim().toLocaleLowerCase("ar"))).map((product)=>{
                    const variants=salesVariants.filter((v)=>v.product_id===product.id);
                    const chosen=variants.find(v=>v.id===salesVariantChoice[product.id])??null;
                    const colors=[...new Set(variants.map(v=>v.color_label).filter((v):v is string=>Boolean(v)))];
                    const sizes=[...new Set(variants.map(v=>v.size_label).filter((v):v is string=>Boolean(v)))];
                    const selectedLine=salesLines.find(line=>line.product.id===product.id&&line.variant?.id===(chosen?.id??null));
                    const swatch=(label:string)=>/أبيض|white/i.test(label)?"#f8fafc":/أسود|black/i.test(label)?"#080808":/رمادي|gray|grey/i.test(label)?"#92979d":/أزرق|blue/i.test(label)?"#2675e8":/أحمر|red/i.test(label)?"#e34242":/أخضر|green/i.test(label)?"#15965d":"#b6a17a";
                    return <div key={product.id} className="rounded-[18px] border border-[#3a3a3a] bg-[#242629] p-2.5 shadow-[0_4px_14px_rgba(0,0,0,.2)]">
                      <div className="flex items-center gap-3">
                        <div className="relative grid size-[82px] shrink-0 place-items-center overflow-hidden rounded-xl border border-white/10 bg-gradient-to-br from-[#51545a] to-[#242629] text-white">{product.image_path ? <img src={supabase.storage.from("product-images").getPublicUrl(product.image_path).data.publicUrl} alt={product.name} className="h-full w-full object-cover"/> : <ShoppingBag className="size-9 opacity-75"/>}{role==="manager"&&<label className="absolute inset-x-0 bottom-0 cursor-pointer bg-black/75 py-1 text-center text-[9px] font-bold text-white">{uploadingProductImage===product.id?"...":"تغيير الصورة"}<input type="file" accept="image/jpeg,image/png,image/webp" className="hidden" disabled={uploadingProductImage!==null} onChange={async(e)=>{const file=e.target.files?.[0];e.target.value="";if(!file)return;if(file.size>5*1024*1024){setNotice("حجم الصورة يجب ألا يتجاوز 5 ميغابايت.");return;}setUploadingProductImage(product.id);try{const ext=file.type==="image/png"?"png":file.type==="image/webp"?"webp":"jpg";const path=membership.companyId+"/"+product.id+"/"+Date.now()+"."+ext;const {error:uploadError}=await supabase.storage.from("product-images").upload(path,file,{contentType:file.type,upsert:true});if(uploadError)throw uploadError;const {error:updateError}=await supabase.from("products").update({image_path:path}).eq("id",product.id).eq("company_id",membership.companyId);if(updateError)throw updateError;setSalesProducts(old=>old.map(p=>p.id===product.id?{...p,image_path:path}:p));setNotice("تم حفظ صورة المنتج.");}catch(err){setNotice(err instanceof Error?err.message:"تعذر رفع صورة المنتج.");}finally{setUploadingProductImage(null);}}}/></label>}</div>
                        <div className="min-w-0 flex-1">
                          <p className="line-clamp-2 text-[14px] font-extrabold text-white">{product.name}</p>
                          <p className="mt-1 text-[12px] font-semibold text-[#c7c7c7]">{Number(chosen?.price??product.price).toLocaleString("en-US")} {product.currency_code}</p>
                          {product.description&&<p className="mt-1 line-clamp-1 text-[10px] text-[#aebac1]">{product.description}</p>}
                        </div>
                        <div className="flex shrink-0 items-center gap-1.5">
                          <button type="button" onClick={()=>selectedLine&&setSalesLines(old=>old.map(x=>x===selectedLine?{...x,quantity:x.quantity-1}:x).filter(x=>x.quantity>0))} disabled={!selectedLine} className="grid size-9 place-items-center rounded-xl bg-[#1769cf] text-white disabled:opacity-35"><Minus className="size-5"/></button>
                          <span className="grid size-9 place-items-center rounded-xl bg-[#111111] text-[15px] font-bold text-white">{selectedLine?.quantity??0}</span>
                          <button type="button" onClick={()=>addSalesProduct(product)} className="grid size-9 place-items-center rounded-xl bg-[#1769cf] text-white"><Plus className="size-5"/></button>
                        </div>
                      </div>
                      {colors.length>0&&<div className="mt-3 flex items-center justify-between gap-2"><span className="text-[12px] font-bold text-white">اللون:</span><div className="flex flex-wrap items-center gap-2">{colors.map(color=>{const active=chosen?.color_label===color;return <button key={color} type="button" title={color} onClick={()=>{const target=variants.find(v=>v.color_label===color&&(!chosen?.size_label||v.size_label===chosen.size_label))??variants.find(v=>v.color_label===color);if(target)setSalesVariantChoice(old=>({...old,[product.id]:target.id}));}} className={"size-7 rounded-full border-2 "+(active?"border-[#1684ee] ring-2 ring-[#1684ee]/30":"border-white/25")} style={{backgroundColor:swatch(color)}}/>})}</div></div>}
                      {sizes.length>0&&<div className="mt-2 flex items-center justify-between gap-2"><span className="text-[12px] font-bold text-white">المقاس:</span><div className="flex flex-wrap items-center gap-1.5">{sizes.map(size=>{const active=chosen?.size_label===size;const target=variants.find(v=>v.size_label===size&&(!chosen?.color_label||v.color_label===chosen.color_label))??variants.find(v=>v.size_label===size);return <button key={size} type="button" onClick={()=>target&&setSalesVariantChoice(old=>({...old,[product.id]:target.id}))} className={"min-w-10 rounded-lg border px-3 py-1 text-[11px] font-bold "+(active?"border-[#1684ee] bg-[#1769cf] text-white":"border-[#59616a] bg-[#202124] text-white")}>{size}</button>})}</div></div>}
                      {variants.length>0&&!chosen&&<p className="mt-2 text-[10px] text-amber-300">اختَر اللون والمقاس قبل الإضافة إلى الطلب.</p>}
                      <button type="button" onClick={()=>addSalesProduct(product)} className="mt-3 flex w-full items-center justify-center gap-2 rounded-xl bg-[#1769cf] px-3 py-2.5 text-[13px] font-extrabold text-white shadow-sm"><ShoppingCart className="size-4"/>إضافة إلى السلة</button>
                    </div>;
                  })}
                </div>
                {salesProducts.length===0 && <p className="text-center text-xs text-[#aebac1]">لا توجد منتجات فعالة في كتالوج الشركة. أضف المنتجات أولاً من قسم المنتجات.</p>}
                {salesLines.length>0 && <div className="space-y-3 rounded-[18px] border border-[#343a40] bg-[#202124] p-3 shadow-lg">
                  <p className="flex items-center gap-2 text-[17px] font-extrabold text-white"><ReceiptText className="size-5"/>تفاصيل الطلب</p>
                  <div className="space-y-2">
                    {salesLines.map((line)=><div key={line.product.id+":"+(line.variant?.id??"base")} className="flex items-center justify-between gap-2 border-b border-white/10 pb-2 text-[13px] text-white"><div className="min-w-0 flex-1"><p className="truncate font-bold">{line.product.name}{line.variant ? " ("+[line.variant.size_label,line.variant.color_label].filter(Boolean).join(" - ")+")" : ""}</p><p className="mt-0.5 text-[#b9c0c5]">{(line.unit_price*line.quantity).toLocaleString("en-US")} {line.product.currency_code}</p></div><div className="flex items-center gap-2"><button type="button" onClick={()=>setSalesLines(old=>old.map(x=>x===line?{...x,quantity:x.quantity-1}:x).filter(x=>x.quantity>0))} className="grid size-8 place-items-center rounded-lg bg-[#1769cf] text-white">−</button><span className="w-4 text-center font-bold">{line.quantity}</span><button type="button" onClick={()=>setSalesLines(old=>old.map(x=>x===line?{...x,quantity:x.quantity+1}:x))} className="grid size-8 place-items-center rounded-lg bg-[#1769cf] text-white">+</button></div></div>)}
                  </div>
                  <div className="rounded-xl bg-gradient-to-r from-[#087e50] to-[#11945e] px-3 py-3 text-center text-[17px] font-extrabold text-white">🛍️ الإجمالي: {salesLines.reduce((sum,line)=>sum+line.unit_price*line.quantity,0).toLocaleString("en-US")} {salesLines[0].product.currency_code}</div>
                  <input value={salesCustomerName} onChange={(e)=>setSalesCustomerName(e.target.value)} placeholder="اسم الزبون" className="w-full rounded-xl border border-[#48515a] bg-[#292d31] px-3 py-2.5 text-sm text-white placeholder:text-[#b0b7bd]"/><input value={salesCustomerPhone} onChange={(e)=>setSalesCustomerPhone(e.target.value)} placeholder="رقم هاتف الزبون" inputMode="tel" className="w-full rounded-xl border border-[#48515a] bg-[#292d31] px-3 py-2.5 text-sm text-white placeholder:text-[#b0b7bd]"/>{role==="agent" && <select value={salesAssignedTo} onChange={(e)=>setSalesAssignedTo(e.target.value)} className="w-full rounded-xl border border-[#48515a] bg-[#292d31] px-3 py-2.5 text-sm text-white"><option value="">اختيار موظف حضوري للتجهيز/التوصيل</option>{salesAssignees.map((m)=><option key={m.user_id} value={m.user_id}>{m.display_name}</option>)}</select>}
                  {salesShippingOpen&&<div className="flex items-center gap-2"><Truck className="size-5 shrink-0 text-[#60a5fa]"/><input value={salesAddress} onChange={(e)=>setSalesAddress(e.target.value)} placeholder="عنوان التوصيل" className="min-w-0 flex-1 rounded-xl border border-[#48515a] bg-[#292d31] px-3 py-2.5 text-sm text-white placeholder:text-[#b0b7bd]"/></div>}
                  <div className="grid grid-cols-2 gap-2">
                    <button type="button" onClick={()=>setSalesShippingOpen(open=>!open)} className="flex items-center justify-center gap-1.5 rounded-xl bg-[#1769cf] px-2 py-3 text-[12px] font-bold text-white"><Truck className="size-4"/>معلومات التوصيل</button>
                    <button type="button" disabled={salesBusy} onClick={()=>void createOrderFromChat()} className="flex items-center justify-center gap-1.5 rounded-xl bg-[#6425a5] px-2 py-3 text-[12px] font-bold text-white disabled:opacity-50"><CheckCheck className="size-4"/>{salesBusy?"جارٍ الإتمام...":"إتمام الطلب"}</button>
                  </div>
                </div>}
              </div>}
            </div>}
            <form onSubmit={(e) => { e.preventDefault(); void sendMessage(); }} className="madarik-message-composer z-20 shrink-0 border-t border-[#242424] bg-[#111111] px-2.5 pt-2.5 pb-2 shadow-[0_-8px_28px_rgba(0,0,0,.22)] sm:px-3 sm:pt-3">
              <input ref={fileInputRef} type="file" accept="image/*,video/mp4,video/quicktime,video/webm,audio/*,.pdf,.doc,.docx,.xls,.xlsx,.txt,.zip" className="hidden" onChange={(event) => { const file = event.target.files?.[0]; if (file) void uploadAttachment(file); event.target.value = ""; }}/><input ref={cameraInputRef} type="file" accept="image/*" capture="environment" className="hidden" onChange={(event) => { const file = event.target.files?.[0]; if (file) void uploadAttachment(file); event.target.value = ""; }}/>
              <div className="flex items-center gap-2">
                <div className="relative shrink-0"><button type="button" disabled={uploadingAttachment || recording} onClick={() => setComposerMenuOpen((open) => !open)} aria-label="إضافة مرفق" className="inbox-plain-control grid size-10 place-items-center rounded-full text-white transition-colors hover:bg-white/10 disabled:opacity-40"><Plus className="size-7 stroke-[1.8]"/></button>{composerMenuOpen && <div className="absolute bottom-12 right-0 z-50 grid min-w-48 gap-1 rounded-2xl border border-[#39464d] bg-[#17232a] p-2 shadow-2xl"><button type="button" onClick={() => { setComposerMenuOpen(false); fileInputRef.current?.click(); }} className="flex items-center gap-2 rounded-lg px-3 py-2 text-right text-xs text-white hover:bg-white/10"><ImagePlus className="size-4"/>صور وفيديو وملفات</button><button type="button" onClick={() => { setComposerMenuOpen(false); cameraInputRef.current?.click(); }} className="flex items-center gap-2 rounded-lg px-3 py-2 text-right text-xs text-white hover:bg-white/10"><Camera className="size-4"/>فتح الكاميرا</button><button type="button" onClick={() => void addStoreLocationToDraft()} className="flex items-center gap-2 rounded-lg px-3 py-2 text-right text-xs text-white hover:bg-white/10"><MapPin className="size-4"/>موقع المتجر</button><button type="button" onClick={addCurrentLocationToDraft} className="flex items-center gap-2 rounded-lg px-3 py-2 text-right text-xs text-white hover:bg-white/10"><MapPin className="size-4"/>موقعي الحالي</button><button type="button" onClick={() => { setComposerMenuOpen(false); setTeamGroupOpen(true); }} className="flex items-center gap-2 rounded-lg px-3 py-2 text-right text-xs text-white hover:bg-white/10"><UserRound className="size-4"/>مجموعة فريق العمل</button></div>}</div>
                <div className="flex min-h-[50px] min-w-0 flex-1 items-center rounded-full border border-[#414141] bg-[#242424] px-3 shadow-inner">
                  <div className="relative"><button type="button" aria-label="فتح الإيموجي" onClick={() => setEmojiPickerOpen((open) => !open)} className="inbox-plain-control me-2 grid size-8 shrink-0 place-items-center rounded-full text-[#d0d0d0]"><Smile className="size-6"/></button>{emojiPickerOpen && <div className="absolute bottom-10 right-0 z-50 grid w-56 grid-cols-6 gap-1 rounded-xl border border-[#39464d] bg-[#17232a] p-2 shadow-xl">{["😀","😂","🥰","😍","😊","😉","❤️","👍","🙏","🔥","🎉","😢","😎","🤝","👏","💚","📍","✅"].map((emoji) => <button key={emoji} type="button" onClick={() => { setDraft((current) => current + emoji); setEmojiPickerOpen(false); }} className="inbox-plain-control grid size-8 place-items-center rounded-lg text-lg hover:bg-white/10">{emoji}</button>)}</div>}</div><textarea value={draft} onChange={(e) => setDraft(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); void sendMessage(); } }} rows={1} placeholder="اكتب رسالة..." className="max-h-28 min-h-8 min-w-0 flex-1 resize-none bg-transparent py-2 text-base leading-6 text-[#f5f7f8] caret-[#00c875] outline-none placeholder:text-[#aebac1]" style={{ fontSize: "16px", WebkitTextFillColor: "#f5f7f8" }}/><Paperclip className="ms-1 size-5 shrink-0 rotate-[-35deg] text-[#d0d0d0]"/>
                  {uploadingAttachment && <LoaderCircle className="size-4 animate-spin text-[#aebac1]"/>}
                </div>
                <button type="button" disabled={uploadingAttachment || recording} onClick={() => cameraInputRef.current?.click()} aria-label="فتح الكاميرا" className="inbox-plain-control grid size-10 shrink-0 place-items-center rounded-full text-white hover:bg-white/10 disabled:opacity-40"><Camera className="size-6"/></button>
                <button type="button" disabled={uploadingAttachment} onClick={() => draft.trim() ? void sendMessage() : void toggleVoiceRecording()} aria-label={recording ? "إيقاف التسجيل الصوتي" : draft.trim() ? "إرسال الرسالة" : "بدء تسجيل صوتي"} className={"inbox-plain-control grid size-12 shrink-0 place-items-center rounded-full text-[#071b16] shadow-md transition-transform active:scale-95 disabled:opacity-40 " + (recording ? "bg-red-500 text-white" : "bg-[#00c875]")}>{recording ? <Square className="size-4"/> : draft.trim() ? <Send className="size-5"/> : <Mic className="size-6"/>}</button>
              </div>
              {recording && <p className="mt-1 text-center text-xs font-semibold text-red-400">جارٍ تسجيل الصوت...</p>}
              <p className="mt-1 text-center text-[9px] text-[#777777]">المحادثة محفوظة داخل مدارك</p>
            </form>
            <div className="madarik-message-quick-actions z-20 shrink-0 border-t border-white/10 bg-[#101820] px-3 py-2.5" dir="rtl">
              <div className="mb-2 flex items-center justify-between gap-2 px-1">
                <span className="text-[11px] font-bold tracking-wide text-[#b9c7ce]">أدوات المحادثة</span>
                <span className="text-[10px] text-[#71838d]">اختصارات سريعة</span>
              </div>
              <nav aria-label="أدوات المحادثة السريعة" className="flex gap-2 overflow-x-auto overscroll-x-contain pb-1 [scrollbar-width:thin]">
                <button type="button" onClick={() => toggleQuickDraft("مرحباً بك 👋 فريق الدعم الفني حاضر لمساعدتك. اكتب لنا المشكلة أو الاستفسار بالتفصيل.")} className="inbox-plain-control flex min-h-[66px] min-w-[88px] shrink-0 flex-col items-center justify-center gap-1.5 rounded-2xl border border-violet-400/20 bg-violet-400/[0.08] px-3 py-2 text-[11px] font-bold text-[#eee8ff] transition-colors hover:border-violet-300/50 hover:bg-violet-400/[0.14] active:scale-[.98]"><span className="grid size-8 place-items-center rounded-xl bg-violet-400/15"><Headset className="size-[18px] text-violet-300"/></span>الدعم الفني</button>
                <button type="button" onClick={() => toggleQuickDraft("مرحباً، هذه معلومات التوصيل. يرجى تزويدنا بالعنوان ورقم الهاتف لتأكيد التوصيل.")} className="inbox-plain-control flex min-h-[66px] min-w-[88px] shrink-0 flex-col items-center justify-center gap-1.5 rounded-2xl border border-emerald-400/20 bg-emerald-400/[0.08] px-3 py-2 text-[11px] font-bold text-[#e3fff2] transition-colors hover:border-emerald-300/50 hover:bg-emerald-400/[0.14] active:scale-[.98]"><span className="grid size-8 place-items-center rounded-xl bg-emerald-400/15"><Truck className="size-[18px] text-emerald-300"/></span>معلومات التوصيل</button>
                <button type="button" onClick={() => { toggleSalesPanel("invoice"); setSalesSearch(""); }} disabled={!canCreateSalesOrder} className="inbox-plain-control flex min-h-[66px] min-w-[88px] shrink-0 flex-col items-center justify-center gap-1.5 rounded-2xl border border-purple-400/20 bg-purple-400/[0.08] px-3 py-2 text-[11px] font-bold text-[#f1e8ff] transition-colors hover:border-purple-300/50 hover:bg-purple-400/[0.14] active:scale-[.98] disabled:cursor-not-allowed disabled:opacity-35"><span className="grid size-8 place-items-center rounded-xl bg-purple-400/15"><ReceiptText className="size-[18px] text-purple-300"/></span>فاتورة الطلب</button>
                <button type="button" onClick={() => { toggleSalesPanel("sizes"); setSalesSearch(""); }} disabled={!canCreateSalesOrder} className="inbox-plain-control flex min-h-[66px] min-w-[88px] shrink-0 flex-col items-center justify-center gap-1.5 rounded-2xl border border-sky-400/20 bg-sky-400/[0.08] px-3 py-2 text-[11px] font-bold text-[#e5f5ff] transition-colors hover:border-sky-300/50 hover:bg-sky-400/[0.14] active:scale-[.98] disabled:cursor-not-allowed disabled:opacity-35"><span className="grid size-8 place-items-center rounded-xl bg-sky-400/15"><Ruler className="size-[18px] text-sky-300"/></span>المقاسات</button>
                <button type="button" onClick={() => { toggleSalesPanel("products"); setSalesSearch(""); }} disabled={!canCreateSalesOrder} className="inbox-plain-control flex min-h-[66px] min-w-[88px] shrink-0 flex-col items-center justify-center gap-1.5 rounded-2xl border border-amber-400/20 bg-amber-400/[0.08] px-3 py-2 text-[11px] font-bold text-[#fff5df] transition-colors hover:border-amber-300/50 hover:bg-amber-400/[0.14] active:scale-[.98] disabled:cursor-not-allowed disabled:opacity-35"><span className="grid size-8 place-items-center rounded-xl bg-amber-400/15"><ShoppingBag className="size-[18px] text-amber-300"/></span>المنتجات</button>
                <button type="button" onClick={() => void addStoreLocationToDraft()} className="inbox-plain-control flex min-h-[66px] min-w-[88px] shrink-0 flex-col items-center justify-center gap-1.5 rounded-2xl border border-rose-400/20 bg-rose-400/[0.08] px-3 py-2 text-[11px] font-bold text-[#ffe9ee] transition-colors hover:border-rose-300/50 hover:bg-rose-400/[0.14] active:scale-[.98]"><span className="grid size-8 place-items-center rounded-xl bg-rose-400/15"><MapPin className="size-[18px] text-rose-300"/></span>موقع المتجر</button>
              </nav>
            </div>
          </> : null}
      </div>, document.body) : null}
    </Page>
  );
}

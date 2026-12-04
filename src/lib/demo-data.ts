// All data here is fictional demo data for the UI preview. Nothing is connected.
export type Platform = "instagram" | "facebook" | "whatsapp" | "tiktok";

export const platformLabels: Record<Platform, string> = {
  instagram: "Instagram",
  facebook: "Facebook",
  whatsapp: "WhatsApp",
  tiktok: "TikTok",
};

export const companies = [
  { id: "c1", name: "مطعم بيت الشاي", type: "مطعم", agents: 4, open: 18, platforms: ["instagram", "whatsapp", "facebook"] as Platform[] },
  { id: "c2", name: "متجر لمسة أناقة", type: "متجر ملابس", agents: 3, open: 11, platforms: ["instagram", "tiktok"] as Platform[] },
  { id: "c3", name: "عيادة ابتسامة", type: "عيادة أسنان", agents: 2, open: 6, platforms: ["whatsapp", "facebook"] as Platform[] },
  { id: "c4", name: "شركة الريادة للإلكترونيات", type: "شركة", agents: 5, open: 23, platforms: ["instagram", "facebook", "whatsapp", "tiktok"] as Platform[] },
];

export type ConvStatus = "ai" | "human" | "waiting" | "closed";
export const statusLabels: Record<ConvStatus, string> = {
  ai: "المساعد الذكي",
  human: "موظف بشري",
  waiting: "بانتظار التحويل",
  closed: "مغلقة",
};

export const conversations = [
  {
    id: "m1", customer: "سارة أحمد", platform: "instagram" as Platform, company: "متجر لمسة أناقة",
    preview: "هل الفستان الأزرق متوفر بمقاس M؟", time: "منذ ٢ د", status: "ai" as ConvStatus, assignee: "—", unread: 2,
    messages: [
      { from: "customer", text: "مرحبا، هل الفستان الأزرق متوفر بمقاس M؟" },
      { from: "ai", text: "أهلاً سارة! نعم، الفستان الأزرق متوفر بمقاس M بسعر ٤٥,٠٠٠ د.ع. هل تريدين الطلب؟ (رد تجريبي)" },
      { from: "customer", text: "شنو مدة التوصيل لأربيل؟" },
    ],
  },
  {
    id: "m2", customer: "علي حسين", platform: "whatsapp" as Platform, company: "مطعم بيت الشاي",
    preview: "أريد حجز طاولة لـ ٦ أشخاص الليلة", time: "منذ ٥ د", status: "waiting" as ConvStatus, assignee: "—", unread: 1,
    messages: [
      { from: "customer", text: "أريد حجز طاولة لـ ٦ أشخاص الليلة الساعة ٩" },
      { from: "ai", text: "سأحوّل طلبك لأحد موظفينا لتأكيد الحجز. (رد تجريبي)" },
      { from: "system", text: "تم طلب تحويل المحادثة إلى موظف بشري — السبب: حجز يحتاج تأكيد" },
    ],
  },
  {
    id: "m3", customer: "نور الهدى", platform: "facebook" as Platform, company: "عيادة ابتسامة",
    preview: "كم سعر تبييض الأسنان؟", time: "منذ ١٢ د", status: "human" as ConvStatus, assignee: "زينب كريم", unread: 0,
    messages: [
      { from: "customer", text: "كم سعر تبييض الأسنان؟" },
      { from: "agent", text: "أهلاً نور، سعر جلسة التبييض ١٥٠,٠٠٠ د.ع وتشمل الاستشارة. (رد تجريبي)" },
    ],
  },
  {
    id: "m4", customer: "مصطفى جاسم", platform: "tiktok" as Platform, company: "شركة الريادة للإلكترونيات",
    preview: "السماعة اللاسلكية عليها ضمان؟", time: "منذ ٢٠ د", status: "ai" as ConvStatus, assignee: "—", unread: 3,
    messages: [
      { from: "customer", text: "السماعة اللاسلكية عليها ضمان؟" },
      { from: "ai", text: "نعم، ضمان سنة كاملة من الوكيل. (رد تجريبي)" },
    ],
  },
  {
    id: "m5", customer: "هبة صالح", platform: "instagram" as Platform, company: "مطعم بيت الشاي",
    preview: "الطلب وصل بارد 😞", time: "منذ ٣٥ د", status: "human" as ConvStatus, assignee: "أحمد ناصر", unread: 0,
    messages: [
      { from: "customer", text: "الطلب وصل بارد 😞" },
      { from: "system", text: "تحويل تلقائي لموظف بشري — شكوى عميل" },
      { from: "agent", text: "نعتذر جداً هبة، راح نعوضك بطلب جديد مجاناً. (رد تجريبي)" },
    ],
  },
  {
    id: "m6", customer: "كرار عباس", platform: "whatsapp" as Platform, company: "شركة الريادة للإلكترونيات",
    preview: "شكراً، وصل الطلب", time: "منذ ساعة", status: "closed" as ConvStatus, assignee: "مريم فاضل", unread: 0,
    messages: [{ from: "customer", text: "شكراً، وصل الطلب" }],
  },
];

export const staff = [
  { name: "أحمد ناصر", role: "مشرف", company: "مطعم بيت الشاي", shift: "صباحي ٨:٠٠ – ٤:٠٠", status: "online", load: 6 },
  { name: "زينب كريم", role: "موظف خدمة", company: "عيادة ابتسامة", shift: "صباحي ٩:٠٠ – ٥:٠٠", status: "online", load: 4 },
  { name: "مريم فاضل", role: "موظف خدمة", company: "شركة الريادة للإلكترونيات", shift: "مسائي ٤:٠٠ – ١٢:٠٠", status: "break", load: 3 },
  { name: "حيدر سلمان", role: "موظف خدمة", company: "متجر لمسة أناقة", shift: "مسائي ٤:٠٠ – ١٢:٠٠", status: "offline", load: 0 },
  { name: "رنا محمود", role: "مشرف", company: "شركة الريادة للإلكترونيات", shift: "صباحي ٨:٠٠ – ٤:٠٠", status: "online", load: 5 },
];

export const auditLog = [
  { who: "أحمد ناصر", role: "مشرف", action: "استلم محادثة من المساعد الذكي", target: "هبة صالح · Instagram", time: "١٠:٤٢ ص" },
  { who: "المدير العام", role: "مدير", action: "غيّر وردية موظف", target: "مريم فاضل → مسائي", time: "١٠:١٥ ص" },
  { who: "زينب كريم", role: "موظف خدمة", action: "ردّت على محادثة", target: "نور الهدى · Facebook", time: "٩:٥٨ ص" },
  { who: "رنا محمود", role: "مشرف", action: "أخفت تعليقاً مسيئاً", target: "منشور عرض الجمعة · TikTok", time: "٩:٣٠ ص" },
  { who: "المدير العام", role: "مدير", action: "حدّث سعر منتج", target: "سماعة لاسلكية X2", time: "٩:٠٢ ص" },
  { who: "المساعد الذكي", role: "نظام", action: "طلب تحويل لموظف بشري", target: "علي حسين · WhatsApp", time: "٨:٤٧ ص" },
];

export const comments = [
  { id: "k1", user: "@user_8821", platform: "instagram" as Platform, company: "متجر لمسة أناقة", text: "الأسعار غالية جداً مقارنة بغيركم", flag: "سلبي", post: "تشكيلة الشتاء" },
  { id: "k2", user: "@ali.store", platform: "tiktok" as Platform, company: "شركة الريادة للإلكترونيات", text: "تابعوني حتى تحصلون على خصم 🔗 رابط", flag: "سبام", post: "مراجعة السماعة X2" },
  { id: "k3", user: "محمد ك.", platform: "facebook" as Platform, company: "مطعم بيت الشاي", text: "أطيب شاي بالمدينة ❤️", flag: "إيجابي", post: "عرض نهاية الأسبوع" },
  { id: "k4", user: "@anon_22", platform: "instagram" as Platform, company: "عيادة ابتسامة", text: "كلام غير لائق (محجوب في العرض التجريبي)", flag: "مسيء", post: "قبل وبعد التبييض" },
];

export const products = [
  { name: "فستان سهرة أزرق", company: "متجر لمسة أناقة", price: "٤٥,٠٠٠ د.ع", stock: "متوفر" },
  { name: "سماعة لاسلكية X2", company: "شركة الريادة للإلكترونيات", price: "٦٥,٠٠٠ د.ع", stock: "متوفر" },
  { name: "جلسة تبييض أسنان", company: "عيادة ابتسامة", price: "١٥٠,٠٠٠ د.ع", stock: "خدمة" },
  { name: "صينية شاي عائلية", company: "مطعم بيت الشاي", price: "١٢,٠٠٠ د.ع", stock: "متوفر" },
  { name: "شاحن سريع ٦٥ واط", company: "شركة الريادة للإلكترونيات", price: "٢٥,٠٠٠ د.ع", stock: "نفد" },
];

export const faqs = [
  { q: "ما هي مدة التوصيل؟", a: "داخل بغداد يوم واحد، والمحافظات ٢–٣ أيام.", company: "متجر لمسة أناقة" },
  { q: "هل يوجد ضمان على الأجهزة؟", a: "نعم، ضمان سنة من الوكيل على جميع الأجهزة.", company: "شركة الريادة للإلكترونيات" },
  { q: "ما أوقات الدوام؟", a: "يومياً من ١٠ صباحاً إلى ١٢ ليلاً.", company: "مطعم بيت الشاي" },
  { q: "هل أحتاج موعداً مسبقاً؟", a: "نعم، يُفضّل الحجز عبر واتساب.", company: "عيادة ابتسامة" },
];
import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";

export type AppLanguage = "ar" | "en" | "ku";
const STORAGE_KEY = "bizora.language";
const dictionaries: Record<Exclude<AppLanguage, "ar">, Record<string, string>> = {
  en: {
    "خدمة العملاء":"Customer service","لوحة التحكم":"Dashboard","مركز السيطرة":"Command center","أدوات إدارة الأعمال":"Business tools","إدارة الزبائن":"Customers","مسار المبيعات":"Sales pipeline","الطلبات والمبيعات":"Orders & sales","صندوق الرسائل الموحّد":"Unified inbox","تحويل المساعد الذكي":"AI assistant handoff","مراجعة التعليقات":"Comment moderation","المحتوى والجدولة":"Content & scheduling","الفريق والإشراف":"Team & supervision","الورديات والتوزيع":"Shifts & assignments","طلبات الإجازة":"Leave requests","ملف الموظفين":"Employees","الحضور والانصراف":"Attendance","دردشة الفريق":"Team chat","إدارة المهام":"Tasks","التنبيهات":"Notifications","الشكاوى والتذاكر":"Complaints & tickets","سجل المراقبة":"Audit log","التقارير":"Reports","المالية":"Finance","الذمم":"Debts","الشركات والإعدادات":"Companies & settings","مساحات الشركات":"Company workspaces","المنتجات والأسعار والأسئلة":"Products, prices & FAQs","الربط مع المنصات":"Platform integrations","الإعدادات":"Settings","الاشتراكات والمنصة":"Subscriptions & platform","اشتراك الشركة":"Company subscription","إدارة اشتراكات المنصة":"Platform subscriptions","الرئيسية":"Home","التذاكر":"Tickets","البصمة":"Check-in","الحركات":"Transactions","الدردشة":"Chat","القائمة":"Menu","خروج":"Sign out","للمدير":"Manager only","تبديل الشركة":"Switch company",
    "تسجيل الدخول":"Sign in","إنشاء حساب المدير":"Create manager account","أنشئ مساحة شركتك":"Create your company workspace","اسم المدير":"Manager name","الاسم الكامل":"Full name","البريد الإلكتروني":"Email address","اسم المستخدم للموظف":"Employee username","اسم المستخدم أو البريد الإلكتروني":"Username or email","كلمة المرور":"Password","٨ أحرف على الأقل":"At least 8 characters","اسم الشركة أو المتجر":"Company or store name","اختر نشاطك التجاري — 17 نشاطاً":"Choose your business category — 17 categories","التخصص أو نوع المتجر":"Specialty or store type","اختر النوع (اختياري)":"Choose type (optional)","اكتب اسم النشاط":"Enter business activity","اسم النشاط التجاري":"Business activity name","دخول المدير":"Manager login","دخول المشرف":"Supervisor login","موظف أونلاين":"Remote employee","موظف حضوري":"On-site employee","كامل صلاحيات الشركة والإدارة":"Full company and management access","إدارة الموظفين ومتابعة التشغيل":"Manage employees and operations","إدارة الصفحات عن بُعد — بصمة بلا موقع":"Manage pages remotely — no location check-in","دوام داخل الشركة أو المتجر — بصمة GPS":"Work on-site — GPS check-in","جارٍ التحقق من الحساب...":"Checking account...","بيزورا · إدارة أعمالك من مكان واحد":"BIZORA · Manage your business in one place","كل شخص يدخل بحسابه وصلاحياته الحقيقية المحفوظة في النظام.":"Everyone signs in with their own account and assigned permissions.","تم إنشاء الحساب. أكّد بريدك الإلكتروني، وبعدها سجّل دخول المدير.":"Account created. Confirm your email, then sign in as manager.","العربية":"Arabic","الإنجليزية":"English","الكردية":"Kurdish (Sorani)","اللغة":"Language","اختر اللغة":"Choose language","جرّب مرة ثانية":"Try again","الصفحة غير موجودة":"Page not found","الصفحة التي تبحث عنها غير موجودة أو تم نقلها.":"The page you are looking for does not exist or has been moved.","لم يتم تحميل الصفحة":"The page could not be loaded","حدث خطأ من جانبنا. يمكنك تحديث الصفحة أو العودة للرئيسية.":"Something went wrong. Refresh the page or go back home.","العودة للرئيسية":"Go home","إغلاق القائمة":"Close menu","فتح القائمة":"Open menu","منصة إدارة الأنشطة التجارية":"Business management platform","منصة إدارة خدمة العملاء والمبيعات عبر السوشيال ميديا لعدة شركات":"A multi-business platform for managing customer service and social media sales",
  },
  ku: {
    "خدمة العملاء":"خزمەتگوزاری کڕیار","لوحة التحكم":"داشبۆرد","مركز السيطرة":"ناوەندی کۆنترۆڵ","أدوات إدارة الأعمال":"ئامرازەکانی بەڕێوەبردنی کار","إدارة الزبائن":"بەڕێوەبردنی کڕیاران","مسار المبيعات":"ڕەوتی فرۆشتن","الطلبات والمبيعات":"داواکاری و فرۆشتن","صندوق الرسائل الموحّد":"سندووقی یەکگرتووی نامەکان","تحويل المساعد الذكي":"گواستنەوە بۆ یاریدەدەری زیرەک","مراجعة التعليقات":"پێداچوونەوەی کۆمێنتەکان","المحتوى والجدولة":"ناوەڕۆک و خشتەدانان","الفريق والإشراف":"تیم و چاودێری","الورديات والتوزيع":"شفت و دابەشکردن","طلبات الإجازة":"داواکاری مۆڵەت","ملف الموظفين":"پڕۆفایلی کارمەندان","الحضور والانصراف":"هاتن و ڕۆیشتن","دردشة الفريق":"چاتی تیم","إدارة المهام":"بەڕێوەبردنی ئەرکەکان","التنبيهات":"ئاگادارکردنەوەکان","الشكاوى والتذاكر":"سکاڵا و تیکەتەکان","سجل المراقبة":"تۆماری چاودێری","التقارير":"ڕاپۆرتەکان","المالية":"دارایی","الذمم":"قەرز و حسابەکان","الشركات والإعدادات":"کۆمپانیاکان و ڕێکخستنەکان","مساحات الشركات":"شوێنی کاری کۆمپانیاکان","المنتجات والأسعار والأسئلة":"بەرهەم و نرخ و پرسیارەکان","الربط مع المنصات":"بەستنەوە بە پلاتفۆرمەکان","الإعدادات":"ڕێکخستنەکان","الاشتراكات والمنصة":"بەشداری و پلاتفۆرم","اشتراك الشركة":"بەشداری کۆمپانیا","إدارة اشتراكات المنصة":"بەڕێوەبردنی بەشدارییەکان","الرئيسية":"سەرەتا","التذاكر":"تیکەتەکان","البصمة":"تۆمارکردنی هاتن","الحركات":"جووڵەکان","الدردشة":"چات","القائمة":"لیستە","خروج":"چوونەدەرەوە","للمدير":"تەنها بۆ بەڕێوەبەر","تبديل الشركة":"گۆڕینی کۆمپانیا",
    "تسجيل الدخول":"چوونەژوورەوە","إنشاء حساب المدير":"دروستکردنی هەژماری بەڕێوەبەر","أنشئ مساحة شركتك":"شوێنی کاری کۆمپانیاکەت دروست بکە","اسم المدير":"ناوی بەڕێوەبەر","الاسم الكامل":"ناوی تەواو","البريد الإلكتروني":"ئیمەیڵ","اسم المستخدم للموظف":"ناوی بەکارهێنەری کارمەند","اسم المستخدم أو البريد الإلكتروني":"ناوی بەکارهێنەر یان ئیمەیڵ","كلمة المرور":"وشەی نهێنی","٨ أحرف على الأقل":"لانیکەم ٨ پیت","اسم الشركة أو المتجر":"ناوی کۆمپانیا یان فرۆشگا","اختر نشاطك التجاري — 17 نشاطاً":"چالاکی بازرگانییەکەت هەڵبژێرە — ١٧ جۆر","التخصص أو نوع المتجر":"پسپۆڕی یان جۆری فرۆشگا","اختر النوع (اختياري)":"جۆر هەڵبژێرە (ئارەزوومەندانە)","اكتب اسم النشاط":"ناوی چالاکییەکە بنووسە","اسم النشاط التجاري":"ناوی چالاکی بازرگانی","دخول المدير":"چوونەژوورەوەی بەڕێوەبەر","دخول المشرف":"چوونەژوورەوەی سەرپەرشتیار","موظف أونلاين":"کارمەندی ئۆنلاین","موظف حضوري":"کارمەندی ئامادەبوو","كامل صلاحيات الشركة والإدارة":"هەموو دەسەڵاتەکانی کۆمپانیا و بەڕێوەبردن","إدارة الموظفين ومتابعة التشغيل":"بەڕێوەبردنی کارمەندان و چاودێری کار","إدارة الصفحات عن بُعد — بصمة بلا موقع":"بەڕێوەبردنی پەڕەکان لە دوورەوە — بەبێ تۆماری شوێن","دوام داخل الشركة أو المتجر — بصمة GPS":"کارکردن لە کۆمپانیا یان فرۆشگا — تۆماری GPS","جارٍ التحقق من الحساب...":"هەژمارەکە پشتڕاست دەکرێتەوە...","بيزورا · إدارة أعمالك من مكان واحد":"BIZORA · بەڕێوەبردنی کارەکانت لە یەک شوێن","كل شخص يدخل بحسابه وصلاحياته الحقيقية المحفوظة في النظام.":"هەر کەسێک بە هەژمار و دەسەڵاتی تایبەتی خۆیەوە دەچێتە ژوورەوە.","تم إنشاء الحساب. أكّد بريدك الإلكتروني، وبعدها سجّل دخول المدير.":"هەژمارەکە دروست کرا. ئیمەیڵەکەت پشتڕاست بکەرەوە، پاشان وەک بەڕێوەبەر بچۆ ژوورەوە.","العربية":"عەرەبی","الإنجليزية":"ئینگلیزی","الكردية":"کوردی (سۆرانی)","اللغة":"زمان","اختر اللغة":"زمان هەڵبژێرە","جرّب مرة ثانية":"دووبارە هەوڵ بدەرەوە","الصفحة غير موجودة":"پەڕەکە نەدۆزرایەوە","الصفحة التي تبحث عنها غير موجودة أو تم نقلها.":"ئەو پەڕەیەی بەدوایدا دەگەڕێیت بوونی نییە یان گوازراوەتەوە.","لم يتم تحميل الصفحة":"پەڕەکە بار نەبوو","حدث خطأ من جانبنا. يمكنك تحديث الصفحة أو العودة للرئيسية.":"هەڵەیەک ڕوویدا. دەتوانیت پەڕەکە نوێ بکەیتەوە یان بگەڕێیتەوە سەرەتا.","العودة للرئيسية":"گەڕانەوە بۆ سەرەتا","إغلاق القائمة":"داخستنی لیستە","فتح القائمة":"کردنەوەی لیستە","منصة إدارة الأنشطة التجارية":"پلاتفۆرمی بەڕێوەبردنی چالاکییە بازرگانییەکان","منصة إدارة خدمة العملاء والمبيعات عبر السوشيال ميديا لعدة شركات":"پلاتفۆرمی بەڕێوەبردنی خزمەتگوزاری کڕیار و فرۆشتن لە تۆڕە کۆمەڵایەتییەکان بۆ چەند کۆمپانیا",
  },
};

type LanguageContextValue = { language: AppLanguage; setLanguage: (language: AppLanguage) => void; t: (text: string) => string; direction: "rtl" | "ltr" };
const LanguageContext = createContext<LanguageContextValue | null>(null);

export function LanguageProvider({ children }: { children: ReactNode }) {
  const [language, setLanguageState] = useState<AppLanguage>(() => {
    if (typeof window === "undefined") return "ar";
    const saved = window.localStorage.getItem(STORAGE_KEY);
    return saved === "en" || saved === "ku" ? saved : "ar";
  });
  const setLanguage = (next: AppLanguage) => {
    setLanguageState(next);
    window.localStorage.setItem(STORAGE_KEY, next);
  };
  const direction = language === "en" ? "ltr" : "rtl";
  useEffect(() => {
    document.documentElement.lang = language === "ku" ? "ckb" : language;
    document.documentElement.dir = direction;
  }, [language, direction]);
  const value = useMemo<LanguageContextValue>(() => ({
    language, setLanguage, direction,
    t: (text: string) => language === "ar" ? text : dictionaries[language][text] ?? text,
  }), [language, direction]);
  return <LanguageContext.Provider value={value}>{children}</LanguageContext.Provider>;
}
export function useLanguage() {
  const value = useContext(LanguageContext);
  if (!value) throw new Error("useLanguage must be used inside LanguageProvider");
  return value;
}
export function LanguageSwitcher() {
  const { language, setLanguage, t } = useLanguage();
  return <label className="inline-flex items-center gap-2 rounded-xl border bg-background px-2.5 py-2 text-xs font-semibold">
    <span>{t("اللغة")}</span>
    <select aria-label={t("اختر اللغة")} value={language} onChange={(event) => setLanguage(event.target.value as AppLanguage)} className="max-w-28 bg-transparent outline-none">
      <option value="ar">العربية</option><option value="en">English</option><option value="ku">کوردی</option>
    </select>
  </label>;
}

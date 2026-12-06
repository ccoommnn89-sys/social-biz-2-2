import { createFileRoute } from "@tanstack/react-router";
import { getArabicErrorMessage } from "@/lib/error-messages";
import { useCallback, useEffect, useState } from "react";
import { Card, Page, PageHeader, Pill, SectionTitle } from "@/components/app/ui";
import { useAuth } from "@/lib/auth";
import { supabase } from "@/lib/supabase";
import { recordAudit } from "@/lib/audit";
import { useRole } from "@/lib/role";
import { pageHead } from "@/lib/seo";

export const Route = createFileRoute("/knowledge")({
  head: () => pageHead("المنتجات والأسعار والأسئلة", "كتالوج المنتجات والخدمات والقوائم المتخصصة حسب نشاط الشركة."),
  component: KnowledgePage,
});

type Product = { id: string; name: string; description: string; price: number; currency_code: string; is_active: boolean };
type KnowledgeItem = { id: string; item_type: string; title: string; content: string; is_active: boolean };
type BusinessUnit = { category_code: string };
type MenuCategory = { id: string; name: string; is_active: boolean };
type MenuItem = { id: string; category_id: string | null; product_id: string | null; name: string; description: string; price: number; currency_code: string; is_available: boolean; prep_minutes: number | null };
type ProductVariant = { id: string; product_id: string; sku: string | null; size_label: string | null; color_label: string | null; price: number; stock_quantity: number; is_active: boolean };

function KnowledgePage() {
  const { membership } = useAuth();
  const { role } = useRole();
  const canManage = role === "manager";
  const canOperate = role === "manager" || role === "supervisor";
  const [products, setProducts] = useState<Product[]>([]);
  const [faqs, setFaqs] = useState<KnowledgeItem[]>([]);
  const [businessCodes, setBusinessCodes] = useState<string[]>([]);
  const [menuCategories, setMenuCategories] = useState<MenuCategory[]>([]);
  const [menuItems, setMenuItems] = useState<MenuItem[]>([]);
  const [variants, setVariants] = useState<ProductVariant[]>([]);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [price, setPrice] = useState("");
  const [question, setQuestion] = useState("");
  const [answer, setAnswer] = useState("");
  const [menuCategoryName, setMenuCategoryName] = useState("");
  const [menuItemName, setMenuItemName] = useState("");
  const [menuItemDescription, setMenuItemDescription] = useState("");
  const [menuItemPrice, setMenuItemPrice] = useState("");
  const [menuItemCategory, setMenuItemCategory] = useState("");
  const [menuPrepMinutes, setMenuPrepMinutes] = useState("");
  const [variantProductId, setVariantProductId] = useState("");
  const [variantSku, setVariantSku] = useState("");
  const [variantSize, setVariantSize] = useState("");
  const [variantColor, setVariantColor] = useState("");
  const [variantPrice, setVariantPrice] = useState("");
  const [variantStock, setVariantStock] = useState("0");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const hasRestaurant = businessCodes.includes("food_restaurants");
  const hasFashion = businessCodes.includes("fashion");

  const load = useCallback(async () => {
    if (!membership) return;
    const companyId = membership.companyId;
    const [p, k, units, categories, menu, variantRows] = await Promise.all([
      supabase.from("products").select("id,name,description,price,currency_code,is_active").eq("company_id", companyId).order("created_at", { ascending: false }),
      supabase.from("knowledge_items").select("id,item_type,title,content,is_active").eq("company_id", companyId).eq("item_type", "faq").order("created_at", { ascending: false }),
      supabase.from("company_business_units").select("category_code").eq("company_id", companyId),
      supabase.from("restaurant_menu_categories").select("id,name,is_active").eq("company_id", companyId).order("sort_order"),
      supabase.from("restaurant_menu_items").select("id,category_id,product_id,name,description,price,currency_code,is_available,prep_minutes").eq("company_id", companyId).order("sort_order").order("created_at", { ascending: false }),
      supabase.from("product_variants").select("id,product_id,sku,size_label,color_label,price,stock_quantity,is_active").eq("company_id", companyId).order("created_at", { ascending: false }),
    ]);
    const firstError = p.error || k.error || units.error || categories.error || menu.error || variantRows.error;
    if (firstError) { setError(getArabicErrorMessage(firstError)); return; }
    setProducts((p.data ?? []) as Product[]);
    setFaqs((k.data ?? []) as KnowledgeItem[]);
    setBusinessCodes([...new Set(((units.data ?? []) as BusinessUnit[]).map((item) => item.category_code))]);
    setMenuCategories((categories.data ?? []) as MenuCategory[]);
    setMenuItems((menu.data ?? []) as MenuItem[]);
    setVariants((variantRows.data ?? []) as ProductVariant[]);
  }, [membership]);
  useEffect(() => { void load(); }, [load]);

  async function addProduct(e: React.FormEvent) {
    e.preventDefault(); if (!membership) return;
    const value = Number(price);
    if (!name.trim() || !Number.isFinite(value) || value < 0) { setError("تأكد من اسم المنتج والسعر."); return; }
    setBusy(true); setError(""); setNotice("");
    const { error: insertError } = await supabase.from("products").insert({ company_id: membership.companyId, name: name.trim(), description: description.trim(), price: value, currency_code: "IQD" });
    if (insertError) setError(getArabicErrorMessage(insertError));
    else { await recordAudit(membership.companyId, "إضافة منتج", "product"); setName(""); setDescription(""); setPrice(""); setNotice("تم حفظ المنتج."); await load(); }
    setBusy(false);
  }

  async function addFaq(e: React.FormEvent) {
    e.preventDefault(); if (!membership) return;
    if (!question.trim() || !answer.trim()) { setError("اكتب السؤال والجواب."); return; }
    setBusy(true); setError(""); setNotice("");
    const { error: insertError } = await supabase.from("knowledge_items").insert({ company_id: membership.companyId, item_type: "faq", title: question.trim(), content: answer.trim() });
    if (insertError) setError(getArabicErrorMessage(insertError));
    else { await recordAudit(membership.companyId, "إضافة سؤال شائع", "knowledge_item"); setQuestion(""); setAnswer(""); setNotice("تم حفظ السؤال والجواب."); await load(); }
    setBusy(false);
  }

  async function addMenuCategory(e: React.FormEvent) {
    e.preventDefault(); if (!membership || !canOperate || menuCategoryName.trim().length < 2) return;
    setBusy(true); setError(""); setNotice("");
    const { error: insertError } = await supabase.from("restaurant_menu_categories").insert({ company_id: membership.companyId, name: menuCategoryName.trim(), sort_order: menuCategories.length });
    if (insertError) setError(getArabicErrorMessage(insertError));
    else { setMenuCategoryName(""); setNotice("تمت إضافة تصنيف قائمة الطعام."); await load(); }
    setBusy(false);
  }

  async function addMenuItem(e: React.FormEvent) {
    e.preventDefault(); if (!membership || !canOperate) return;
    const value = Number(menuItemPrice);
    if (menuItemName.trim().length < 2 || !Number.isFinite(value) || value < 0) { setError("أدخل اسم الوجبة وسعراً صحيحاً."); return; }
    setBusy(true); setError(""); setNotice("");
    const { error: insertError } = await supabase.rpc("create_restaurant_menu_item", {
      p_company_id: membership.companyId, p_category_id: menuItemCategory || null,
      p_name: menuItemName.trim(), p_description: menuItemDescription.trim(), p_price: value,
      p_prep_minutes: menuPrepMinutes ? Number(menuPrepMinutes) : null,
    });
    if (insertError) setError(getArabicErrorMessage(insertError));
    else { setMenuItemName(""); setMenuItemDescription(""); setMenuItemPrice(""); setMenuPrepMinutes(""); setNotice("تمت إضافة العنصر إلى قائمة الطعام."); await load(); }
    setBusy(false);
  }

  async function toggleMenuItem(item: MenuItem) {
    if (!membership || !canManage) return;
    const { error: updateError } = await supabase.from("restaurant_menu_items").update({ is_available: !item.is_available }).eq("company_id", membership.companyId).eq("id", item.id);
    if (updateError) setError(getArabicErrorMessage(updateError));
    else {
      if (item.product_id) {
        const { error: productError } = await supabase.from("products").update({ is_active: !item.is_available }).eq("company_id", membership.companyId).eq("id", item.product_id);
        if (productError) { setError(getArabicErrorMessage(productError)); await load(); return; }
      }
      setNotice(item.is_available ? "تم إيقاف توفر العنصر ومنعه من الطلبات الجديدة." : "تم تفعيل العنصر وإتاحته للطلبات.");
      await load();
    }
  }

  async function addVariant(e: React.FormEvent) {
    e.preventDefault(); if (!membership || !canOperate || !variantProductId) return;
    const value = Number(variantPrice), stock = Number(variantStock);
    if ((!variantSize.trim() && !variantColor.trim() && !variantSku.trim()) || !Number.isFinite(value) || value < 0 || !Number.isFinite(stock) || stock < 0) {
      setError("أدخل مقاساً أو لوناً أو رمز SKU، وتأكد من السعر والمخزون."); return;
    }
    setBusy(true); setError(""); setNotice("");
    const { error: insertError } = await supabase.from("product_variants").insert({
      company_id: membership.companyId, product_id: variantProductId, sku: variantSku.trim() || null,
      size_label: variantSize.trim() || null, color_label: variantColor.trim() || null, price: value, stock_quantity: stock,
    });
    if (insertError) setError(getArabicErrorMessage(insertError));
    else { setVariantSku(""); setVariantSize(""); setVariantColor(""); setVariantPrice(""); setVariantStock("0"); setNotice("تم حفظ متغير المنتج ومخزونه المستقل."); await load(); }
    setBusy(false);
  }

  async function toggleProduct(item: Product) {
    if (!membership) return;
    const { error: updateError } = await supabase.from("products").update({ is_active: !item.is_active }).eq("company_id", membership.companyId).eq("id", item.id);
    if (updateError) setError(getArabicErrorMessage(updateError)); else { await recordAudit(membership.companyId, item.is_active ? "إيقاف منتج" : "تفعيل منتج", "product", item.id); await load(); }
  }

  const field = "w-full rounded-xl border bg-background px-3 py-3 text-sm";
  const button = "w-full rounded-xl bg-primary px-4 py-3 text-sm font-bold text-primary-foreground disabled:opacity-50";

  return (
    <Page>
      <PageHeader title="المنتجات والأسعار والأسئلة" subtitle="كتالوج واحد يتخصص تلقائياً حسب أنشطة الشركة."/>
      {error && <p role="alert" className="rounded-xl bg-destructive/10 px-3 py-2 text-xs text-destructive">{error}</p>}
      {notice && <p role="status" className="rounded-xl bg-success-soft px-3 py-2 text-xs text-success">{notice}</p>}
      {canManage && <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <SectionTitle title="إضافة منتج أو خدمة"/>
          <form onSubmit={addProduct} className="space-y-3">
            <input value={name} onChange={e => setName(e.target.value)} required placeholder="اسم المنتج أو الخدمة" className={field}/>
            <textarea value={description} onChange={e => setDescription(e.target.value)} placeholder="وصف مختصر" rows={2} className={field}/>
            <input value={price} onChange={e => setPrice(e.target.value)} required type="number" min="0" step="0.01" placeholder="السعر بالدينار العراقي" className={field}/>
            <button disabled={busy} className={button}>حفظ المنتج</button>
          </form>
        </Card>
        <Card>
          <SectionTitle title="إضافة سؤال شائع وجوابه"/>
          <form onSubmit={addFaq} className="space-y-3">
            <input value={question} onChange={e => setQuestion(e.target.value)} required placeholder="السؤال" className={field}/>
            <textarea value={answer} onChange={e => setAnswer(e.target.value)} required placeholder="الجواب المعتمد" rows={3} className={field}/>
            <button disabled={busy} className={button}>حفظ السؤال</button>
          </form>
        </Card>
      </div>}

      {hasRestaurant && <section className="space-y-4">
        <SectionTitle title="إدارة قائمة الطعام" hint="قائمة المطعم وتصنيفاتها وتوفر الوجبات"/>
        {canOperate && <div className="grid gap-4 lg:grid-cols-2">
          <Card>
            <SectionTitle title="تصنيف جديد"/>
            <form onSubmit={addMenuCategory} className="space-y-3">
              <input value={menuCategoryName} onChange={e => setMenuCategoryName(e.target.value)} required minLength={2} placeholder="مثلاً: مشويات، مقبلات، مشروبات" className={field}/>
              <button disabled={busy} className={button}>إضافة التصنيف</button>
            </form>
          </Card>
          <Card>
            <SectionTitle title="إضافة وجبة أو مشروب"/>
            <form onSubmit={addMenuItem} className="space-y-3">
              <input value={menuItemName} onChange={e => setMenuItemName(e.target.value)} required minLength={2} placeholder="اسم الوجبة أو المشروب" className={field}/>
              <select value={menuItemCategory} onChange={e => setMenuItemCategory(e.target.value)} className={field}>
                <option value="">بدون تصنيف</option>{menuCategories.map(category => <option key={category.id} value={category.id}>{category.name}</option>)}
              </select>
              <textarea value={menuItemDescription} onChange={e => setMenuItemDescription(e.target.value)} placeholder="المكونات أو الوصف" rows={2} className={field}/>
              <div className="grid grid-cols-2 gap-2">
                <input value={menuItemPrice} onChange={e => setMenuItemPrice(e.target.value)} required type="number" min="0" step="0.01" placeholder="السعر د.ع" className={field}/>
                <input value={menuPrepMinutes} onChange={e => setMenuPrepMinutes(e.target.value)} type="number" min="0" max="600" placeholder="وقت التحضير بالدقائق" className={field}/>
              </div>
              <button disabled={busy} className={button}>حفظ في قائمة الطعام</button>
            </form>
          </Card>
        </div>}
        <Card>
          <div className="mb-3 flex flex-wrap gap-2">{menuCategories.map(category => <Pill key={category.id} tone={category.is_active ? "success" : "muted"}>{category.name}</Pill>)}{!menuCategories.length && <p className="text-sm text-muted-foreground">لم تُضف تصنيفات بعد.</p>}</div>
          {menuItems.length ? <div className="divide-y">{menuItems.map(item => <div key={item.id} className="flex items-center justify-between gap-3 py-3">
            <div className="min-w-0"><p className="font-semibold">{item.name}</p><p className="text-xs text-muted-foreground">{item.description || "بدون وصف"} · {item.prep_minutes ? item.prep_minutes + " دقيقة تحضير" : "وقت التحضير غير محدد"}</p><p className="mt-1 text-sm">{Number(item.price).toLocaleString("ar-IQ")} {item.currency_code === "IQD" ? "د.ع" : "$"}</p></div>
            <div className="flex items-center gap-2"><Pill tone={item.is_available ? "success" : "muted"}>{item.is_available ? "متوفر" : "متوقف"}</Pill>{canManage && <button onClick={() => void toggleMenuItem(item)} className="text-xs font-semibold text-primary">{item.is_available ? "إيقاف" : "تفعيل"}</button>}</div>
          </div>)}</div> : <p className="py-5 text-center text-sm text-muted-foreground">قائمة الطعام فارغة حالياً.</p>}
        </Card>
      </section>}

      {hasFashion && <section className="space-y-4">
        <SectionTitle title="المقاسات والألوان ومخزون المتغيرات" hint="كل مقاس أو لون له سعر وكمية مستقلة"/>
        {canOperate && <Card>
          <form onSubmit={addVariant} className="grid gap-3 sm:grid-cols-2">
            <select value={variantProductId} onChange={e => setVariantProductId(e.target.value)} required className={field}><option value="">اختر المنتج الأساسي</option>{products.map(product => <option key={product.id} value={product.id}>{product.name}</option>)}</select>
            <input value={variantSku} onChange={e => setVariantSku(e.target.value)} placeholder="رمز SKU (اختياري)" className={field}/>
            <input value={variantSize} onChange={e => setVariantSize(e.target.value)} placeholder="المقاس: S / M / L / 42" className={field}/>
            <input value={variantColor} onChange={e => setVariantColor(e.target.value)} placeholder="اللون" className={field}/>
            <input value={variantPrice} onChange={e => setVariantPrice(e.target.value)} required type="number" min="0" step="0.01" placeholder="السعر بالدينار" className={field}/>
            <input value={variantStock} onChange={e => setVariantStock(e.target.value)} required type="number" min="0" step="0.01" placeholder="الكمية المتوفرة" className={field}/>
            <button disabled={busy || !products.length} className={button + " sm:col-span-2"}>إضافة متغير المنتج</button>
          </form>
          {!products.length && <p className="mt-2 text-xs text-muted-foreground">أضف المنتج الأساسي أولاً حتى تسجل مقاساته وألوانه.</p>}
        </Card>}
        <Card>
          {variants.length ? <div className="overflow-x-auto"><table className="w-full min-w-[520px] text-sm"><thead><tr className="border-b text-xs text-muted-foreground"><th className="px-3 py-3 text-start">المنتج</th><th className="px-3 py-3 text-start">المقاس / اللون</th><th className="px-3 py-3 text-start">السعر</th><th className="px-3 py-3 text-start">المخزون</th><th className="px-3 py-3 text-start">الحالة</th></tr></thead><tbody className="divide-y">{variants.map(variant => <tr key={variant.id}><td className="px-3 py-3">{products.find(product => product.id === variant.product_id)?.name ?? "منتج"}</td><td className="px-3 py-3">{[variant.size_label, variant.color_label, variant.sku].filter(Boolean).join(" · ")}</td><td className="px-3 py-3">{Number(variant.price).toLocaleString("ar-IQ")} د.ع</td><td className="px-3 py-3">{Number(variant.stock_quantity).toLocaleString("ar-IQ")}</td><td className="px-3 py-3"><Pill tone={variant.is_active ? "success" : "muted"}>{variant.is_active ? "فعال" : "موقوف"}</Pill></td></tr>)}</tbody></table></div> : <p className="py-5 text-center text-sm text-muted-foreground">لم تُسجل متغيرات للمنتجات بعد.</p>}
        </Card>
      </section>}

      <section>
        <SectionTitle title="المنتجات والأسعار" hint={products.length + " عنصر محفوظ"}/>
        <Card className="overflow-x-auto p-0 sm:p-0">
          {products.length ? <table className="w-full min-w-[520px] text-sm"><thead><tr className="border-b text-xs text-muted-foreground"><th className="px-4 py-3 text-start">المنتج</th><th className="px-4 py-3 text-start">السعر</th><th className="px-4 py-3 text-start">الحالة</th>{canManage && <th className="px-4 py-3 text-start">إجراء</th>}</tr></thead><tbody className="divide-y">{products.map(p => <tr key={p.id}><td className="px-4 py-3"><p className="font-semibold">{p.name}</p><p className="text-xs text-muted-foreground">{p.description}</p></td><td className="px-4 py-3">{Number(p.price).toLocaleString("ar-IQ")} {p.currency_code === "IQD" ? "د.ع" : "$"}</td><td className="px-4 py-3"><Pill tone={p.is_active ? "success" : "muted"}>{p.is_active ? "فعال" : "موقوف"}</Pill></td>{canManage && <td className="px-4 py-3"><button onClick={() => void toggleProduct(p)} className="text-xs font-semibold text-primary">{p.is_active ? "إيقاف" : "تفعيل"}</button></td>}</tr>)}</tbody></table> : <p className="p-6 text-center text-sm text-muted-foreground">لا توجد منتجات محفوظة بعد.</p>}
        </Card>
      </section>
      <section>
        <SectionTitle title="الأسئلة الشائعة" hint={faqs.length + " سؤال محفوظ"}/>
        <div className="grid gap-3 md:grid-cols-2">{faqs.map(f => <Card key={f.id}><p className="font-semibold">{f.title}</p><p className="mt-2 text-sm text-muted-foreground">{f.content}</p></Card>)}</div>
        {!faqs.length && <Card><p className="text-center text-sm text-muted-foreground">لم تضف أسئلة شائعة بعد.</p></Card>}
      </section>
    </Page>
  );
}

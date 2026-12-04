import { createFileRoute } from "@tanstack/react-router";
import { useCallback, useEffect, useState } from "react";
import { Card, Page, PageHeader, Pill, SectionTitle } from "@/components/app/ui";
import { useAuth } from "@/lib/auth";
import { supabase } from "@/lib/supabase";
import { recordAudit } from "@/lib/audit";
import { useRole } from "@/lib/role";
import { pageHead } from "@/lib/seo";

export const Route = createFileRoute("/knowledge")({
  head: () => pageHead("المنتجات والأسعار والأسئلة", "قاعدة المعرفة المحفوظة لكل شركة."),
  component: KnowledgePage,
});

type Product = { id: string; name: string; description: string; price: number; currency_code: string; is_active: boolean };
type KnowledgeItem = { id: string; item_type: string; title: string; content: string; is_active: boolean };

function KnowledgePage() {
  const { membership } = useAuth();
  const { role } = useRole();
  const canManage = role === "manager";
  const [products, setProducts] = useState<Product[]>([]);
  const [faqs, setFaqs] = useState<KnowledgeItem[]>([]);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [price, setPrice] = useState("");
  const [question, setQuestion] = useState("");
  const [answer, setAnswer] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const load = useCallback(async () => {
    if (!membership) return;
    const [p, k] = await Promise.all([
      supabase.from("products").select("id,name,description,price,currency_code,is_active").eq("company_id", membership.companyId).order("created_at", { ascending: false }),
      supabase.from("knowledge_items").select("id,item_type,title,content,is_active").eq("company_id", membership.companyId).eq("item_type","faq").order("created_at", { ascending: false }),
    ]);
    if (p.error || k.error) setError(p.error?.message ?? k.error?.message ?? "تعذر تحميل البيانات");
    else { setProducts((p.data ?? []) as Product[]); setFaqs((k.data ?? []) as KnowledgeItem[]); }
  }, [membership]);
  useEffect(() => { void load(); }, [load]);

  async function addProduct(e: React.FormEvent) {
    e.preventDefault(); if (!membership) return;
    const value = Number(price);
    if (!name.trim() || !Number.isFinite(value) || value < 0) { setError("تأكد من اسم المنتج والسعر."); return; }
    setBusy(true); setError(""); setNotice("");
    const { error: insertError } = await supabase.from("products").insert({ company_id: membership.companyId, name: name.trim(), description: description.trim(), price: value, currency_code: "IQD" });
    if (insertError) setError(insertError.message);
    else { await recordAudit(membership.companyId,"إضافة منتج","product"); setName(""); setDescription(""); setPrice(""); setNotice("تم حفظ المنتج."); await load(); }
    setBusy(false);
  }

  async function addFaq(e: React.FormEvent) {
    e.preventDefault(); if (!membership) return;
    if (!question.trim() || !answer.trim()) { setError("اكتب السؤال والجواب."); return; }
    setBusy(true); setError(""); setNotice("");
    const { error: insertError } = await supabase.from("knowledge_items").insert({ company_id: membership.companyId, item_type: "faq", title: question.trim(), content: answer.trim() });
    if (insertError) setError(insertError.message);
    else { await recordAudit(membership.companyId,"إضافة سؤال شائع","knowledge_item"); setQuestion(""); setAnswer(""); setNotice("تم حفظ السؤال والجواب."); await load(); }
    setBusy(false);
  }

  async function toggleProduct(item: Product) {
    const { error: updateError } = await supabase.from("products").update({ is_active: !item.is_active }).eq("id", item.id);
    if (updateError) setError(updateError.message); else { await recordAudit(membership!.companyId,item.is_active?"إيقاف منتج":"تفعيل منتج","product",item.id); await load(); }
  }

  return (
    <Page>
      <PageHeader title="المنتجات والأسعار والأسئلة" subtitle="كل معلومة تُحفظ داخل مساحة شركتك وتكون متاحة للفريق."/>
      {error && <p role="alert" className="rounded-xl bg-destructive/10 px-3 py-2 text-xs text-destructive">{error}</p>}
      {notice && <p role="status" className="rounded-xl bg-success-soft px-3 py-2 text-xs text-success">{notice}</p>}
      {canManage && <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <SectionTitle title="إضافة منتج أو خدمة"/>
          <form onSubmit={addProduct} className="space-y-3">
            <input value={name} onChange={e=>setName(e.target.value)} required placeholder="اسم المنتج أو الخدمة" className="w-full rounded-xl border bg-background px-3 py-3 text-sm"/>
            <textarea value={description} onChange={e=>setDescription(e.target.value)} placeholder="وصف مختصر" rows={2} className="w-full rounded-xl border bg-background px-3 py-3 text-sm"/>
            <input value={price} onChange={e=>setPrice(e.target.value)} required type="number" min="0" step="0.01" placeholder="السعر بالدينار العراقي" className="w-full rounded-xl border bg-background px-3 py-3 text-sm"/>
            <button disabled={busy} className="w-full rounded-xl bg-primary px-4 py-3 text-sm font-bold text-primary-foreground disabled:opacity-50">حفظ المنتج</button>
          </form>
        </Card>
        <Card>
          <SectionTitle title="إضافة سؤال شائع وجوابه"/>
          <form onSubmit={addFaq} className="space-y-3">
            <input value={question} onChange={e=>setQuestion(e.target.value)} required placeholder="السؤال" className="w-full rounded-xl border bg-background px-3 py-3 text-sm"/>
            <textarea value={answer} onChange={e=>setAnswer(e.target.value)} required placeholder="الجواب المعتمد" rows={3} className="w-full rounded-xl border bg-background px-3 py-3 text-sm"/>
            <button disabled={busy} className="w-full rounded-xl bg-primary px-4 py-3 text-sm font-bold text-primary-foreground disabled:opacity-50">حفظ السؤال</button>
          </form>
        </Card>
      </div>}
      <section>
        <SectionTitle title="المنتجات والأسعار" hint={products.length + " عنصر محفوظ"}/>
        <Card className="overflow-x-auto p-0 sm:p-0">
          {products.length ? <table className="w-full min-w-[520px] text-sm"><thead><tr className="border-b text-xs text-muted-foreground"><th className="px-4 py-3 text-start">المنتج</th><th className="px-4 py-3 text-start">السعر</th><th className="px-4 py-3 text-start">الحالة</th>{canManage&&<th className="px-4 py-3 text-start">إجراء</th>}</tr></thead><tbody className="divide-y">{products.map(p=><tr key={p.id}><td className="px-4 py-3"><p className="font-semibold">{p.name}</p><p className="text-xs text-muted-foreground">{p.description}</p></td><td className="px-4 py-3">{Number(p.price).toLocaleString("ar-IQ")} د.ع</td><td className="px-4 py-3"><Pill tone={p.is_active?"success":"muted"}>{p.is_active?"فعال":"موقوف"}</Pill></td>{canManage&&<td className="px-4 py-3"><button onClick={()=>void toggleProduct(p)} className="text-xs font-semibold text-primary">{p.is_active?"إيقاف":"تفعيل"}</button></td>}</tr>)}</tbody></table> : <p className="p-6 text-center text-sm text-muted-foreground">لا توجد منتجات محفوظة بعد.</p>}
        </Card>
      </section>
      <section>
        <SectionTitle title="الأسئلة الشائعة" hint={faqs.length + " سؤال محفوظ"}/>
        <div className="grid gap-3 md:grid-cols-2">{faqs.map(f=><Card key={f.id}><p className="font-semibold">{f.title}</p><p className="mt-2 text-sm text-muted-foreground">{f.content}</p></Card>)}</div>
        {!faqs.length && <Card><p className="text-center text-sm text-muted-foreground">لم تضف أسئلة شائعة بعد.</p></Card>}
      </section>
    </Page>
  );
}

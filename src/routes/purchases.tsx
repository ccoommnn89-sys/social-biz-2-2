import { createFileRoute } from "@tanstack/react-router";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Card, Page, PageHeader, Pill, SectionTitle } from "@/components/app/ui";
import { useAuth } from "@/lib/auth";
import { useRole } from "@/lib/role";
import { supabase } from "@/lib/supabase";
import { getArabicErrorMessage } from "@/lib/error-messages";
import { recordAudit } from "@/lib/audit";
import { pageHead } from "@/lib/seo";

export const Route = createFileRoute("/purchases")({
  head: () => pageHead("المشتريات", "تسجيل فواتير شراء البضاعة وتحديث المخزون وتكلفة المنتجات."),
  component: PurchasesPage,
});
type Product = { id:string; name:string; currency_code:"IQD"|"USD"; stock_quantity:number|null; average_cost:number|null };
type Variant = { id:string; product_id:string; sku:string|null; size_label:string|null; color_label:string|null; stock_quantity:number; average_cost:number|null };
type Receipt = { id:string; supplier_name:string; invoice_number:string|null; currency_code:"IQD"|"USD"; purchase_date:string; total_amount:number; notes:string|null };
type ReceiptItem = { receipt_id:string; product_id:string; variant_id:string|null; quantity:number; unit_cost:number; line_total:number };
type Line = { product_id:string; variant_id:string; quantity:string; unit_cost:string };
const emptyLine=():Line=>({product_id:"",variant_id:"",quantity:"1",unit_cost:"0"});
const money=(n:number,c:string)=>Number(n).toLocaleString("en-US",{maximumFractionDigits:2})+" "+c;

function PurchasesPage(){
 const {membership,user}=useAuth(); const {role}=useRole(); const manager=role==="manager";
 const [products,setProducts]=useState<Product[]>([]); const [variants,setVariants]=useState<Variant[]>([]);
 const [receipts,setReceipts]=useState<Receipt[]>([]); const [receiptItems,setReceiptItems]=useState<ReceiptItem[]>([]);
 const [supplier,setSupplier]=useState(""); const [invoice,setInvoice]=useState("");
 const [currency,setCurrency]=useState<"IQD"|"USD">("IQD");
 const [purchaseDate,setPurchaseDate]=useState(new Date().toISOString().slice(0,10));
 const [notes,setNotes]=useState(""); const [lines,setLines]=useState<Line[]>([emptyLine()]);
 const [loading,setLoading]=useState(true); const [busy,setBusy]=useState(false); const [error,setError]=useState(""); const [notice,setNotice]=useState("");
 const load=useCallback(async()=>{
  if(!membership||!manager){setLoading(false);return;} setLoading(true);setError("");
  const [p,v,r]=await Promise.all([
   supabase.from("products").select("id,name,currency_code,stock_quantity,average_cost").eq("company_id",membership.companyId).eq("is_active",true).order("name"),
   supabase.from("product_variants").select("id,product_id,sku,size_label,color_label,stock_quantity,average_cost").eq("company_id",membership.companyId).eq("is_active",true).order("sku"),
   supabase.from("company_purchase_receipts").select("id,supplier_name,invoice_number,currency_code,purchase_date,total_amount,notes").eq("company_id",membership.companyId).order("purchase_date",{ascending:false}).limit(100),
  ]);
  const first=p.error||v.error||r.error;if(first){setError(getArabicErrorMessage(first));setLoading(false);return;}
  setProducts((p.data??[]) as Product[]);setVariants((v.data??[]) as Variant[]);
  const rows=(r.data??[]) as Receipt[];setReceipts(rows);
  if(rows.length){const {data,error:e}=await supabase.from("company_purchase_items").select("receipt_id,product_id,variant_id,quantity,unit_cost,line_total").eq("company_id",membership.companyId).in("receipt_id",rows.map(x=>x.id));if(e)setError(getArabicErrorMessage(e));setReceiptItems((data??[]) as ReceiptItem[]);}else setReceiptItems([]);
  setLoading(false);
 },[membership,manager]);
 useEffect(()=>{void load();},[load]);
 const total=useMemo(()=>lines.reduce((s,l)=>s+(Number(l.quantity)||0)*(Number(l.unit_cost)||0),0),[lines]);
 const updateLine=(i:number,patch:Partial<Line>)=>setLines(cur=>cur.map((x,j)=>j===i?{...x,...patch}:x));
 async function submit(e:React.FormEvent){
  e.preventDefault();if(!membership||!user||!manager)return;
  const items=lines.map(l=>({product_id:l.product_id,variant_id:l.variant_id||null,quantity:Number(l.quantity),unit_cost:Number(l.unit_cost)}));
  if(supplier.trim().length<2||items.some(x=>!x.product_id||!Number.isFinite(x.quantity)||x.quantity<=0||!Number.isFinite(x.unit_cost)||x.unit_cost<0||products.find(p=>p.id===x.product_id)?.currency_code!==currency||(x.variant_id&&!variants.some(v=>v.id===x.variant_id&&v.product_id===x.product_id)))){
   setError("تحقق من اسم المجهز والمنتجات والكميات والتكاليف وعملة الشراء.");return;
  }
  setBusy(true);setError("");setNotice("");
  const {data,error:rpcError}=await supabase.rpc("record_company_purchase",{p_company_id:membership.companyId,p_supplier_name:supplier.trim(),p_invoice_number:invoice.trim()||null,p_currency_code:currency,p_purchase_date:purchaseDate,p_notes:notes.trim()||null,p_items:items});
  if(rpcError)setError(getArabicErrorMessage(rpcError));else{
   await recordAudit(membership.companyId,"تسجيل فاتورة مشتريات","purchase_receipt",data,{supplier_name:supplier.trim(),currency_code:currency,total_amount:total});
   setSupplier("");setInvoice("");setNotes("");setLines([emptyLine()]);
   setNotice("تم تسجيل فاتورة الشراء وتحديث المخزون ومتوسط تكلفة المنتج.");await load();
  }
  setBusy(false);
 }
 if(!manager)return <Page><PageHeader title="المشتريات" subtitle="هذه الصفحة متاحة لمدير الشركة فقط."/></Page>;
 return <Page>
  <PageHeader title="المشتريات" subtitle="سجّل فواتير شراء البضاعة؛ تُحدّث الكميات ومتوسط التكلفة تلقائياً."/>
  {error&&<p role="alert" className="rounded-xl bg-destructive/10 p-3 text-sm text-destructive">{error}</p>}
  {notice&&<p role="status" className="rounded-xl bg-success-soft p-3 text-sm text-success">{notice}</p>}
  <Card><SectionTitle title="فاتورة شراء جديدة" hint="تُحفظ الفاتورة والكميات والتكلفة بعملية واحدة"/>
   <form onSubmit={submit} className="grid gap-3 sm:grid-cols-2">
    <input required minLength={2} maxLength={160} value={supplier} onChange={e=>setSupplier(e.target.value)} placeholder="اسم المجهّز أو المورد" className="w-full rounded-xl border bg-background px-3 py-3 text-sm"/>
    <input maxLength={100} value={invoice} onChange={e=>setInvoice(e.target.value)} placeholder="رقم الفاتورة (اختياري)" className="w-full rounded-xl border bg-background px-3 py-3 text-sm"/>
    <select value={currency} onChange={e=>setCurrency(e.target.value as "IQD"|"USD")} className="w-full rounded-xl border bg-background px-3 py-3 text-sm"><option value="IQD">دينار عراقي IQD</option><option value="USD">دولار USD</option></select>
    <label className="text-xs text-muted-foreground">تاريخ الشراء<input required type="date" value={purchaseDate} onChange={e=>setPurchaseDate(e.target.value)} className="mt-1 w-full rounded-xl border bg-background px-3 py-3 text-sm"/></label>
    <textarea maxLength={1000} value={notes} onChange={e=>setNotes(e.target.value)} placeholder="ملاحظات الفاتورة" rows={2} className="w-full rounded-xl border bg-background px-3 py-3 text-sm sm:col-span-2"/>
    <div className="space-y-3 sm:col-span-2">
     <div className="flex items-center justify-between gap-2"><strong className="text-sm">أصناف الفاتورة</strong><button type="button" onClick={()=>setLines(cur=>[...cur,emptyLine()])} className="rounded-lg border px-3 py-2 text-xs font-semibold">＋ إضافة صنف</button></div>
     {lines.map((line,index)=>{const product=products.find(p=>p.id===line.product_id);const choices=variants.filter(v=>v.product_id===line.product_id);return <div key={index} className="grid gap-2 rounded-xl border p-3 sm:grid-cols-2">
      <select required value={line.product_id} onChange={e=>updateLine(index,{product_id:e.target.value,variant_id:""})} className="w-full rounded-xl border bg-background px-3 py-3 text-sm"><option value="">اختر المنتج</option>{products.filter(p=>p.currency_code===currency).map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select>
      {choices.length?<select value={line.variant_id} onChange={e=>updateLine(index,{variant_id:e.target.value})} className="w-full rounded-xl border bg-background px-3 py-3 text-sm"><option value="">شراء المنتج العام</option>{choices.map(v=><option key={v.id} value={v.id}>{[v.size_label,v.color_label,v.sku].filter(Boolean).join(" / ")||"متغير"} · متوفر {v.stock_quantity}</option>)}</select>:<div className="rounded-xl bg-muted/50 px-3 py-3 text-xs text-muted-foreground">شراء على مستوى المنتج</div>}
      <input required type="number" min="0.001" step="0.001" value={line.quantity} onChange={e=>updateLine(index,{quantity:e.target.value})} placeholder="الكمية" className="w-full rounded-xl border bg-background px-3 py-3 text-sm"/>
      <input required type="number" min="0" step="0.0001" value={line.unit_cost} onChange={e=>updateLine(index,{unit_cost:e.target.value})} placeholder="تكلفة الوحدة" className="w-full rounded-xl border bg-background px-3 py-3 text-sm"/>
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs sm:col-span-2"><span className="text-muted-foreground">المتوفر: {line.variant_id?(choices.find(v=>v.id===line.variant_id)?.stock_quantity??0):(product?.stock_quantity??"غير محدد")}</span><strong>{money((Number(line.quantity)||0)*(Number(line.unit_cost)||0),currency)}</strong>{lines.length>1&&<button type="button" onClick={()=>setLines(cur=>cur.filter((_,i)=>i!==index))} className="text-destructive">حذف الصنف</button>}</div>
     </div>})}
    </div>
    <div className="flex items-center justify-between rounded-xl bg-primary/5 p-3 sm:col-span-2"><span className="text-sm font-semibold">إجمالي الفاتورة</span><strong className="text-lg">{money(total,currency)}</strong></div>
    <button disabled={busy||loading||!products.length} className="rounded-xl bg-primary px-5 py-3 text-sm font-bold text-primary-foreground disabled:opacity-50 sm:col-span-2">{busy?"جارٍ الحفظ...":"تسجيل فاتورة الشراء وتحديث المخزون"}</button>
   </form>
   {!loading&&!products.length&&<p className="mt-3 text-xs text-warning">لا توجد منتجات فعّالة. أضف المنتجات أولاً من كتالوج المنتجات.</p>}
  </Card>
  <Card><SectionTitle title="سجل فواتير المشتريات" hint={loading?"جارٍ التحميل":receipts.length+" فاتورة محفوظة"}/>
   {loading?<p className="text-sm text-muted-foreground">جارٍ تحميل المشتريات...</p>:!receipts.length?<p className="py-5 text-center text-sm text-muted-foreground">لا توجد فواتير شراء مسجلة بعد.</p>:<div className="space-y-2">{receipts.map(receipt=>{const items=receiptItems.filter(x=>x.receipt_id===receipt.id);return <div key={receipt.id} className="rounded-xl border p-3">
    <div className="flex flex-wrap items-start justify-between gap-2"><div><p className="text-sm font-bold">{receipt.supplier_name}</p><p className="mt-1 text-xs text-muted-foreground">{receipt.invoice_number?"فاتورة "+receipt.invoice_number+" · ":""}{receipt.purchase_date} · {items.length} أصناف</p></div><Pill tone="success">مسجلة</Pill></div>
    <p className="mt-2 text-sm font-extrabold">{money(Number(receipt.total_amount),receipt.currency_code)}</p>{receipt.notes&&<p className="mt-1 text-xs text-muted-foreground">{receipt.notes}</p>}
    <div className="mt-2 space-y-1">{items.map((item,i)=>{const product=products.find(p=>p.id===item.product_id);const variant=variants.find(v=>v.id===item.variant_id);return <p key={i} className="text-xs text-muted-foreground">{product?.name??"منتج"}{variant?" · "+[variant.size_label,variant.color_label,variant.sku].filter(Boolean).join(" / "):""} — {item.quantity} × {money(Number(item.unit_cost),receipt.currency_code)}</p>})}</div>
   </div>})}</div>}
  </Card>
 </Page>;
}

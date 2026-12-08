import { createFileRoute } from "@tanstack/react-router";
import { useCallback,useEffect,useState } from "react";
import { Card,Page,PageHeader } from "@/components/app/ui";
import { useAuth } from "@/lib/auth";
import { useRole } from "@/lib/role";
import { supabase } from "@/lib/supabase";
import { getArabicErrorMessage } from "@/lib/error-messages";
import { pageHead } from "@/lib/seo";

export const Route=createFileRoute("/employee-account")({head:()=>pageHead("حساب الموظف","كشف الراتب والمكافآت والعقوبات وطلبات السلف."),component:EmployeeAccountPage});
type Account={display_name:string;username:string;branch_name:string;monthly_salary:number;currency_code:string;role:string};
type FinancialRecord={id:string;record_type:"salary"|"penalty"|"reward";title:string;amount:number;currency_code:string;period_month:string|null;paid_at:string|null;notes:string|null;created_at:string};
type Loan={id:string;amount:number;currency_code:string;reason:string;requested_installments:number;status:string;manager_note:string|null;created_at:string};
const input="min-w-0 rounded-xl border bg-background px-3 py-3 text-sm";
const money=(n:number,c:string)=>`${Number(n||0).toLocaleString("en-US")} ${c==="USD"?"USD":"د.ع"}`;
const statusLabel:Record<string,string>={pending:"قيد المراجعة",approved:"موافق عليها",rejected:"مرفوضة",paid_back:"تم التسديد"};
function EmployeeAccountPage(){
 const {membership,user}=useAuth();const {role}=useRole();
 const [account,setAccount]=useState<Account|null>(null);const [records,setRecords]=useState<FinancialRecord[]>([]);const [loans,setLoans]=useState<Loan[]>([]);
 const [loading,setLoading]=useState(true);const [error,setError]=useState("");const [notice,setNotice]=useState("");const [busy,setBusy]=useState(false);
 const [amount,setAmount]=useState("");const [currency,setCurrency]=useState("IQD");const [reason,setReason]=useState("");const [installments,setInstallments]=useState("1");
 const load=useCallback(async()=>{
  if(!membership||!user){setLoading(false);return;}
  setLoading(true);setError("");
  const [{data:profile,error:profileError},{data:memberData,error:memberError},{data:salary,error:salaryError}]=await Promise.all([
   supabase.from("profiles").select("display_name,username").eq("id",user.id).maybeSingle(),
   supabase.from("company_members").select("branch_id,role").eq("company_id",membership.companyId).eq("user_id",user.id).maybeSingle(),
   supabase.from("employee_account_salary").select("monthly_salary,currency_code").eq("company_id",membership.companyId).eq("employee_user_id",user.id).maybeSingle()
  ]);
  if(profileError||memberError||salaryError){setError(getArabicErrorMessage(profileError||memberError||salaryError));setLoading(false);return;}
  let branchName="—";
  if(memberData?.branch_id){const {data:branch,error:branchError}=await supabase.from("company_branches").select("name").eq("company_id",membership.companyId).eq("id",memberData.branch_id).maybeSingle();if(branchError)setError(getArabicErrorMessage(branchError));branchName=branch?.name||"—";}
  setAccount(profile&&memberData?{display_name:profile.display_name||"الموظف",username:profile.username||"",branch_name:branchName,monthly_salary:Number(salary?.monthly_salary||0),currency_code:salary?.currency_code||"IQD",role:memberData.role}:null);
  const [{data:financial,error:financialError},{data:loanRows,error:loanError}]=await Promise.all([
   supabase.from("employee_financial_records").select("id,record_type,title,amount,currency_code,period_month,paid_at,notes,created_at").eq("company_id",membership.companyId).eq("employee_user_id",user.id).order("created_at",{ascending:false}),
   supabase.from("employee_loan_requests").select("id,amount,currency_code,reason,requested_installments,status,manager_note,created_at").eq("company_id",membership.companyId).eq("employee_user_id",user.id).order("created_at",{ascending:false})
  ]);
  if(financialError||loanError)setError(getArabicErrorMessage(financialError||loanError));
  setRecords((financial??[]) as FinancialRecord[]);setLoans((loanRows??[]) as Loan[]);setLoading(false);
 },[membership,user]);
 useEffect(()=>{void load()},[load]);
 async function submitLoan(e:React.FormEvent){
  e.preventDefault();if(!membership||!user)return;
  const branchResult=await supabase.from("company_members").select("branch_id").eq("company_id",membership.companyId).eq("user_id",user.id).single();
  if(branchResult.error){setError(getArabicErrorMessage(branchResult.error));return;}
  setBusy(true);setError("");setNotice("");
  const {error:insertError}=await supabase.from("employee_loan_requests").insert({company_id:membership.companyId,branch_id:branchResult.data.branch_id,employee_user_id:user.id,amount:Number(amount),currency_code:currency,reason:reason.trim(),requested_installments:Number(installments),status:"pending"});
  if(insertError)setError(getArabicErrorMessage(insertError));else{setNotice("تم إرسال طلب السلفة إلى المدير الرئيسي.");setAmount("");setReason("");setInstallments("1");await load();}
  setBusy(false);
 }
 if(role!=="agent"&&role!=="supervisor")return <Page><PageHeader title="حساب الموظف" subtitle="هذه الصفحة مخصصة لحسابات الموظفين والمشرفين."/><Card>لا تتوفر هذه الصفحة لهذا الحساب.</Card></Page>;
 return <Page>
  <PageHeader title="حساب الموظف" subtitle="كشف الراتب والمكافآت والعقوبات وطلبات السلف."/>
  {error&&<p role="alert" className="rounded-xl bg-destructive/10 p-3 text-sm text-destructive">{error}</p>}
  {notice&&<p role="status" className="rounded-xl bg-success-soft p-3 text-sm text-success">{notice}</p>}
  {loading?<Card><p className="text-sm text-muted-foreground">جارٍ تحميل الحساب...</p></Card>:<>
   <Card>
    <div className="flex items-center gap-3"><div className="grid size-14 place-items-center rounded-2xl bg-primary/10 text-xl font-black text-primary">{(account?.display_name||"م").slice(0,1)}</div><div className="min-w-0"><p className="text-lg font-extrabold">{account?.display_name||"حساب الموظف"}</p><p className="mt-1 text-xs text-muted-foreground">@{account?.username||"—"} · {account?.branch_name||"—"}</p></div></div>
    <div className="mt-4 rounded-2xl bg-primary/5 p-4"><p className="text-xs text-muted-foreground">الراتب الشهري المسجل</p><p className="mt-1 text-2xl font-black tabular-nums">{money(Number(account?.monthly_salary||0),account?.currency_code||"IQD")}</p><p className="mt-2 text-[11px] text-muted-foreground">هذا الحساب يعرض الأمور المالية والوظيفية فقط، ولا يعرض معلوماتك الشخصية أو ملفك الإداري.</p></div>
   </Card>
   <Card>
    <div className="flex items-center justify-between gap-2"><div><h2 className="font-bold">كشف الراتب</h2><p className="mt-1 text-xs text-muted-foreground">الرواتب المسجلة والمدفوعة من الإدارة.</p></div><span className="rounded-full bg-secondary px-3 py-1 text-xs">{records.filter(r=>r.record_type==="salary").length} سجل</span></div>
    {records.filter(r=>r.record_type==="salary").length===0?<p className="mt-4 rounded-xl bg-muted/40 p-4 text-center text-xs text-muted-foreground">لا توجد رواتب مسجلة حتى الآن.</p>:<div className="mt-3 divide-y">{records.filter(r=>r.record_type==="salary").map(r=><div key={r.id} className="flex items-center justify-between gap-3 py-3"><div><p className="text-sm font-semibold">{r.title}</p><p className="mt-1 text-[11px] text-muted-foreground">{r.period_month?new Date(r.period_month).toLocaleDateString("ar-IQ",{month:"long",year:"numeric"}):r.paid_at||new Date(r.created_at).toLocaleDateString("ar-IQ")}</p>{r.notes&&<p className="mt-1 text-xs text-muted-foreground">{r.notes}</p>}</div><p className="shrink-0 font-bold tabular-nums">{money(Number(r.amount),r.currency_code)}</p></div>)}</div>}
   </Card>
   <div className="grid gap-3 sm:grid-cols-2">
    {(["penalty","reward"] as const).map(kind=><Card key={kind}><h2 className="font-bold">{kind==="penalty"?"العقوبات":"المكافآت"}</h2><div className="mt-3 space-y-3">{records.filter(r=>r.record_type===kind).length===0?<p className="text-xs text-muted-foreground">لا توجد سجلات حالياً.</p>:records.filter(r=>r.record_type===kind).map(r=><div key={r.id} className="rounded-xl bg-muted/40 p-3"><div className="flex justify-between gap-2"><p className="text-sm font-semibold">{r.title}</p><b className="shrink-0 text-sm">{money(Number(r.amount),r.currency_code)}</b></div>{r.notes&&<p className="mt-2 text-xs text-muted-foreground">{r.notes}</p>}<p className="mt-2 text-[10px] text-muted-foreground">{new Date(r.created_at).toLocaleDateString("ar-IQ")}</p></div>)}</div></Card>)}
   </div>
   <Card>
    <h2 className="font-bold">طلب سلفة</h2><p className="mt-1 text-xs text-muted-foreground">أرسل طلبك إلى المدير الرئيسي، وستظهر لك حالة الموافقة هنا.</p>
    <form onSubmit={e=>void submitLoan(e)} className="mt-4 grid gap-3 sm:grid-cols-2">
     <label className="grid gap-1.5 text-xs font-semibold">مبلغ السلفة<input required type="number" min="1" step="1" value={amount} onChange={e=>setAmount(e.target.value)} className={input} placeholder="المبلغ المطلوب"/></label>
     <label className="grid gap-1.5 text-xs font-semibold">العملة<select value={currency} onChange={e=>setCurrency(e.target.value)} className={input}><option value="IQD">دينار عراقي</option><option value="USD">دولار</option></select></label>
     <label className="grid gap-1.5 text-xs font-semibold">عدد أشهر التسديد<select value={installments} onChange={e=>setInstallments(e.target.value)} className={input}>{Array.from({length:36},(_,i)=>i+1).map(n=><option key={n} value={n}>{n} شهر</option>)}</select></label>
     <label className="grid gap-1.5 text-xs font-semibold sm:col-span-2">سبب طلب السلفة<textarea required minLength={5} maxLength={500} rows={3} value={reason} onChange={e=>setReason(e.target.value)} className={input} placeholder="اكتب سبب طلب السلفة..."/></label>
     <button disabled={busy} className="rounded-xl bg-primary px-4 py-3 text-sm font-bold text-primary-foreground disabled:opacity-50 sm:col-span-2">{busy?"جارٍ إرسال الطلب...":"إرسال طلب السلفة"}</button>
    </form>
    {loans.length>0&&<div className="mt-5 border-t pt-4"><h3 className="text-sm font-bold">طلبات السلف السابقة</h3><div className="mt-2 space-y-2">{loans.map(l=><div key={l.id} className="rounded-xl border p-3"><div className="flex flex-wrap items-center justify-between gap-2"><b className="text-sm">{money(Number(l.amount),l.currency_code)}</b><span className="rounded-full bg-secondary px-2.5 py-1 text-[11px]">{statusLabel[l.status]||l.status}</span></div><p className="mt-1 text-xs text-muted-foreground">{l.reason}</p><p className="mt-1 text-[11px] text-muted-foreground">التسديد على {l.requested_installments} شهر · {new Date(l.created_at).toLocaleDateString("ar-IQ")}</p>{l.manager_note&&<p className="mt-2 rounded-lg bg-muted/50 p-2 text-xs">ملاحظة الإدارة: {l.manager_note}</p>}</div>)}</div></div>}
   </Card>
  </>}
 </Page>;
}

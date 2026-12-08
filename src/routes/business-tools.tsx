import { createFileRoute } from "@tanstack/react-router";
import { getArabicErrorMessage } from "@/lib/error-messages";
import { useCallback, useEffect, useState } from "react";
import { Card, Page, PageHeader, Pill, SectionTitle } from "@/components/app/ui";
import { useAuth } from "@/lib/auth";
import { useRole } from "@/lib/role";
import { supabase } from "@/lib/supabase";
import { pageHead } from "@/lib/seo";

export const Route = createFileRoute("/business-tools")({
  head: () => pageHead("أدوات إدارة الأعمال", "المخزون والمواعيد وأوامر العمل والعقارات والدورات والتقارير."),
  component: BusinessToolsPage,
});

type Product = { id: string; name: string; stock_quantity: number; low_stock_threshold: number; price: number; currency_code: string };
type Member = { user_id: string; display_name: string };
type Competitor = { id: string; name: string; category: string | null };
type Observation = { id: string; competitor_id: string; title: string; details: string | null; observation_type: string; observed_at: string };
type Commission = { id: string; user_id: string; basis_amount: number; rate_percent: number; commission_amount: number; currency_code: string; status: string; created_at: string };
type Decision = { id: string; title: string; rationale: string | null; priority: string; status: string; created_at: string };
type Metric = { id: string; platform: string; page_name: string; measured_on: string; followers: number; reach: number; engagement: number; messages: number; ad_spend: number; currency_code: string };
type AdCampaign = { id: string; branch_id: string; campaign_name: string; platform: string; objective: string; status: string; budget_amount: number; spend_amount: number; currency_code: string; start_date: string | null; end_date: string | null; messages: number; leads: number; attributed_orders: number; attributed_revenue: number; attribution_method: string; notes: string; created_at: string };
type Expense = { id: string; title: string; amount: number; currency_code: string; frequency: string; next_due_date: string };
type Appointment = { id: string; title: string; customer_name: string; customer_phone: string | null; details: string; starts_at: string; ends_at: string; status: string; assigned_to: string | null };
type ServiceJob = { id: string; job_number: number; customer_name: string; customer_phone: string | null; title: string; details: string; status: string; priority: string; estimated_cost: number; final_cost: number | null; currency_code: string; due_at: string | null; assigned_to: string | null };
type PropertyListing = { id: string; listing_number: number; title: string; property_type: string; listing_type: string; address: string; area_m2: number | null; bedrooms: number | null; price: number; currency_code: string; status: string; details: string };
type Course = { id: string; title: string; description: string; trainer_name: string | null; starts_on: string | null; ends_on: string | null; fee: number; currency_code: string; capacity: number | null; status: string };
type Enrollment = { id: string; course_id: string; student_name: string; phone: string | null; status: string; paid_amount: number };
type HotelBooking = { id: string; booking_number: number; guest_name: string; guest_phone: string | null; room_label: string; check_in: string; check_out: string; guest_count: number; nightly_rate: number; currency_code: string; status: string; notes: string };
type GymMembership = { id: string; membership_number: number; member_name: string; phone: string | null; plan_name: string; starts_on: string; ends_on: string; fee: number; paid_amount: number; currency_code: string; status: string; notes: string };

function BusinessToolsPage() {
  const { membership, user } = useAuth();
  const { role } = useRole();
  const manager = role === "manager";
  const canOperate = manager || role === "supervisor";
  const [products,setProducts] = useState<Product[]>([]);
  const [members,setMembers] = useState<Member[]>([]);
  const [competitors,setCompetitors] = useState<Competitor[]>([]);
  const [observations,setObservations] = useState<Observation[]>([]);
  const [commissions,setCommissions] = useState<Commission[]>([]);
  const [decisions,setDecisions] = useState<Decision[]>([]);
  const [metrics,setMetrics] = useState<Metric[]>([]);
  const [campaigns,setCampaigns] = useState<AdCampaign[]>([]);
  const [campaignBranchId,setCampaignBranchId] = useState<string | null>(null);
  const [expenses,setExpenses] = useState<Expense[]>([]);
  const [appointments,setAppointments] = useState<Appointment[]>([]);
  const [serviceJobs,setServiceJobs] = useState<ServiceJob[]>([]);
  const [properties,setProperties] = useState<PropertyListing[]>([]);
  const [courses,setCourses] = useState<Course[]>([]);
  const [enrollments,setEnrollments] = useState<Enrollment[]>([]);
  const [hotelBookings,setHotelBookings] = useState<HotelBooking[]>([]);
  const [gymMemberships,setGymMemberships] = useState<GymMembership[]>([]);
  const [inventoryEnabled,setInventoryEnabled] = useState(false);
  const [propertyEnabled,setPropertyEnabled] = useState(false);
  const [courseEnabled,setCourseEnabled] = useState(false);
  const [hotelEnabled,setHotelEnabled] = useState(false);
  const [gymEnabled,setGymEnabled] = useState(false);
  const [hotelGuest,setHotelGuest] = useState("");
  const [hotelPhone,setHotelPhone] = useState("");
  const [hotelRoom,setHotelRoom] = useState("");
  const [hotelCheckIn,setHotelCheckIn] = useState("");
  const [hotelCheckOut,setHotelCheckOut] = useState("");
  const [hotelGuests,setHotelGuests] = useState("1");
  const [hotelRate,setHotelRate] = useState("0");
  const [hotelNotes,setHotelNotes] = useState("");
  const [gymName,setGymName] = useState("");
  const [gymPhone,setGymPhone] = useState("");
  const [gymPlan,setGymPlan] = useState("");
  const [gymStart,setGymStart] = useState("");
  const [gymEnd,setGymEnd] = useState("");
  const [gymFee,setGymFee] = useState("0");
  const [gymPaid,setGymPaid] = useState("0");
  const [gymNotes,setGymNotes] = useState("");
  const [propertyTitle,setPropertyTitle] = useState("");
  const [propertyType,setPropertyType] = useState("apartment");
  const [listingType,setListingType] = useState("sale");
  const [propertyAddress,setPropertyAddress] = useState("");
  const [propertyArea,setPropertyArea] = useState("");
  const [propertyBedrooms,setPropertyBedrooms] = useState("");
  const [propertyPrice,setPropertyPrice] = useState("");
  const [propertyDetails,setPropertyDetails] = useState("");
  const [courseTitle,setCourseTitle] = useState("");
  const [courseDescription,setCourseDescription] = useState("");
  const [courseTrainer,setCourseTrainer] = useState("");
  const [courseStart,setCourseStart] = useState("");
  const [courseEnd,setCourseEnd] = useState("");
  const [courseFee,setCourseFee] = useState("0");
  const [courseCapacity,setCourseCapacity] = useState("");
  const [enrollCourse,setEnrollCourse] = useState("");
  const [studentName,setStudentName] = useState("");
  const [studentPhone,setStudentPhone] = useState("");
  const [jobsEnabled,setJobsEnabled] = useState(false);
  const [jobCustomer,setJobCustomer] = useState("");
  const [jobPhone,setJobPhone] = useState("");
  const [jobTitle,setJobTitle] = useState("");
  const [jobDetails,setJobDetails] = useState("");
  const [jobPriority,setJobPriority] = useState("normal");
  const [jobEstimate,setJobEstimate] = useState("0");
  const [jobDueAt,setJobDueAt] = useState("");
  const [jobAssignee,setJobAssignee] = useState("");
  const [appointmentEnabled,setAppointmentEnabled] = useState(false);
  const [appointmentTitle,setAppointmentTitle] = useState("");
  const [appointmentCustomer,setAppointmentCustomer] = useState("");
  const [appointmentPhone,setAppointmentPhone] = useState("");
  const [appointmentDetails,setAppointmentDetails] = useState("");
  const [appointmentStart,setAppointmentStart] = useState("");
  const [appointmentEnd,setAppointmentEnd] = useState("");
  const [appointmentAssignee,setAppointmentAssignee] = useState("");
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState("");
  const [notice,setNotice] = useState("");
  const [productId,setProductId] = useState("");
  const [stockDelta,setStockDelta] = useState("");
  const [stockReason,setStockReason] = useState("");
  const [memberId,setMemberId] = useState("");
  const [commissionRate,setCommissionRate] = useState("5");
  const [commissionBasis,setCommissionBasis] = useState("");
  const [commissionCurrency,setCommissionCurrency] = useState("IQD");
  const [competitorName,setCompetitorName] = useState("");
  const [competitorCategory,setCompetitorCategory] = useState("");
  const [competitorUrl,setCompetitorUrl] = useState("");
  const [observationCompetitor,setObservationCompetitor] = useState("");
  const [observationTitle,setObservationTitle] = useState("");
  const [observationDetails,setObservationDetails] = useState("");
  const [observationType,setObservationType] = useState("offer");
  const [pageName,setPageName] = useState("");
  const [platform,setPlatform] = useState("facebook");
  const [followers,setFollowers] = useState("0");
  const [reach,setReach] = useState("0");
  const [engagement,setEngagement] = useState("0");
  const [messages,setMessages] = useState("0");
  const [adSpend,setAdSpend] = useState("0");
  const [campaignName,setCampaignName] = useState("");
  const [campaignPlatform,setCampaignPlatform] = useState("facebook");
  const [campaignObjective,setCampaignObjective] = useState("messages");
  const [campaignStatus,setCampaignStatus] = useState("active");
  const [campaignBudget,setCampaignBudget] = useState("0");
  const [campaignSpend,setCampaignSpend] = useState("0");
  const [campaignMessages,setCampaignMessages] = useState("0");
  const [campaignLeads,setCampaignLeads] = useState("0");
  const [campaignOrders,setCampaignOrders] = useState("0");
  const [campaignRevenue,setCampaignRevenue] = useState("0");
  const [campaignStart,setCampaignStart] = useState("");
  const [campaignEnd,setCampaignEnd] = useState("");
  const [campaignNotes,setCampaignNotes] = useState("");
  const [expenseTitle,setExpenseTitle] = useState("");
  const [expenseAmount,setExpenseAmount] = useState("");
  const [expenseFrequency,setExpenseFrequency] = useState("monthly");
  const [expenseDate,setExpenseDate] = useState(new Date().toISOString().slice(0,10));
  const [decisionTitle,setDecisionTitle] = useState("");
  const [decisionRationale,setDecisionRationale] = useState("");
  const [decisionPriority,setDecisionPriority] = useState("normal");

  const load = useCallback(async () => {
    if (!membership) return;
    const companyId = membership.companyId;
    const [p,m,c,ob,co,d,pm,campaignRows,re,ap,jobs,units,propertyRows,courseRows,enrollmentRows,hotelRows,gymRows] = await Promise.all([
      supabase.from("products").select("id,name,stock_quantity,low_stock_threshold,price,currency_code").eq("company_id",companyId).order("name"),
      supabase.from("company_members").select("user_id,branch_id").eq("company_id",companyId),
      supabase.from("competitor_profiles").select("id,name,category").eq("company_id",companyId).order("created_at",{ascending:false}),
      supabase.from("competitor_observations").select("id,competitor_id,title,details,observation_type,observed_at").eq("company_id",companyId).order("observed_at",{ascending:false}).limit(30),
      supabase.from("employee_commissions").select("id,user_id,basis_amount,rate_percent,commission_amount,currency_code,status,created_at").eq("company_id",companyId).order("created_at",{ascending:false}).limit(30),
      supabase.from("manager_decision_items").select("id,title,rationale,priority,status,created_at").eq("company_id",companyId).order("created_at",{ascending:false}).limit(30),
      supabase.from("page_performance_snapshots").select("id,platform,page_name,measured_on,followers,reach,engagement,messages,ad_spend,currency_code").eq("company_id",companyId).order("measured_on",{ascending:false}).limit(20),
      canOperate ? supabase.from("company_ad_campaigns").select("id,branch_id,campaign_name,platform,objective,status,budget_amount,spend_amount,currency_code,start_date,end_date,messages,leads,attributed_orders,attributed_revenue,attribution_method,notes,created_at").eq("company_id",companyId).order("created_at",{ascending:false}).limit(50) : Promise.resolve({data:[],error:null}),
      manager ? supabase.from("recurring_company_expenses").select("id,title,amount,currency_code,frequency,next_due_date").eq("company_id",companyId).eq("is_active",true).order("next_due_date") : Promise.resolve({data:[],error:null}),
      supabase.from("company_appointments").select("id,title,customer_name,customer_phone,details,starts_at,ends_at,status,assigned_to").eq("company_id",companyId).order("starts_at",{ascending:true}).limit(100),
      supabase.from("company_service_jobs").select("id,job_number,customer_name,customer_phone,title,details,status,priority,estimated_cost,final_cost,currency_code,due_at,assigned_to").eq("company_id",companyId).order("created_at",{ascending:false}).limit(100),
      supabase.from("company_business_units").select("category_code").eq("company_id",companyId),
      supabase.from("company_properties").select("id,listing_number,title,property_type,listing_type,address,area_m2,bedrooms,price,currency_code,status,details").eq("company_id",companyId).order("created_at",{ascending:false}).limit(100),
      supabase.from("company_courses").select("id,title,description,trainer_name,starts_on,ends_on,fee,currency_code,capacity,status").eq("company_id",companyId).order("created_at",{ascending:false}).limit(100),
      supabase.from("company_course_enrollments").select("id,course_id,student_name,phone,status,paid_amount").eq("company_id",companyId).order("created_at",{ascending:false}).limit(200),
      supabase.from("company_hotel_bookings").select("id,booking_number,guest_name,guest_phone,room_label,check_in,check_out,guest_count,nightly_rate,currency_code,status,notes").eq("company_id",companyId).order("check_in",{ascending:true}).limit(150),
      supabase.from("company_gym_memberships").select("id,membership_number,member_name,phone,plan_name,starts_on,ends_on,fee,paid_amount,currency_code,status,notes").eq("company_id",companyId).order("ends_on",{ascending:true}).limit(200),
    ]);
    const firstError = p.error || m.error || c.error || ob.error || co.error || d.error || pm.error || campaignRows.error || re.error || ap.error || jobs.error || units.error || propertyRows.error || courseRows.error || enrollmentRows.error || hotelRows.error || gymRows.error;
    if (firstError) { setError(getArabicErrorMessage(firstError)); return; }
    setProducts((p.data ?? []) as Product[]);
    setCompetitors((c.data ?? []) as Competitor[]);
    setObservations((ob.data ?? []) as Observation[]);
    setCommissions((co.data ?? []) as Commission[]);
    setDecisions((d.data ?? []) as Decision[]);
    setMetrics((pm.data ?? []) as Metric[]);
    setCampaigns((campaignRows.data ?? []) as AdCampaign[]);
    const ownMembership = (m.data ?? []).find((row:any)=>row.user_id===user?.id);
    let resolvedCampaignBranch = ownMembership?.branch_id ?? null;
    if(manager && !resolvedCampaignBranch){
      const {data:defaultBranch}=await supabase.from("company_branches").select("id").eq("company_id",companyId).eq("is_default",true).maybeSingle();
      resolvedCampaignBranch=defaultBranch?.id ?? null;
    }
    setCampaignBranchId(resolvedCampaignBranch);
    setExpenses((re.data ?? []) as Expense[]);
    setAppointments((ap.data ?? []) as Appointment[]);
    setServiceJobs((jobs.data ?? []) as ServiceJob[]);
    setProperties((propertyRows.data ?? []) as PropertyListing[]);
    setCourses((courseRows.data ?? []) as Course[]);
    setEnrollments((enrollmentRows.data ?? []) as Enrollment[]);
    setHotelBookings((hotelRows.data ?? []) as HotelBooking[]);
    setGymMemberships((gymRows.data ?? []) as GymMembership[]);
    const categories = new Set((units.data ?? []).map((unit) => unit.category_code));
    setInventoryEnabled(["food_restaurants","grocery_retail","fashion","electronics","home_furniture","ecommerce_wholesale"].some((code) => categories.has(code)));
    setAppointmentEnabled(["food_restaurants","beauty","healthcare","education","sports_entertainment","hospitality_tourism","automotive","daily_services","real_estate","professional_services"].some((code) => categories.has(code)));
    setJobsEnabled(["automotive","electronics","daily_services","construction","professional_services","real_estate","home_furniture"].some((code) => categories.has(code)));
    setPropertyEnabled((units.data ?? []).some((unit) => unit.category_code==="real_estate"));
    setCourseEnabled((units.data ?? []).some((unit) => unit.category_code==="education"));
    setHotelEnabled((units.data ?? []).some((unit) => unit.category_code==="hospitality_tourism"));
    setGymEnabled((units.data ?? []).some((unit) => unit.category_code==="sports_entertainment"));
    const ids=(m.data ?? []).map(x=>x.user_id);
    if(ids.length){
      const {data:profiles,error:profileError}=await supabase.from("profiles").select("id,display_name").in("id",ids);
      if(profileError) setError(getArabicErrorMessage(profileError));
      else setMembers(ids.map(id=>({user_id:id,display_name:profiles?.find(x=>x.id===id)?.display_name ?? id.slice(0,8)})));
    } else setMembers([]);
  },[membership,manager,canOperate,user?.id]);

  useEffect(()=>{void load();},[load]);
  const saveRecord = async (kind:string,payload:Record<string,unknown>) => {
    if(!membership) return;
    setBusy(true);setError("");setNotice("");
    const {error:e}=await supabase.rpc("create_business_tool_record",{p_table:kind,p_company_id:membership.companyId,p_payload:payload});
    if(e) setError(getArabicErrorMessage(e)); else {setNotice("تم حفظ السجل.");await load();}
    setBusy(false);
  };
  async function createAdCampaign(e:React.FormEvent){
    e.preventDefault();
    if(!membership||!user||!canOperate)return;
    const budget=Number(campaignBudget),spend=Number(campaignSpend),msg=Number(campaignMessages),lead=Number(campaignLeads),orders=Number(campaignOrders),revenue=Number(campaignRevenue);
    if(!campaignBranchId){setError("لم يتم تحديد فرع الحملة. تأكد من وجود فرع افتراضي للشركة.");return;}
    if(campaignName.trim().length<2||![budget,spend,msg,lead,orders,revenue].every(Number.isFinite)||[budget,spend,msg,lead,orders,revenue].some(value=>value<0)||!Number.isInteger(msg)||!Number.isInteger(lead)||!Number.isInteger(orders)||(campaignStart&&campaignEnd&&campaignEnd<campaignStart)){
      setError("تحقق من اسم الحملة والأرقام والتواريخ. لا تقبل القيم السالبة.");
      return;
    }
    setBusy(true);setError("");setNotice("");
    const {error:e2}=await supabase.from("company_ad_campaigns").insert({
      company_id:membership.companyId,branch_id:campaignBranchId,created_by:user.id,
      campaign_name:campaignName.trim(),platform:campaignPlatform,objective:campaignObjective,status:campaignStatus,
      budget_amount:budget,spend_amount:spend,currency_code:"IQD",start_date:campaignStart||null,end_date:campaignEnd||null,
      messages:msg,leads:lead,attributed_orders:orders,attributed_revenue:revenue,attribution_method:"manual",notes:campaignNotes.trim(),
    });
    if(e2)setError(getArabicErrorMessage(e2));
    else{
      setCampaignName("");setCampaignBudget("0");setCampaignSpend("0");setCampaignMessages("0");setCampaignLeads("0");setCampaignOrders("0");setCampaignRevenue("0");setCampaignStart("");setCampaignEnd("");setCampaignNotes("");
      setNotice("تم تسجيل الحملة في سجل الشركة. النتائج والإسناد المدخلان يدوياً غير موثقين من منصة الإعلان.");await load();
    }
    setBusy(false);
  }
  async function updateAdCampaignStatus(item:AdCampaign,status:string){
    if(!membership||!canOperate)return;
    setBusy(true);setError("");setNotice("");
    const {error:e2}=await supabase.from("company_ad_campaigns").update({status,updated_at:new Date().toISOString()}).eq("company_id",membership.companyId).eq("id",item.id).eq("branch_id",item.branch_id);
    if(e2)setError(getArabicErrorMessage(e2));else{setNotice("تم تحديث حالة الحملة.");await load();}
    setBusy(false);
  }
  async function createAppointment(e:React.FormEvent){
    e.preventDefault();if(!membership||!user||!canOperate)return;
    const start=new Date(appointmentStart),end=new Date(appointmentEnd);
    if(appointmentTitle.trim().length<2||appointmentCustomer.trim().length<2||!appointmentStart||!appointmentEnd||!Number.isFinite(start.getTime())||!Number.isFinite(end.getTime())||end<=start){setError("تحقق من عنوان الموعد واسم الزبون ووقت البداية والنهاية.");return;}
    setBusy(true);setError("");setNotice("");
    const {error:e2}=await supabase.from("company_appointments").insert({
      company_id:membership.companyId,created_by:user.id,assigned_to:appointmentAssignee||null,
      title:appointmentTitle.trim(),customer_name:appointmentCustomer.trim(),customer_phone:appointmentPhone.trim()||null,
      details:appointmentDetails.trim(),starts_at:start.toISOString(),ends_at:end.toISOString(),
    });
    if(e2)setError(getArabicErrorMessage(e2));else{
      setAppointmentTitle("");setAppointmentCustomer("");setAppointmentPhone("");setAppointmentDetails("");setAppointmentStart("");setAppointmentEnd("");setAppointmentAssignee("");
      setNotice("تم تسجيل الموعد داخل جدول الشركة.");await load();
    }
    setBusy(false);
  }
  async function updateAppointmentStatus(item:Appointment,status:string){
    if(!membership||!canOperate)return;setBusy(true);setError("");setNotice("");
    const {error:e2}=await supabase.from("company_appointments").update({status,updated_at:new Date().toISOString()}).eq("company_id",membership.companyId).eq("id",item.id);
    if(e2)setError(getArabicErrorMessage(e2));else{setNotice("تم تحديث حالة الموعد.");await load();}
    setBusy(false);
  }
  async function createServiceJob(e:React.FormEvent){
    e.preventDefault();if(!membership||!user||!canOperate)return;
    const estimate=Number(jobEstimate);
    if(jobCustomer.trim().length<2||jobTitle.trim().length<2||!Number.isFinite(estimate)||estimate<0){setError("تحقق من اسم الزبون والخدمة والكلفة التقديرية.");return;}
    setBusy(true);setError("");setNotice("");
    const {error:e2}=await supabase.from("company_service_jobs").insert({
      company_id:membership.companyId,created_by:user.id,assigned_to:jobAssignee||null,
      customer_name:jobCustomer.trim(),customer_phone:jobPhone.trim()||null,title:jobTitle.trim(),
      details:jobDetails.trim(),priority:jobPriority,estimated_cost:estimate,currency_code:"IQD",
      due_at:jobDueAt?new Date(jobDueAt).toISOString():null,
    });
    if(e2)setError(getArabicErrorMessage(e2));else{
      setJobCustomer("");setJobPhone("");setJobTitle("");setJobDetails("");setJobPriority("normal");setJobEstimate("0");setJobDueAt("");setJobAssignee("");
      setNotice("تم فتح أمر العمل وإضافته إلى سجل الشركة.");await load();
    }
    setBusy(false);
  }
  async function updateServiceJob(item:ServiceJob,status:string){
    if(!membership||!canOperate)return;setBusy(true);setError("");setNotice("");
    const {error:e2}=await supabase.from("company_service_jobs").update({status,completed_at:status==="delivered"?new Date().toISOString():null,updated_at:new Date().toISOString()}).eq("company_id",membership.companyId).eq("id",item.id);
    if(e2)setError(getArabicErrorMessage(e2));else{setNotice("تم تحديث حالة أمر العمل.");await load();}
    setBusy(false);
  }
  async function createProperty(e:React.FormEvent){
    e.preventDefault();if(!membership||!user||!canOperate)return;
    const amount=Number(propertyPrice),area=propertyArea?Number(propertyArea):null,bedrooms=propertyBedrooms?Number(propertyBedrooms):null;
    if(propertyTitle.trim().length<2||propertyAddress.trim().length<4||!Number.isFinite(amount)||amount<0||(area!==null&&(!Number.isFinite(area)||area<=0))||(bedrooms!==null&&(!Number.isInteger(bedrooms)||bedrooms<0))){setError("تحقق من عنوان العقار وموقعه والسعر والمساحة.");return;}
    setBusy(true);setError("");setNotice("");
    const {error:e2}=await supabase.from("company_properties").insert({
      company_id:membership.companyId,created_by:user.id,title:propertyTitle.trim(),property_type:propertyType,
      listing_type:listingType,address:propertyAddress.trim(),area_m2:area,bedrooms,price:amount,
      currency_code:"IQD",details:propertyDetails.trim(),
    });
    if(e2)setError(getArabicErrorMessage(e2));else{setPropertyTitle("");setPropertyAddress("");setPropertyArea("");setPropertyBedrooms("");setPropertyPrice("");setPropertyDetails("");setNotice("تمت إضافة العقار إلى قائمة العروض.");await load();}
    setBusy(false);
  }
  async function updatePropertyStatus(item:PropertyListing,status:string){
    if(!membership||!canOperate)return;setBusy(true);setError("");setNotice("");
    const {error:e2}=await supabase.from("company_properties").update({status,updated_at:new Date().toISOString()}).eq("company_id",membership.companyId).eq("id",item.id);
    if(e2)setError(getArabicErrorMessage(e2));else{setNotice("تم تحديث حالة العقار.");await load();}setBusy(false);
  }
  async function createCourse(e:React.FormEvent){
    e.preventDefault();if(!membership||!user||!canOperate)return;
    const fee=Number(courseFee),capacity=courseCapacity?Number(courseCapacity):null;
    if(courseTitle.trim().length<2||!Number.isFinite(fee)||fee<0||(capacity!==null&&(!Number.isInteger(capacity)||capacity<1))||(courseStart&&courseEnd&&courseEnd<courseStart)){setError("تحقق من اسم الدورة والرسوم والتواريخ والسعة.");return;}
    setBusy(true);setError("");setNotice("");
    const {error:e2}=await supabase.from("company_courses").insert({
      company_id:membership.companyId,created_by:user.id,title:courseTitle.trim(),description:courseDescription.trim(),
      trainer_name:courseTrainer.trim()||null,starts_on:courseStart||null,ends_on:courseEnd||null,fee,currency_code:"IQD",capacity,
    });
    if(e2)setError(getArabicErrorMessage(e2));else{setCourseTitle("");setCourseDescription("");setCourseTrainer("");setCourseStart("");setCourseEnd("");setCourseFee("0");setCourseCapacity("");setNotice("تم إنشاء الدورة التدريبية.");await load();}
    setBusy(false);
  }
  async function addEnrollment(e:React.FormEvent){
    e.preventDefault();if(!membership||!canOperate||!enrollCourse)return;
    if(studentName.trim().length<2){setError("اكتب اسم المتدرب.");return;}
    setBusy(true);setError("");setNotice("");
    const {error:e2}=await supabase.from("company_course_enrollments").insert({company_id:membership.companyId,course_id:enrollCourse,student_name:studentName.trim(),phone:studentPhone.trim()||null});
    if(e2)setError(getArabicErrorMessage(e2));else{setStudentName("");setStudentPhone("");setNotice("تم تسجيل المتدرب بالدورة.");await load();}
    setBusy(false);
  }
  async function createHotelBooking(e:React.FormEvent){
    e.preventDefault();if(!membership||!user||!canOperate)return;
    const guests=Number(hotelGuests),rate=Number(hotelRate);
    if(hotelGuest.trim().length<2||hotelRoom.trim().length<1||!hotelCheckIn||!hotelCheckOut||hotelCheckOut<=hotelCheckIn||!Number.isInteger(guests)||guests<1||guests>30||!Number.isFinite(rate)||rate<0){setError("تحقق من اسم النزيل ورقم الغرفة وتواريخ الحجز وعدد النزلاء والسعر.");return;}
    setBusy(true);setError("");setNotice("");
    const {error:e2}=await supabase.from("company_hotel_bookings").insert({company_id:membership.companyId,created_by:user.id,guest_name:hotelGuest.trim(),guest_phone:hotelPhone.trim()||null,room_label:hotelRoom.trim(),check_in:hotelCheckIn,check_out:hotelCheckOut,guest_count:guests,nightly_rate:rate,notes:hotelNotes.trim()});
    if(e2)setError(e2.code==="23P01"?"الغرفة محجوزة بالفعل خلال هذه المدة. اختر غرفة أو تاريخاً آخر.":e2.message);
    else{setHotelGuest("");setHotelPhone("");setHotelRoom("");setHotelCheckIn("");setHotelCheckOut("");setHotelGuests("1");setHotelRate("0");setHotelNotes("");setNotice("تم تسجيل حجز الفندق.");await load();}
    setBusy(false);
  }
  async function updateHotelBooking(item:HotelBooking,status:string){
    if(!membership||!canOperate)return;setBusy(true);setError("");setNotice("");
    const {error:e2}=await supabase.from("company_hotel_bookings").update({status,updated_at:new Date().toISOString()}).eq("company_id",membership.companyId).eq("id",item.id);
    if(e2)setError(getArabicErrorMessage(e2));else{setNotice("تم تحديث حالة الحجز.");await load();}setBusy(false);
  }
  async function createGymMembership(e:React.FormEvent){
    e.preventDefault();if(!membership||!user||!canOperate)return;
    const fee=Number(gymFee),paid=Number(gymPaid);
    if(gymName.trim().length<2||gymPlan.trim().length<2||!gymStart||!gymEnd||gymEnd<gymStart||!Number.isFinite(fee)||fee<0||!Number.isFinite(paid)||paid<0||paid>fee){setError("تحقق من اسم المشترك والخطة والتواريخ والمبلغ المدفوع.");return;}
    setBusy(true);setError("");setNotice("");
    const {error:e2}=await supabase.from("company_gym_memberships").insert({company_id:membership.companyId,created_by:user.id,member_name:gymName.trim(),phone:gymPhone.trim()||null,plan_name:gymPlan.trim(),starts_on:gymStart,ends_on:gymEnd,fee,paid_amount:paid,notes:gymNotes.trim()});
    if(e2)setError(getArabicErrorMessage(e2));else{setGymName("");setGymPhone("");setGymPlan("");setGymStart("");setGymEnd("");setGymFee("0");setGymPaid("0");setGymNotes("");setNotice("تم تسجيل اشتراك النادي.");await load();}
    setBusy(false);
  }
  async function updateGymMembership(item:GymMembership,status:string){
    if(!membership||!canOperate)return;setBusy(true);setError("");setNotice("");
    const {error:e2}=await supabase.from("company_gym_memberships").update({status,updated_at:new Date().toISOString()}).eq("company_id",membership.companyId).eq("id",item.id);
    if(e2)setError(getArabicErrorMessage(e2));else{setNotice("تم تحديث حالة الاشتراك.");await load();}setBusy(false);
  }
  async function stockSubmit(e:React.FormEvent){
    e.preventDefault();if(!membership)return;
    setBusy(true);setError("");setNotice("");
    const {error:e2}=await supabase.rpc("record_inventory_movement",{p_company_id:membership.companyId,p_product_id:productId,p_quantity_delta:Number(stockDelta),p_reason:stockReason});
    if(e2)setError(getArabicErrorMessage(e2));else{setNotice("تم تحديث المخزون وتسجيل الحركة.");setStockDelta("");setStockReason("");await load();}
    setBusy(false);
  }
  async function commissionRateSubmit(e:React.FormEvent){
    e.preventDefault();if(!membership||!memberId)return;
    setBusy(true);setError("");setNotice("");
    const {error:e2}=await supabase.rpc("set_employee_commission_rule",{p_company_id:membership.companyId,p_user_id:memberId,p_rate_percent:Number(commissionRate)});
    if(e2)setError(getArabicErrorMessage(e2));else setNotice("تم حفظ نسبة العمولة للموظف.");
    setBusy(false);
  }
  async function commissionSubmit(e:React.FormEvent){
    e.preventDefault();if(!membership||!memberId)return;
    setBusy(true);setError("");setNotice("");
    const {error:e2}=await supabase.rpc("create_employee_commission",{p_company_id:membership.companyId,p_user_id:memberId,p_basis_amount:Number(commissionBasis),p_currency_code:commissionCurrency,p_note:"تسجيل يدوي تجريبي"});
    if(e2)setError(getArabicErrorMessage(e2));else{setNotice("تم احتساب العمولة وتسجيلها.");setCommissionBasis("");await load();}
    setBusy(false);
  }
  async function decide(id:string,status:"approved"|"rejected"|"done"){
    setBusy(true);setError("");const {data,error:e}=await supabase.rpc("decide_business_item",{p_id:id,p_status:status,p_note:null});
    if(e||!data)setError(e?.message ?? "تعذر تحديث القرار.");else{setNotice("تم تحديث القرار.");await load();}setBusy(false);
  }
  const field="w-full min-w-0 rounded-xl border bg-background px-3 py-3 text-sm";
  const btn="rounded-xl bg-primary px-4 py-3 text-sm font-semibold text-primary-foreground disabled:opacity-50";
  const lowStock=products.filter(p=>Number(p.stock_quantity)<=Number(p.low_stock_threshold));
  const money=(n:number,c:string)=>Number(n).toLocaleString("en-US")+" "+c;
  return <Page>
    <PageHeader title="أدوات إدارة الأعمال" subtitle="مركز تجريبي للمخزون والعمولات والمنافسين والتقارير والمصروفات والقرارات."/>
    <div className="rounded-xl border border-dashed p-3 text-xs text-muted-foreground">سجلات التشغيل تُحفظ داخل قاعدة بيانات الشركة. مقارنة المنافسين ومؤشرات الصفحات تُدخل يدوياً حالياً، وليست مراقبة تلقائية أو ربطاً مباشراً بالمنصات.</div>
    {error&&<p role="alert" className="rounded-xl bg-destructive/10 p-3 text-sm text-destructive">{error}</p>}
    {notice&&<p role="status" className="rounded-xl bg-success-soft p-3 text-sm text-success">{notice}</p>}
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
      {inventoryEnabled&&<><Card><p className="text-xs text-muted-foreground">المنتجات</p><p className="mt-1 text-2xl font-bold">{products.length}</p></Card>
      <Card><p className="text-xs text-muted-foreground">تنبيهات انخفاض المخزون</p><p className="mt-1 text-2xl font-bold">{lowStock.length}</p></Card></>}
      <Card><p className="text-xs text-muted-foreground">سجلات العمولات</p><p className="mt-1 text-2xl font-bold">{commissions.length}</p></Card>
      <Card><p className="text-xs text-muted-foreground">قرارات بانتظار الموافقة</p><p className="mt-1 text-2xl font-bold">{decisions.filter(x=>x.status==="pending").length}</p></Card>
    </div>
    {inventoryEnabled&&<Card>
      <SectionTitle title="إدارة المخزون" hint="إضافة أو سحب كمية مع سبب موثق"/>
      <div className="mb-3 space-y-2">{lowStock.map(p=><div key={p.id} className="flex justify-between rounded-lg bg-warning/10 px-3 py-2 text-xs"><span>{p.name} · الحد {p.low_stock_threshold}</span><strong>{p.stock_quantity} متبقي</strong></div>)}{!lowStock.length&&<p className="text-xs text-muted-foreground">لا توجد منتجات تحت حد التنبيه.</p>}</div>
      {canOperate&&<form onSubmit={stockSubmit} className="grid gap-2 sm:grid-cols-2">
        <select required value={productId} onChange={e=>setProductId(e.target.value)} className={field}><option value="">اختر المنتج</option>{products.map(p=><option key={p.id} value={p.id}>{p.name} · المتوفر {p.stock_quantity}</option>)}</select>
        <input required type="number" step="0.01" value={stockDelta} onChange={e=>setStockDelta(e.target.value)} placeholder="الكمية (+ إضافة / - سحب)" className={field}/>
        <input required value={stockReason} onChange={e=>setStockReason(e.target.value)} maxLength={300} placeholder="سبب الحركة" className={field}/>
        <button disabled={busy||!products.length} className={btn}>تسجيل حركة المخزون</button>
      </form>}
      <div className="mt-4 overflow-x-auto"><table className="w-full min-w-[440px] text-right text-xs"><thead><tr className="border-b text-muted-foreground"><th className="p-2">المنتج</th><th className="p-2">المتوفر</th><th className="p-2">حد التنبيه</th><th className="p-2">الحالة</th></tr></thead><tbody>{products.map(p=><tr key={p.id} className="border-b"><td className="p-2">{p.name}</td><td className="p-2">{p.stock_quantity}</td><td className="p-2">{p.low_stock_threshold}</td><td className="p-2"><Pill tone={Number(p.stock_quantity)<=Number(p.low_stock_threshold)?"warning":"success"}>{Number(p.stock_quantity)<=Number(p.low_stock_threshold)?"منخفض":"متوفر"}</Pill></td></tr>)}</tbody></table></div>
    </Card>}
    <Card>
      <SectionTitle title="عمولات الموظفين" hint="تحديد نسبة ثم تسجيل مبلغ أساس لحساب العمولة"/>
      {canOperate&&<><form onSubmit={commissionRateSubmit} className="grid gap-2 sm:grid-cols-3"><select required value={memberId} onChange={e=>setMemberId(e.target.value)} className={field}><option value="">اختر الموظف</option>{members.map(m=><option key={m.user_id} value={m.user_id}>{m.display_name}</option>)}</select><input required type="number" min="0" max="100" step="0.001" value={commissionRate} onChange={e=>setCommissionRate(e.target.value)} placeholder="النسبة %" className={field}/><button disabled={busy||!manager} className={btn}>حفظ النسبة (مدير)</button></form><form onSubmit={commissionSubmit} className="mt-3 grid gap-2 sm:grid-cols-3"><input required type="number" min="0.01" step="0.01" value={commissionBasis} onChange={e=>setCommissionBasis(e.target.value)} placeholder="قيمة المبيعات/الأساس" className={field}/><select value={commissionCurrency} onChange={e=>setCommissionCurrency(e.target.value)} className={field}><option value="IQD">IQD</option><option value="USD">USD</option></select><button disabled={busy||!memberId} className={btn}>احتساب عمولة</button></form></>}
      <div className="mt-4 space-y-2">{commissions.map(c=><div key={c.id} className="flex justify-between gap-2 rounded-lg border p-3 text-xs"><span>{members.find(m=>m.user_id===c.user_id)?.display_name??"موظف"} · {c.rate_percent}% · {c.status}</span><strong>{money(c.commission_amount,c.currency_code)}</strong></div>)}{!commissions.length&&<p className="text-xs text-muted-foreground">لا توجد عمولات مسجلة.</p>}</div>
    </Card>
    <Card>
      <SectionTitle title="مراقبة المنافسين" hint="تسجيل المنافسين والعروض والأسعار التي يرصدها الفريق"/>
      {canOperate&&<form onSubmit={e=>{e.preventDefault();void saveRecord("competitor",{name:competitorName,category:competitorCategory,channel_url:competitorUrl});setCompetitorName("");setCompetitorCategory("");setCompetitorUrl("");}} className="grid gap-2 sm:grid-cols-2"><input required value={competitorName} onChange={e=>setCompetitorName(e.target.value)} placeholder="اسم المنافس" className={field}/><input value={competitorCategory} onChange={e=>setCompetitorCategory(e.target.value)} placeholder="المجال" className={field}/><input value={competitorUrl} onChange={e=>setCompetitorUrl(e.target.value)} placeholder="رابط الصفحة (اختياري)" className={field}/><button disabled={busy} className={btn}>إضافة منافس</button></form>}
      {canOperate&&competitors.length>0&&<form onSubmit={e=>{e.preventDefault();void saveRecord("competitor_observation",{competitor_id:observationCompetitor,observation_type:observationType,title:observationTitle,details:observationDetails});setObservationTitle("");setObservationDetails("");}} className="mt-3 grid gap-2 sm:grid-cols-2"><select required value={observationCompetitor} onChange={e=>setObservationCompetitor(e.target.value)} className={field}><option value="">اختر المنافس</option>{competitors.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select><select value={observationType} onChange={e=>setObservationType(e.target.value)} className={field}><option value="offer">عرض</option><option value="price">سعر</option><option value="content">محتوى</option><option value="service">خدمة</option><option value="other">أخرى</option></select><input required value={observationTitle} onChange={e=>setObservationTitle(e.target.value)} placeholder="عنوان الملاحظة" className={field}/><input value={observationDetails} onChange={e=>setObservationDetails(e.target.value)} placeholder="تفاصيل" className={field}/><button disabled={busy} className={btn}>حفظ الملاحظة</button></form>}
      <div className="mt-3 flex flex-wrap gap-2">{competitors.map(c=><Pill key={c.id}>{c.name}{c.category?" · "+c.category:""}</Pill>)}{!competitors.length&&<p className="text-xs text-muted-foreground">لم تتم إضافة منافسين بعد.</p>}</div>
      <div className="mt-3 space-y-2">{observations.map(o=><div key={o.id} className="rounded-lg border p-3 text-xs"><strong>{competitors.find(c=>c.id===o.competitor_id)?.name ?? "منافس"} · {o.title}</strong><p className="mt-1 text-muted-foreground">{o.details || "بدون تفاصيل"} · {new Date(o.observed_at).toLocaleDateString("ar-IQ")}</p></div>)}{!observations.length&&<p className="text-xs text-muted-foreground">لا توجد ملاحظات مرصودة بعد.</p>}</div>
    </Card>
    {canOperate&&<Card>
      <SectionTitle title="مدير الحملات الإعلانية" hint="سجل الحملات والإنفاق والنتائج المنسوبة يدوياً، لكل فرع على حدة"/>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
        <div className="rounded-xl border p-3"><p className="text-xs text-muted-foreground">الحملات المسجلة</p><p className="mt-1 text-lg font-black">{campaigns.length}</p></div>
        <div className="rounded-xl border p-3"><p className="text-xs text-muted-foreground">إجمالي الإنفاق المسجل</p><p className="mt-1 text-lg font-black">{money(campaigns.reduce((sum,x)=>sum+Number(x.spend_amount||0),0),"IQD")}</p></div>
        <div className="rounded-xl border p-3 col-span-2 sm:col-span-1"><p className="text-xs text-muted-foreground">قيمة المبيعات المنسوبة</p><p className="mt-1 text-lg font-black">{money(campaigns.reduce((sum,x)=>sum+Number(x.attributed_revenue||0),0),"IQD")}</p></div>
      </div>
      <form onSubmit={createAdCampaign} className="mt-4 grid gap-2 sm:grid-cols-2">
        <input required minLength={2} maxLength={140} value={campaignName} onChange={e=>setCampaignName(e.target.value)} placeholder="اسم الحملة" className={field}/>
        <select value={campaignPlatform} onChange={e=>setCampaignPlatform(e.target.value)} className={field}><option value="facebook">Facebook</option><option value="instagram">Instagram</option><option value="tiktok">TikTok</option><option value="snapchat">Snapchat</option><option value="google">Google</option><option value="other">أخرى</option></select>
        <select value={campaignObjective} onChange={e=>setCampaignObjective(e.target.value)} className={field}><option value="messages">زيادة الرسائل</option><option value="sales">المبيعات</option><option value="leads">العملاء المحتملون</option><option value="traffic">زيارات الموقع</option><option value="awareness">الانتشار والوعي</option><option value="app_installs">تنزيلات التطبيق</option><option value="other">هدف آخر</option></select>
        <select value={campaignStatus} onChange={e=>setCampaignStatus(e.target.value)} className={field}><option value="draft">مسودة</option><option value="active">نشطة</option><option value="paused">متوقفة مؤقتاً</option><option value="completed">مكتملة</option></select>
        <input type="number" min="0" step="0.01" value={campaignBudget} onChange={e=>setCampaignBudget(e.target.value)} placeholder="الميزانية بالدينار" className={field}/>
        <input type="number" min="0" step="0.01" value={campaignSpend} onChange={e=>setCampaignSpend(e.target.value)} placeholder="الإنفاق الفعلي بالدينار" className={field}/>
        <input type="date" value={campaignStart} onChange={e=>setCampaignStart(e.target.value)} className={field}/>
        <input type="date" min={campaignStart||undefined} value={campaignEnd} onChange={e=>setCampaignEnd(e.target.value)} className={field}/>
        <input type="number" min="0" step="1" value={campaignMessages} onChange={e=>setCampaignMessages(e.target.value)} placeholder="عدد الرسائل" className={field}/>
        <input type="number" min="0" step="1" value={campaignLeads} onChange={e=>setCampaignLeads(e.target.value)} placeholder="العملاء المحتملون" className={field}/>
        <input type="number" min="0" step="1" value={campaignOrders} onChange={e=>setCampaignOrders(e.target.value)} placeholder="الطلبات المنسوبة" className={field}/>
        <input type="number" min="0" step="0.01" value={campaignRevenue} onChange={e=>setCampaignRevenue(e.target.value)} placeholder="قيمة المبيعات المنسوبة بالدينار" className={field}/>
        <textarea value={campaignNotes} onChange={e=>setCampaignNotes(e.target.value)} placeholder="ملاحظات الحملة" className={field + " sm:col-span-2"} rows={2}/>
        <button disabled={busy||!campaignBranchId} className={btn + " sm:col-span-2"}>حفظ الحملة</button>
      </form>
      <div className="mt-4 space-y-2">
        {campaigns.map(item=><div key={item.id} className="rounded-xl border p-3">
          <div className="flex flex-wrap items-start justify-between gap-2"><div><strong className="text-sm">{item.campaign_name}</strong><p className="mt-1 text-xs text-muted-foreground">{item.platform.toUpperCase()} · {({messages:"رسائل",sales:"مبيعات",leads:"عملاء محتملون",traffic:"زيارات",awareness:"انتشار",app_installs:"تنزيلات",other:"أخرى"} as Record<string,string>)[item.objective]??item.objective}</p></div><span className="rounded-full bg-muted px-2 py-1 text-xs">{({draft:"مسودة",active:"نشطة",paused:"متوقفة مؤقتاً",completed:"مكتملة"} as Record<string,string>)[item.status]??item.status}</span></div>
          <div className="mt-3 grid grid-cols-2 gap-2 text-xs sm:grid-cols-4">
            <div><p className="text-muted-foreground">الميزانية</p><strong>{money(item.budget_amount,item.currency_code)}</strong></div>
            <div><p className="text-muted-foreground">الإنفاق</p><strong>{money(item.spend_amount,item.currency_code)}</strong></div>
            <div><p className="text-muted-foreground">الرسائل / العملاء</p><strong>{item.messages} / {item.leads}</strong></div>
            <div><p className="text-muted-foreground">الطلبات المنسوبة</p><strong>{item.attributed_orders}</strong></div>
          </div>
          <p className="mt-2 text-xs">قيمة المبيعات المنسوبة: <strong>{money(item.attributed_revenue,item.currency_code)}</strong></p>
          {(item.start_date||item.end_date)&&<p className="mt-1 text-xs text-muted-foreground">{item.start_date??"—"} إلى {item.end_date??"—"}</p>}
          {item.notes&&<p className="mt-2 text-xs text-muted-foreground">{item.notes}</p>}
          {item.status!=="completed"&&<button type="button" disabled={busy} onClick={()=>void updateAdCampaignStatus(item,item.status==="active"?"paused":"active")} className="mt-3 rounded-lg border px-3 py-2 text-xs font-bold">{item.status==="active"?"إيقاف مؤقت":"تفعيل الحملة"}</button>}
        </div>)}
        {!campaigns.length&&<p className="text-xs text-muted-foreground">لا توجد حملات مسجلة لهذا الفرع بعد.</p>}
      </div>
      <p className="mt-3 text-xs text-muted-foreground">تنبيه: هذه بيانات يدوية وليست مزامنة مع Meta أو TikTok أو Google. قيمة المبيعات المنسوبة ليست ربحاً صافياً ولا دليلاً مؤكداً على أن الإعلان سبب البيع. لا يتم إرسال أو نشر أي إعلان من هنا.</p>
    </Card>}
    <Card>
      <SectionTitle title="تقارير أداء الصفحات" hint="لقطات أداء يضيفها المدير أو المشرف يدوياً"/>
      {canOperate&&<form onSubmit={e=>{e.preventDefault();void saveRecord("page_metric",{platform,page_name:pageName,followers,reach,engagement,messages,ad_spend:adSpend,currency_code:"IQD"});}} className="grid gap-2 sm:grid-cols-2"><select value={platform} onChange={e=>setPlatform(e.target.value)} className={field}><option value="facebook">Facebook</option><option value="instagram">Instagram</option><option value="tiktok">TikTok</option><option value="other">أخرى</option></select><input required value={pageName} onChange={e=>setPageName(e.target.value)} placeholder="اسم الصفحة" className={field}/>{[[followers,setFollowers,"المتابعون"],[reach,setReach,"الوصول"],[engagement,setEngagement,"التفاعل"],[messages,setMessages,"الرسائل"],[adSpend,setAdSpend,"الإنفاق الإعلاني IQD"]].map(([v,set,label]:any)=><input key={label} type="number" min="0" value={v} onChange={e=>set(e.target.value)} placeholder={label} className={field}/>)}<button disabled={busy} className={btn}>حفظ تقرير الأداء</button></form>}
      <div className="mt-4 space-y-2">{metrics.map(m=><div key={m.id} className="rounded-lg border p-3 text-xs"><div className="flex justify-between"><strong>{m.page_name} · {m.platform}</strong><span>{m.measured_on}</span></div><p className="mt-2 text-muted-foreground">متابعون {m.followers} · وصول {m.reach} · تفاعل {m.engagement} · رسائل {m.messages} · إعلان {money(m.ad_spend,m.currency_code)}</p></div>)}{!metrics.length&&<p className="text-xs text-muted-foreground">لا توجد تقارير بعد.</p>}</div>
    </Card>
    {manager&&<Card><SectionTitle title="المصروفات المتكررة" hint="جدولة الإيجار والرواتب والإنترنت وغيرها"/>
      <form onSubmit={e=>{e.preventDefault();void saveRecord("recurring_expense",{title:expenseTitle,amount:expenseAmount,currency_code:"IQD",frequency:expenseFrequency,next_due_date:expenseDate});setExpenseTitle("");setExpenseAmount("");}} className="grid gap-2 sm:grid-cols-2"><input required value={expenseTitle} onChange={e=>setExpenseTitle(e.target.value)} placeholder="اسم المصروف" className={field}/><input required type="number" min="0.01" step="0.01" value={expenseAmount} onChange={e=>setExpenseAmount(e.target.value)} placeholder="المبلغ بالدينار" className={field}/><select value={expenseFrequency} onChange={e=>setExpenseFrequency(e.target.value)} className={field}><option value="weekly">أسبوعي</option><option value="monthly">شهري</option><option value="yearly">سنوي</option></select><input required type="date" value={expenseDate} onChange={e=>setExpenseDate(e.target.value)} className={field}/><button disabled={busy} className={btn}>إضافة مصروف متكرر</button></form>
      <div className="mt-3 space-y-2">{expenses.map(x=><div key={x.id} className="flex justify-between rounded-lg border p-3 text-xs"><span>{x.title} · {x.frequency} · الاستحقاق {x.next_due_date}</span><strong>{money(x.amount,x.currency_code)}</strong></div>)}{!expenses.length&&<p className="text-xs text-muted-foreground">لا توجد مصروفات مجدولة.</p>}</div>
    </Card>}
    {appointmentEnabled&&<Card>
      <SectionTitle title="المواعيد والحجوزات" hint="جدول موحد للصالونات والعيادات والتدريب والضيافة والخدمات"/>
      {canOperate&&<form onSubmit={createAppointment} className="grid gap-2 sm:grid-cols-2">
        <input required minLength={2} value={appointmentTitle} onChange={e=>setAppointmentTitle(e.target.value)} placeholder="نوع الموعد أو الخدمة" className={field}/>
        <input required minLength={2} value={appointmentCustomer} onChange={e=>setAppointmentCustomer(e.target.value)} placeholder="اسم الزبون أو المراجع" className={field}/>
        <input value={appointmentPhone} onChange={e=>setAppointmentPhone(e.target.value)} placeholder="رقم الهاتف (اختياري)" className={field}/>
        <select value={appointmentAssignee} onChange={e=>setAppointmentAssignee(e.target.value)} className={field}><option value="">بدون موظف مسؤول</option>{members.map(m=><option key={m.user_id} value={m.user_id}>{m.display_name}</option>)}</select>
        <label className="space-y-1 text-xs text-muted-foreground">بداية الموعد<input required type="datetime-local" value={appointmentStart} onChange={e=>setAppointmentStart(e.target.value)} className={field}/></label>
        <label className="space-y-1 text-xs text-muted-foreground">نهاية الموعد<input required type="datetime-local" value={appointmentEnd} onChange={e=>setAppointmentEnd(e.target.value)} className={field}/></label>
        <textarea value={appointmentDetails} onChange={e=>setAppointmentDetails(e.target.value)} placeholder="ملاحظات أو تفاصيل إضافية" rows={2} className={field+" sm:col-span-2"}/>
        <button disabled={busy} className={btn+" sm:col-span-2"}>＋ تسجيل الموعد</button>
      </form>}
      <div className="mt-4 space-y-2">{appointments.map(item=><div key={item.id} className="rounded-xl border p-3">
        <div className="flex flex-wrap items-start justify-between gap-2"><div><p className="text-sm font-semibold">{item.title}</p><p className="mt-1 text-xs text-muted-foreground">{item.customer_name}{item.customer_phone?" · "+item.customer_phone:""}</p></div><Pill tone={item.status==="completed"?"success":item.status==="cancelled"||item.status==="no_show"?"danger":"warning"}>{item.status==="scheduled"?"مجدول":item.status==="confirmed"?"مؤكد":item.status==="completed"?"مكتمل":item.status==="cancelled"?"ملغي":"لم يحضر"}</Pill></div>
        <p className="mt-2 text-xs text-muted-foreground">{new Date(item.starts_at).toLocaleString("ar-IQ")} – {new Date(item.ends_at).toLocaleTimeString("ar-IQ",{hour:"2-digit",minute:"2-digit"})}</p>
        {item.details&&<p className="mt-1 text-xs text-muted-foreground">{item.details}</p>}
        {canOperate&&<select value={item.status} onChange={e=>void updateAppointmentStatus(item,e.target.value)} className={field+" mt-2"}><option value="scheduled">مجدول</option><option value="confirmed">مؤكد</option><option value="completed">مكتمل</option><option value="cancelled">ملغي</option><option value="no_show">لم يحضر</option></select>}
      </div>)}{!appointments.length&&<p className="py-4 text-center text-xs text-muted-foreground">لا توجد مواعيد أو حجوزات مسجلة بعد.</p>}</div>
    </Card>}
    {jobsEnabled&&<Card>
      <SectionTitle title="أوامر العمل والصيانة" hint="استلام الأجهزة والسيارات والخدمات ومتابعة التنفيذ حتى التسليم"/>
      {canOperate&&<form onSubmit={createServiceJob} className="grid gap-2 sm:grid-cols-2">
        <input required minLength={2} value={jobCustomer} onChange={e=>setJobCustomer(e.target.value)} placeholder="اسم الزبون" className={field}/>
        <input value={jobPhone} onChange={e=>setJobPhone(e.target.value)} placeholder="رقم الهاتف" className={field}/>
        <input required minLength={2} value={jobTitle} onChange={e=>setJobTitle(e.target.value)} placeholder="الخدمة أو العطل المطلوب" className={field}/>
        <select value={jobAssignee} onChange={e=>setJobAssignee(e.target.value)} className={field}><option value="">بدون موظف مسؤول</option>{members.map(m=><option key={m.user_id} value={m.user_id}>{m.display_name}</option>)}</select>
        <select value={jobPriority} onChange={e=>setJobPriority(e.target.value)} className={field}><option value="low">أولوية منخفضة</option><option value="normal">عادية</option><option value="high">عالية</option><option value="urgent">عاجلة</option></select>
        <input type="number" min="0" step="0.01" value={jobEstimate} onChange={e=>setJobEstimate(e.target.value)} placeholder="الكلفة التقديرية بالدينار" className={field}/>
        <label className="space-y-1 text-xs text-muted-foreground">موعد التسليم المتوقع<input type="datetime-local" value={jobDueAt} onChange={e=>setJobDueAt(e.target.value)} className={field}/></label>
        <textarea value={jobDetails} onChange={e=>setJobDetails(e.target.value)} placeholder="تفاصيل العطل أو المطلوب" rows={2} className={field}/>
        <button disabled={busy} className={btn+" sm:col-span-2"}>＋ فتح أمر عمل</button>
      </form>}
      <div className="mt-4 space-y-2">{serviceJobs.map(job=><div key={job.id} className="rounded-xl border p-3">
        <div className="flex flex-wrap items-start justify-between gap-2"><div><p className="text-sm font-semibold">أمر #{job.job_number} · {job.title}</p><p className="mt-1 text-xs text-muted-foreground">{job.customer_name}{job.customer_phone?" · "+job.customer_phone:""}</p></div><Pill tone={job.priority==="urgent"?"danger":job.priority==="high"?"warning":"muted"}>{job.priority==="urgent"?"عاجل":job.priority==="high"?"عالي":job.priority==="low"?"منخفض":"عادي"}</Pill></div>
        {job.details&&<p className="mt-2 text-xs text-muted-foreground">{job.details}</p>}
        <div className="mt-2 flex flex-wrap justify-between gap-2 text-xs"><span>التقديري: {money(job.estimated_cost,job.currency_code)}{job.final_cost!==null?" · النهائي: "+money(job.final_cost,job.currency_code):""}</span><span>{job.due_at?"التسليم المتوقع: "+new Date(job.due_at).toLocaleString("ar-IQ"):"بدون موعد تسليم"}</span></div>
        {canOperate&&<select value={job.status} onChange={e=>void updateServiceJob(job,e.target.value)} className={field+" mt-2"}><option value="received">تم الاستلام</option><option value="diagnosing">قيد الفحص</option><option value="waiting_parts">بانتظار قطع</option><option value="in_progress">قيد التنفيذ</option><option value="ready">جاهز</option><option value="delivered">تم التسليم</option><option value="cancelled">ملغي</option></select>}
      </div>)}{!serviceJobs.length&&<p className="py-4 text-center text-xs text-muted-foreground">لا توجد أوامر عمل مسجلة بعد.</p>}</div>
    </Card>}
    {propertyEnabled&&<Card>
      <SectionTitle title="العقارات والعروض" hint="إدارة عقارات البيع والإيجار ومتابعة حالتها"/>
      {canOperate&&<form onSubmit={createProperty} className="grid gap-2 sm:grid-cols-2">
        <input required minLength={2} value={propertyTitle} onChange={e=>setPropertyTitle(e.target.value)} placeholder="عنوان العقار" className={field}/>
        <input required minLength={4} value={propertyAddress} onChange={e=>setPropertyAddress(e.target.value)} placeholder="المنطقة والعنوان" className={field}/>
        <select value={propertyType} onChange={e=>setPropertyType(e.target.value)} className={field}><option value="apartment">شقة</option><option value="house">دار</option><option value="land">أرض</option><option value="shop">محل</option><option value="office">مكتب</option><option value="commercial">تجاري</option><option value="other">أخرى</option></select>
        <select value={listingType} onChange={e=>setListingType(e.target.value)} className={field}><option value="sale">للبيع</option><option value="rent">للإيجار</option></select>
        <input required type="number" min="0" step="0.01" value={propertyPrice} onChange={e=>setPropertyPrice(e.target.value)} placeholder="السعر بالدينار" className={field}/>
        <div className="grid grid-cols-2 gap-2"><input type="number" min="0" step="0.01" value={propertyArea} onChange={e=>setPropertyArea(e.target.value)} placeholder="المساحة م²" className={field}/><input type="number" min="0" step="1" value={propertyBedrooms} onChange={e=>setPropertyBedrooms(e.target.value)} placeholder="غرف النوم" className={field}/></div>
        <textarea value={propertyDetails} onChange={e=>setPropertyDetails(e.target.value)} placeholder="تفاصيل العقار" rows={2} className={field+" sm:col-span-2"}/>
        <button disabled={busy} className={btn+" sm:col-span-2"}>＋ إضافة عقار</button>
      </form>}
      <div className="mt-4 space-y-2">{properties.map(item=><div key={item.id} className="rounded-xl border p-3"><div className="flex flex-wrap justify-between gap-2"><strong className="text-sm">#{item.listing_number} · {item.title}</strong><Pill tone={item.status==="available"?"success":item.status==="sold"||item.status==="rented"?"muted":"warning"}>{item.status==="available"?"متاح":item.status==="reserved"?"محجوز":item.status==="sold"?"مباع":item.status==="rented"?"مؤجر":"موقوف"}</Pill></div><p className="mt-1 text-xs text-muted-foreground">{item.address} · {item.listing_type==="sale"?"بيع":"إيجار"} · {item.area_m2?Number(item.area_m2).toLocaleString("ar-IQ")+" م²":"المساحة غير محددة"}</p><p className="mt-2 font-semibold">{money(item.price,item.currency_code)}</p>{item.details&&<p className="mt-1 text-xs text-muted-foreground">{item.details}</p>}{canOperate&&<select value={item.status} onChange={e=>void updatePropertyStatus(item,e.target.value)} className={field+" mt-2"}><option value="available">متاح</option><option value="reserved">محجوز</option><option value="sold">مباع</option><option value="rented">مؤجر</option><option value="inactive">موقوف</option></select>}</div>)}{!properties.length&&<p className="py-4 text-center text-xs text-muted-foreground">لا توجد عقارات مسجلة بعد.</p>}</div>
    </Card>}
    {hotelEnabled&&<Card>
      <SectionTitle title="حجوزات الفندق والغرف" hint="تسجيل النزلاء ومواعيد الدخول والخروج ومنع حجز الغرفة مرتين بالتواريخ المتداخلة"/>
      {canOperate&&<form onSubmit={createHotelBooking} className="grid gap-2 sm:grid-cols-2">
        <input required minLength={2} value={hotelGuest} onChange={e=>setHotelGuest(e.target.value)} placeholder="اسم النزيل" className={field}/>
        <input value={hotelPhone} onChange={e=>setHotelPhone(e.target.value)} placeholder="رقم الهاتف" className={field}/>
        <input required value={hotelRoom} onChange={e=>setHotelRoom(e.target.value)} placeholder="رقم أو اسم الغرفة" className={field}/>
        <input required type="number" min="1" max="30" step="1" value={hotelGuests} onChange={e=>setHotelGuests(e.target.value)} placeholder="عدد النزلاء" className={field}/>
        <label className="space-y-1 text-xs text-muted-foreground">تاريخ الدخول<input required type="date" value={hotelCheckIn} onChange={e=>setHotelCheckIn(e.target.value)} className={field}/></label>
        <label className="space-y-1 text-xs text-muted-foreground">تاريخ الخروج<input required type="date" value={hotelCheckOut} onChange={e=>setHotelCheckOut(e.target.value)} className={field}/></label>
        <input type="number" min="0" step="0.01" value={hotelRate} onChange={e=>setHotelRate(e.target.value)} placeholder="سعر الليلة" className={field}/>
        <textarea value={hotelNotes} onChange={e=>setHotelNotes(e.target.value)} placeholder="ملاحظات الحجز" rows={2} className={field}/>
        <button disabled={busy} className={btn+" sm:col-span-2"}>＋ تسجيل حجز</button>
      </form>}
      <div className="mt-4 space-y-2">{hotelBookings.map(item=><div key={item.id} className="rounded-xl border p-3">
        <div className="flex flex-wrap justify-between gap-2"><strong className="text-sm">حجز #{item.booking_number} · {item.guest_name}</strong><Pill tone={item.status==="checked_in"?"success":item.status==="cancelled"||item.status==="checked_out"?"muted":"warning"}>{item.status==="pending"?"بانتظار التأكيد":item.status==="confirmed"?"مؤكد":item.status==="checked_in"?"دخل الفندق":item.status==="checked_out"?"غادر الفندق":item.status==="cancelled"?"ملغي":"لم يحضر"}</Pill></div>
        <p className="mt-1 text-xs text-muted-foreground">الغرفة {item.room_label} · {item.check_in} إلى {item.check_out} · {item.guest_count} نزيل</p>
        <p className="mt-1 text-xs">سعر الليلة: {money(item.nightly_rate,item.currency_code)}{item.guest_phone?" · "+item.guest_phone:""}</p>
        {item.notes&&<p className="mt-1 text-xs text-muted-foreground">{item.notes}</p>}
        {canOperate&&<select value={item.status} onChange={e=>void updateHotelBooking(item,e.target.value)} className={field+" mt-2"}><option value="pending">بانتظار التأكيد</option><option value="confirmed">مؤكد</option><option value="checked_in">دخل الفندق</option><option value="checked_out">غادر الفندق</option><option value="cancelled">ملغي</option><option value="no_show">لم يحضر</option></select>}
      </div>)}{!hotelBookings.length&&<p className="py-4 text-center text-xs text-muted-foreground">لا توجد حجوزات فندقية بعد.</p>}</div>
    </Card>}
    {gymEnabled&&<Card>
      <SectionTitle title="اشتراكات النادي الرياضي" hint="إدارة المشتركين والخطط والمدفوعات وفترات الاشتراك"/>
      {canOperate&&<form onSubmit={createGymMembership} className="grid gap-2 sm:grid-cols-2">
        <input required minLength={2} value={gymName} onChange={e=>setGymName(e.target.value)} placeholder="اسم المشترك" className={field}/>
        <input value={gymPhone} onChange={e=>setGymPhone(e.target.value)} placeholder="رقم الهاتف" className={field}/>
        <input required minLength={2} value={gymPlan} onChange={e=>setGymPlan(e.target.value)} placeholder="الخطة (شهري، 3 أشهر...)" className={field}/>
        <label className="space-y-1 text-xs text-muted-foreground">بداية الاشتراك<input required type="date" value={gymStart} onChange={e=>setGymStart(e.target.value)} className={field}/></label>
        <label className="space-y-1 text-xs text-muted-foreground">نهاية الاشتراك<input required type="date" value={gymEnd} onChange={e=>setGymEnd(e.target.value)} className={field}/></label>
        <input type="number" min="0" step="0.01" value={gymFee} onChange={e=>setGymFee(e.target.value)} placeholder="قيمة الاشتراك" className={field}/>
        <input type="number" min="0" step="0.01" value={gymPaid} onChange={e=>setGymPaid(e.target.value)} placeholder="المبلغ المدفوع" className={field}/>
        <textarea value={gymNotes} onChange={e=>setGymNotes(e.target.value)} placeholder="ملاحظات" rows={2} className={field}/>
        <button disabled={busy} className={btn+" sm:col-span-2"}>＋ إضافة مشترك</button>
      </form>}
      <div className="mt-4 space-y-2">{gymMemberships.map(item=><div key={item.id} className="rounded-xl border p-3">
        <div className="flex flex-wrap justify-between gap-2"><strong className="text-sm">اشتراك #{item.membership_number} · {item.member_name}</strong><Pill tone={item.status==="active"?"success":item.status==="cancelled"?"muted":"warning"}>{item.status==="active"?"فعال":item.status==="frozen"?"مجمّد":item.status==="expired"?"منتهي":"ملغي"}</Pill></div>
        <p className="mt-1 text-xs text-muted-foreground">{item.plan_name} · {item.starts_on} إلى {item.ends_on}{item.phone?" · "+item.phone:""}</p>
        <p className="mt-1 text-xs">الرسوم: {money(item.fee,item.currency_code)} · المدفوع: {money(item.paid_amount,item.currency_code)} · المتبقي: {money(Math.max(0,item.fee-item.paid_amount),item.currency_code)}</p>
        {item.notes&&<p className="mt-1 text-xs text-muted-foreground">{item.notes}</p>}
        {canOperate&&<select value={item.status} onChange={e=>void updateGymMembership(item,e.target.value)} className={field+" mt-2"}><option value="active">فعال</option><option value="frozen">مجمّد</option><option value="expired">منتهي</option><option value="cancelled">ملغي</option></select>}
      </div>)}{!gymMemberships.length&&<p className="py-4 text-center text-xs text-muted-foreground">لا توجد اشتراكات مسجلة بعد.</p>}</div>
    </Card>}
    {courseEnabled&&<Card>
      <SectionTitle title="الدورات والتسجيل" hint="إدارة الدورات التدريبية وقوائم المتدربين"/>
      {canOperate&&<form onSubmit={createCourse} className="grid gap-2 sm:grid-cols-2">
        <input required minLength={2} value={courseTitle} onChange={e=>setCourseTitle(e.target.value)} placeholder="اسم الدورة" className={field}/>
        <input value={courseTrainer} onChange={e=>setCourseTrainer(e.target.value)} placeholder="اسم المدرب" className={field}/>
        <label className="space-y-1 text-xs text-muted-foreground">تاريخ البداية<input type="date" value={courseStart} onChange={e=>setCourseStart(e.target.value)} className={field}/></label>
        <label className="space-y-1 text-xs text-muted-foreground">تاريخ النهاية<input type="date" value={courseEnd} onChange={e=>setCourseEnd(e.target.value)} className={field}/></label>
        <input type="number" min="0" step="0.01" value={courseFee} onChange={e=>setCourseFee(e.target.value)} placeholder="رسوم الدورة بالدينار" className={field}/>
        <input type="number" min="1" step="1" value={courseCapacity} onChange={e=>setCourseCapacity(e.target.value)} placeholder="السعة (اختياري)" className={field}/>
        <textarea value={courseDescription} onChange={e=>setCourseDescription(e.target.value)} placeholder="وصف الدورة" rows={2} className={field+" sm:col-span-2"}/>
        <button disabled={busy} className={btn+" sm:col-span-2"}>＋ إنشاء دورة</button>
      </form>}
      {canOperate&&courses.length>0&&<form onSubmit={addEnrollment} className="mt-4 grid gap-2 sm:grid-cols-3"><select required value={enrollCourse} onChange={e=>setEnrollCourse(e.target.value)} className={field}><option value="">اختر الدورة</option>{courses.filter(course=>course.status==="open").map(course=><option key={course.id} value={course.id}>{course.title}</option>)}</select><input required minLength={2} value={studentName} onChange={e=>setStudentName(e.target.value)} placeholder="اسم المتدرب" className={field}/><input value={studentPhone} onChange={e=>setStudentPhone(e.target.value)} placeholder="رقم الهاتف" className={field}/><button disabled={busy} className={btn+" sm:col-span-3"}>تسجيل متدرب</button></form>}
      <div className="mt-4 space-y-3">{courses.map(course=><div key={course.id} className="rounded-xl border p-3"><div className="flex flex-wrap justify-between gap-2"><strong className="text-sm">{course.title}</strong><Pill tone={course.status==="open"?"success":"muted"}>{course.status==="open"?"التسجيل مفتوح":course.status==="full"?"مكتملة":course.status==="completed"?"منتهية":course.status==="cancelled"?"ملغاة":"مسودة"}</Pill></div><p className="mt-1 text-xs text-muted-foreground">{course.trainer_name||"بدون مدرب محدد"} · {course.starts_on||"موعد غير محدد"}{course.ends_on?" إلى "+course.ends_on:""} · الرسوم {money(course.fee,course.currency_code)}</p><p className="mt-2 text-xs">المتدربون: {enrollments.filter(row=>row.course_id===course.id&&row.status!=="cancelled").length}{course.capacity?" / "+course.capacity:""}</p>{canOperate&&<select value={course.status} onChange={async e=>{const {error:e2}=await supabase.from("company_courses").update({status:e.target.value,updated_at:new Date().toISOString()}).eq("id",course.id).eq("company_id",membership!.companyId);if(e2)setError(getArabicErrorMessage(e2));else await load();}} className={field+" mt-2"}><option value="draft">مسودة</option><option value="open">التسجيل مفتوح</option><option value="full">مكتملة</option><option value="completed">منتهية</option><option value="cancelled">ملغاة</option></select>}</div>)}{!courses.length&&<p className="py-4 text-center text-xs text-muted-foreground">لا توجد دورات مسجلة بعد.</p>}</div>
    </Card>}
    <Card><SectionTitle title="الشكاوى" hint="نظام التذاكر الحالي معتمد لمعالجة الشكاوى"/>
      <a href="/tickets" className="inline-block text-sm font-semibold text-primary">فتح مركز الشكاوى والتذاكر ←</a>
    </Card>
    {manager&&<Card><SectionTitle title="مركز قرارات المدير" hint="تسجيل القرارات ومراجعتها والموافقة عليها"/>
      <form onSubmit={e=>{e.preventDefault();void saveRecord("decision",{title:decisionTitle,rationale:decisionRationale,priority:decisionPriority});setDecisionTitle("");setDecisionRationale("");}} className="grid gap-2 sm:grid-cols-2"><input required value={decisionTitle} onChange={e=>setDecisionTitle(e.target.value)} placeholder="عنوان القرار المقترح" className={field}/><select value={decisionPriority} onChange={e=>setDecisionPriority(e.target.value)} className={field}><option value="normal">عادي</option><option value="high">مهم</option><option value="urgent">عاجل</option></select><textarea value={decisionRationale} onChange={e=>setDecisionRationale(e.target.value)} placeholder="الأسباب والتفاصيل" className={field}/><button disabled={busy} className={btn}>إضافة إلى قائمة القرارات</button></form>
      <div className="mt-4 space-y-2">{decisions.map(d=><div key={d.id} className="rounded-lg border p-3"><div className="flex flex-wrap justify-between gap-2 text-xs"><strong>{d.title}</strong><Pill tone={d.status==="approved"||d.status==="done"?"success":d.status==="rejected"?"danger":"warning"}>{d.status==="pending"?"بانتظار القرار":d.status==="approved"?"موافق عليه":d.status==="rejected"?"مرفوض":"منجز"}</Pill></div>{d.rationale&&<p className="mt-2 text-xs text-muted-foreground">{d.rationale}</p>}{d.status==="pending"&&<div className="mt-3 flex gap-2"><button disabled={busy} onClick={()=>void decide(d.id,"approved")} className="rounded-lg bg-success/10 px-3 py-2 text-xs">موافقة</button><button disabled={busy} onClick={()=>void decide(d.id,"rejected")} className="rounded-lg bg-destructive/10 px-3 py-2 text-xs">رفض</button></div>}</div>)}{!decisions.length&&<p className="text-xs text-muted-foreground">لا توجد قرارات مسجلة.</p>}</div>
    </Card>}
  </Page>;
}

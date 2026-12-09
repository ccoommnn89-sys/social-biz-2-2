import { createFileRoute } from "@tanstack/react-router";
import { Fingerprint, Clock3, MapPin, CalendarDays, CheckCircle2 } from "lucide-react";
import { getArabicErrorMessage } from "@/lib/error-messages";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Card, Page, PageHeader, Pill, SectionTitle } from "@/components/app/ui";
import { useAuth } from "@/lib/auth";
import { useRole } from "@/lib/role";
import { supabase } from "@/lib/supabase";
import { recordAudit } from "@/lib/audit";
import { pageHead } from "@/lib/seo";

export const Route = createFileRoute("/attendance")({
  head: () => pageHead("الحضور والانصراف", "بصمة إلكترونية بلا موقع أو بصمة حضورية ضمن نطاق GPS."),
  component: AttendancePage,
});

type Site = { id: string; name: string; latitude: number; longitude: number; radius_meters: number; is_active: boolean };
type Member = { user_id: string; role: string; employee_type: "electronic" | "onsite"; display_name: string; username: string | null };
type Compensation = { user_id: string; daily_wage: number; scheduled_minutes: number; currency_code: "IQD" | "USD"; late_grace_minutes: number; late_deduction_amount: number };
type ShiftSchedule = { id?: string; user_id: string; day_of_week: number; is_working_day: boolean; start_time: string | null; end_time: string | null };
type ShiftDraft = { is_working_day: boolean; start_time: string; end_time: string };
const weekDays = [{ value: 0, label: "الأحد" }, { value: 1, label: "الاثنين" }, { value: 2, label: "الثلاثاء" }, { value: 3, label: "الأربعاء" }, { value: 4, label: "الخميس" }, { value: 5, label: "الجمعة" }, { value: 6, label: "السبت" }];
const emptyShiftDraft = (): Record<number, ShiftDraft> => Object.fromEntries(weekDays.map((day) => [day.value, { is_working_day: false, start_time: "", end_time: "" }]));
type SurpriseCheck = { id: string; recipient_id: string; requested_at: string; responded_at: string | null; status: "pending" | "responded" };
type Attendance = {
  id: string; user_id: string; site_id: string | null; work_date: string; check_in_at: string;
  check_in_distance_m: number | null; check_out_at: string | null; check_out_distance_m: number | null;
  worked_minutes: number | null; earned_amount: number | null; currency_code: "IQD" | "USD"; late_minutes: number; late_deduction_amount: number;
};
const roleName = (role: string) => role === "manager" ? "مدير" : role === "supervisor" ? "مشرف" : "موظف";
const money = (value: number | null | undefined, currency: string) =>
  new Intl.NumberFormat("ar-IQ", { maximumFractionDigits: 0 }).format(Number(value ?? 0)) + (currency === "USD" ? " $": " د.ع");
const baghdadDate = () => {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Baghdad", year: "numeric", month: "2-digit", day: "2-digit",
  }).formatToParts(new Date());
  const part = (type: string) => parts.find((item) => item.type === type)?.value ?? "";
  return `${part("year")}-${part("month")}-${part("day")}`;
};
function getPosition(): Promise<{ latitude: number; longitude: number; accuracy: number }> {
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation) { reject(new Error("المتصفح لا يدعم تحديد الموقع.")); return; }
    navigator.geolocation.getCurrentPosition(
      (position) => {
        if (position.coords.accuracy > 100) {
          reject(new Error(`دقة GPS ضعيفة (حوالي ${Math.round(position.coords.accuracy)} متر). تحرك إلى مكان مفتوح وحاول مرة ثانية.`));
          return;
        }
        resolve({
          latitude: position.coords.latitude,
          longitude: position.coords.longitude,
          accuracy: position.coords.accuracy,
        });
      },
      (error) => {
        const message = error.code === 1 ? "اسمح للموقع بالوصول إلى موقعك من إعدادات المتصفح." :
          error.code === 2 ? "تعذر تحديد موقعك حالياً. تأكد من تشغيل GPS." :
          "انتهت مهلة تحديد الموقع. حاول مرة أخرى.";
        reject(new Error(message));
      },
      { enableHighAccuracy: true, timeout: 20000, maximumAge: 0 },
    );
  });
}

export function AttendancePage() {
  const { membership, user } = useAuth();
  const isElectronic = membership?.employeeType === "electronic";
  const { role } = useRole();
  const isManager = role === "manager";
  const canViewTeam = role === "manager" || role === "supervisor";
  const [sites, setSites] = useState<Site[]>([]);
  const [members, setMembers] = useState<Member[]>([]);
  const [compensations, setCompensations] = useState<Compensation[]>([]);
  const [shiftSchedules, setShiftSchedules] = useState<ShiftSchedule[]>([]);
  const [shiftDraft, setShiftDraft] = useState<Record<number, ShiftDraft>>(emptyShiftDraft);
  const [records, setRecords] = useState<Attendance[]>([]);
  const [selectedSite, setSelectedSite] = useState("");
  const [selectedMember, setSelectedMember] = useState("");
  const [siteName, setSiteName] = useState("");
  const [siteLat, setSiteLat] = useState("");
  const [siteLon, setSiteLon] = useState("");
  const [siteRadius, setSiteRadius] = useState("100");
  const [dailyWage, setDailyWage] = useState("20000");
  const [scheduledHours, setScheduledHours] = useState("8");
  const [currency, setCurrency] = useState<"IQD" | "USD">("IQD");
  const [lateGraceMinutes, setLateGraceMinutes] = useState("0");
  const [lateDeductionAmount, setLateDeductionAmount] = useState("0");
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [surpriseChecks, setSurpriseChecks] = useState<SurpriseCheck[]>([]);
  const [surpriseBusy, setSurpriseBusy] = useState(false);

  const load = useCallback(async () => {
    if (!membership || !user) return;
    setLoading(true);
    setError("");
    const siteQuery = supabase.from("attendance_sites")
      .select("id,name,latitude,longitude,radius_meters,is_active")
      .eq("company_id", membership.companyId).order("created_at", { ascending: false });
    const recordsQuery = supabase.from("attendance_records")
      .select("id,user_id,site_id,work_date,check_in_at,check_in_distance_m,check_out_at,check_out_distance_m,worked_minutes,earned_amount,currency_code,late_minutes,late_deduction_amount")
      .eq("company_id", membership.companyId).order("work_date", { ascending: false }).limit(100);
    const memberQuery = canViewTeam
      ? supabase.from("company_members").select("user_id,role,employee_type").eq("company_id", membership.companyId)
      : Promise.resolve({ data: [{ user_id: user.id, role }], error: null } as any);
    const compensationQuery = supabase.from("employee_compensation")
      .select("user_id,daily_wage,scheduled_minutes,currency_code,late_grace_minutes,late_deduction_amount").eq("company_id", membership.companyId);
    const shiftQuery = supabase.from("employee_shift_schedules")
      .select("id,user_id,day_of_week,is_working_day,start_time,end_time").eq("company_id", membership.companyId);
    const [siteResult, recordResult, memberResult, compensationResult, shiftResult] = await Promise.all([
      siteQuery, recordsQuery, memberQuery, compensationQuery, shiftQuery,
    ]);
    if (siteResult.error || recordResult.error || memberResult.error || compensationResult.error || shiftResult.error) {
      setError(siteResult.error?.message ?? recordResult.error?.message ?? memberResult.error?.message ?? compensationResult.error?.message ?? shiftResult.error?.message ?? "تعذر تحميل بيانات الدوام.");
      setLoading(false);
      return;
    }
    const memberRows = memberResult.data ?? [];
    const ids = memberRows.map((item: { user_id: string }) => item.user_id);
    const { data: profiles, error: profileError } = ids.length
      ? await supabase.from("profiles").select("id,display_name,username").in("id", ids)
      : { data: [], error: null };
    if (profileError) setError(getArabicErrorMessage(profileError));
    setMembers(memberRows.map((item: { user_id: string; role: string; employee_type?: string }) => ({
      user_id: item.user_id,
      role: item.role,
      employee_type: item.employee_type === "electronic" ? "electronic" : "onsite",
      display_name: profiles?.find((profile) => profile.id === item.user_id)?.display_name || "عضو فريق",
      username: profiles?.find((profile) => profile.id === item.user_id)?.username ?? null,
    })));
    setSites((siteResult.data ?? []) as Site[]);
    setRecords((recordResult.data ?? []) as Attendance[]);
    setCompensations((compensationResult.data ?? []) as Compensation[]);
    setShiftSchedules((shiftResult.data ?? []) as ShiftSchedule[]);
    if (!selectedSite && siteResult.data?.length) setSelectedSite(siteResult.data.find((site) => site.is_active)?.id ?? "");
    if (!selectedMember && ids.length) setSelectedMember(isManager ? ids.find((id: string) => id !== user.id) ?? ids[0] : user.id);
    setLoading(false);
  }, [membership, user, role, canViewTeam, isManager, selectedSite, selectedMember]);

  useEffect(() => { void load(); }, [load]);

  const loadSurpriseChecks = useCallback(async () => {
    if (!membership || !user) return;
    const query = supabase.from("attendance_surprise_checks").select("id,recipient_id,requested_at,responded_at,status").eq("company_id", membership.companyId).order("requested_at", { ascending: false }).limit(100);
    const { data, error: queryError } = await query;
    if (queryError) { setError(getArabicErrorMessage(queryError)); return; }
    setSurpriseChecks((data ?? []) as SurpriseCheck[]);
  }, [membership, user]);
  useEffect(() => { void loadSurpriseChecks(); }, [loadSurpriseChecks]);

  async function sendSurpriseAttendance() {
    if (!membership || !isManager || surpriseBusy) return;
    if (!window.confirm("إرسال طلب بصمة مفاجئة الآن إلى جميع الموظفين والمشرفين؟")) return;
    setSurpriseBusy(true); setError(""); setNotice("");
    const { data, error: sendError } = await supabase.rpc("send_company_surprise_attendance", { p_company_id: membership.companyId });
    if (sendError) setError(getArabicErrorMessage(sendError));
    else { const count = Number((data as any)?.[0]?.recipient_count ?? 0); setNotice("تم إرسال طلب البصمة المفاجئة إلى " + count + " من الموظفين والمشرفين."); await loadSurpriseChecks(); }
    setSurpriseBusy(false);
  }

  async function respondSurpriseAttendance(id: string) {
    setSurpriseBusy(true); setError("");
    const { error: responseError } = await supabase.rpc("respond_surprise_attendance", { p_check_id: id });
    if (responseError) setError(getArabicErrorMessage(responseError));
    else { setNotice("تم تأكيد استجابتك لطلب البصمة المفاجئة."); await loadSurpriseChecks(); }
    setSurpriseBusy(false);
  }

  const todayRecord = useMemo(
    () => records.find((record) => record.user_id === user?.id && record.work_date === baghdadDate()),
    [records, user],
  );
  const openRecord = Boolean(todayRecord && !todayRecord.check_out_at);
  const ownCompensation = compensations.find((item) => item.user_id === user?.id);
  const selectedCompensation = compensations.find((item) => item.user_id === selectedMember);
  const ownShifts = shiftSchedules.filter((item) => item.user_id === user?.id).sort((a, b) => a.day_of_week - b.day_of_week);
  const selectedShifts = shiftSchedules.filter((item) => item.user_id === selectedMember).sort((a, b) => a.day_of_week - b.day_of_week);
  const activeSites = sites.filter((site) => site.is_active);
  const visibleRecords = canViewTeam ? records : records.filter((record) => record.user_id === user?.id);

  useEffect(() => {
    const next = emptyShiftDraft();
    for (const item of selectedShifts) {
      next[item.day_of_week] = {
        is_working_day: item.is_working_day,
        start_time: item.start_time?.slice(0, 5) ?? "09:00",
        end_time: item.end_time?.slice(0, 5) ?? "17:00",
      };
    }
    setShiftDraft(next);
  }, [selectedMember, selectedShifts.map((item) => [item.day_of_week, item.is_working_day, item.start_time, item.end_time].join(":")).join("|")]);

  useEffect(() => {
    if (!selectedCompensation) return;
    setDailyWage(String(selectedCompensation.daily_wage));
    setScheduledHours(String(selectedCompensation.scheduled_minutes / 60));
    setCurrency(selectedCompensation.currency_code);
    setLateGraceMinutes(String(selectedCompensation.late_grace_minutes ?? 0));
    setLateDeductionAmount(String(selectedCompensation.late_deduction_amount ?? 0));
  }, [selectedCompensation?.user_id, selectedCompensation?.daily_wage, selectedCompensation?.scheduled_minutes, selectedCompensation?.currency_code, selectedCompensation?.late_grace_minutes, selectedCompensation?.late_deduction_amount]);

  async function captureSitePosition() {
    setError(""); setNotice("");
    try {
      const position = await getPosition();
      setSiteLat(position.latitude.toFixed(6));
      setSiteLon(position.longitude.toFixed(6));
      setNotice("تم التقاط إحداثيات موقعك. راجعها واحفظ الموقع.");
    } catch (err) {
      setError(getArabicErrorMessage(err, "تعذر تحديد الموقع."));
    }
  }

  async function addSite(event: React.FormEvent) {
    event.preventDefault();
    if (!membership || !isManager) return;
    const latitude = Number(siteLat), longitude = Number(siteLon), radius = Number(siteRadius);
    if (!siteName.trim() || !Number.isFinite(latitude) || !Number.isFinite(longitude) ||
        latitude < -90 || latitude > 90 || longitude < -180 || longitude > 180 ||
        !Number.isInteger(radius) || radius < 20 || radius > 2000) {
      setError("تأكد من اسم الموقع والإحداثيات ونصف القطر (من 20 إلى 2000 متر).");
      return;
    }
    setBusy(true); setError(""); setNotice("");
    const { error: insertError } = await supabase.from("attendance_sites").insert({
      company_id: membership.companyId, name: siteName.trim(),
      latitude, longitude, radius_meters: radius, is_active: true,
    });
    if (insertError) setError(getArabicErrorMessage(insertError));
    else {
      await recordAudit(membership.companyId, "إضافة موقع بصمة", "attendance_site");
      setSiteName(""); setSiteLat(""); setSiteLon(""); setSiteRadius("100");
      setNotice("تم حفظ موقع العمل ونطاق البصمة.");
      await load();
    }
    setBusy(false);
  }

  async function toggleSite(site: Site) {
    if (!isManager) return;
    const { error: updateError } = await supabase.from("attendance_sites")
      .update({ is_active: !site.is_active }).eq("id", site.id).eq("company_id", membership!.companyId);
    if (updateError) setError(getArabicErrorMessage(updateError));
    else { setNotice(site.is_active ? "تم إيقاف موقع البصمة." : "تم تفعيل موقع البصمة."); await load(); }
  }

  async function saveCompensation(event: React.FormEvent) {
    event.preventDefault();
    if (!membership || !isManager || !selectedMember) return;
    const wage = Number(dailyWage), hours = Number(scheduledHours);
    const grace = Number(lateGraceMinutes), lateDeduction = Number(lateDeductionAmount);
    if (!Number.isFinite(wage) || wage < 0 || !Number.isFinite(hours) || hours <= 0 || hours > 24 || !Number.isInteger(grace) || grace < 0 || grace > 240 || !Number.isFinite(lateDeduction) || lateDeduction < 0) {
      setError("تأكد من الأجر والساعات وفترة السماح (0–240 دقيقة) ومبلغ خصم التأخير.");
      return;
    }
    setBusy(true); setError(""); setNotice("");
    const { error: saveError } = await supabase.from("employee_compensation").upsert({
      company_id: membership.companyId, user_id: selectedMember,
      daily_wage: wage, scheduled_minutes: Math.round(hours * 60), currency_code: currency,
      late_grace_minutes: grace, late_deduction_amount: lateDeduction,
    }, { onConflict: "company_id,user_id" });
    if (saveError) setError(getArabicErrorMessage(saveError));
    else {
      await recordAudit(membership.companyId, "تحديث أجر وساعات دوام", "employee_compensation", selectedMember);
      setNotice("تم حفظ الأجر اليومي وساعات الدوام.");
      await load();
    }
    setBusy(false);
  }

  async function saveWeeklyShifts(event: React.FormEvent) {
    event.preventDefault();
    if (!membership || !isManager || !selectedMember) return;
    for (const day of weekDays) {
      const shift = shiftDraft[day.value];
      if (shift.is_working_day && (!shift.start_time || !shift.end_time || shift.start_time === shift.end_time)) {
        setError("حدد وقت بداية ونهاية مختلف لكل يوم دوام، أو اجعل اليوم عطلة.");
        return;
      }
    }
    setBusy(true); setError(""); setNotice("");
    const rows = weekDays.map((day) => {
      const shift = shiftDraft[day.value];
      return {
        company_id: membership.companyId, user_id: selectedMember, day_of_week: day.value,
        is_working_day: shift.is_working_day,
        start_time: shift.is_working_day ? shift.start_time : null,
        end_time: shift.is_working_day ? shift.end_time : null,
      };
    });
    const { error: saveError } = await supabase.from("employee_shift_schedules")
      .upsert(rows, { onConflict: "company_id,user_id,day_of_week" });
    if (saveError) setError(getArabicErrorMessage(saveError));
    else {
      await recordAudit(membership.companyId, "تحديث جدول شفتات الموظف", "employee_shift_schedules", selectedMember);
      setNotice("تم حفظ جدول الشفتات الأسبوعي للموظف.");
      await load();
    }
    setBusy(false);
  }

  async function punch(kind: "in" | "out") {
    if (!membership) return;
    if (!isElectronic && kind === "in" && !selectedSite) { setError("المدير لم يحدد موقع عمل فعال بعد."); return; }
    setBusy(true); setError(""); setNotice("");
    try {
      let data: unknown;
      let punchError: { message: string } | null = null;
      if (isElectronic) {
        const result = kind === "in"
          ? await supabase.rpc("attendance_electronic_punch_in", { p_company_id: membership.companyId })
          : await supabase.rpc("attendance_electronic_punch_out", { p_company_id: membership.companyId });
        data = result.data;
        punchError = result.error;
      } else {
        const position = await getPosition();
        const result = kind === "in"
          ? await supabase.rpc("attendance_punch_in", { p_company_id: membership.companyId, p_site_id: selectedSite, p_lat: position.latitude, p_lon: position.longitude })
          : await supabase.rpc("attendance_punch_out", { p_company_id: membership.companyId, p_lat: position.latitude, p_lon: position.longitude });
        data = result.data;
        punchError = result.error;
      }
      if (punchError) throw punchError;
      if (!data) throw new Error("لم يرجع النظام سجل البصمة. حدّث الصفحة وحاول مجدداً.");
      setNotice(kind === "in" ? "تم تسجيل بصمة الدخول بنجاح." : "تم تسجيل بصمة الخروج وحساب مستحقاتك.");
      await load();
    } catch (err) {
      setError(getArabicErrorMessage(err, "تعذر تسجيل البصمة."));
    } finally {
      setBusy(false);
    }
  }

  const timeLabel = (value: string | null) => value
    ? new Date(value).toLocaleTimeString("ar-IQ", { timeZone: "Asia/Baghdad", hour: "2-digit", minute: "2-digit" })
    : "—";
  const statusLabel = todayRecord?.check_out_at ? "اكتمل دوامك اليوم" : openRecord ? "أنت على رأس العمل" : "بانتظار تسجيل الدخول";

  return <Page>
    <section className="relative isolate overflow-hidden rounded-[1.75rem] border border-emerald-900/10 bg-gradient-to-br from-[#063b32] via-[#075b49] to-[#0b8064] p-5 text-white shadow-xl sm:p-7">
      <div aria-hidden="true" className="pointer-events-none absolute -end-12 -top-16 size-56 rounded-full bg-emerald-300/15 blur-3xl" />
      <div aria-hidden="true" className="pointer-events-none absolute -bottom-24 start-1/4 size-64 rounded-full bg-teal-200/10 blur-3xl" />
      <div className="relative flex flex-wrap items-center justify-between gap-4">
        <div className="min-w-0">
          <p dir="ltr" className="text-[10px] font-extrabold tracking-[0.24em] text-emerald-200">MADARIK · TEAM</p>
          <h1 className="mt-2 text-2xl font-black sm:text-3xl">الحضور والانصراف</h1>
          <p className="mt-2 max-w-lg text-xs leading-6 text-emerald-50/75">{isElectronic ? "سجّل وقت دخولك وخروجك إلكترونياً." : "سجّل حضورك من موقع العمل المعتمد بعد تفعيل GPS."}</p>
        </div>
        <div className="flex items-center gap-2 rounded-xl border border-white/15 bg-white/10 px-3 py-2 text-xs font-semibold text-emerald-50 backdrop-blur">
          <CalendarDays className="size-4 text-emerald-200" />
          <span>{baghdadDate()}</span>
        </div>
      </div>

      <div className="relative mt-6 grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(250px,0.8fr)] lg:items-center">
        <div className="flex flex-col items-center gap-4 rounded-2xl border border-white/10 bg-white/[0.07] p-5 text-center backdrop-blur-sm sm:p-6">
          <div className="grid size-16 place-items-center rounded-2xl border border-emerald-200/20 bg-emerald-300/10 text-emerald-100 shadow-inner">
            <Fingerprint className="size-9 text-emerald-100" strokeWidth={1.6} />
          </div>
          <div>
            <p className="text-lg font-extrabold">{todayRecord?.check_out_at ? "اكتمل دوام اليوم" : openRecord ? "أنت على رأس العمل" : "جاهز لتسجيل الحضور؟"}</p>
            <p className="mt-1 text-xs text-emerald-50/70">{busy ? "جارٍ تسجيل البصمة..." : openRecord ? "سجّل الخروج عند انتهاء دوامك" : todayRecord?.check_out_at ? "تم تسجيل الدخول والخروج لهذا اليوم" : "اضغط الزر لتسجيل بصمتك"}</p>
          </div>
          <button type="button" disabled={busy || loading || Boolean(todayRecord?.check_out_at) || (!isElectronic && !openRecord && !activeSites.length) || (!isElectronic && !openRecord && !selectedSite)}
            onClick={() => void punch(openRecord ? "out" : "in")}
            className="inline-flex min-h-14 w-full max-w-xs items-center justify-center gap-3 rounded-2xl bg-white px-6 py-4 text-sm font-black text-emerald-900 shadow-lg shadow-black/15 transition hover:-translate-y-0.5 hover:bg-emerald-50 active:translate-y-0 disabled:cursor-not-allowed disabled:opacity-50">
            {busy ? <span className="size-5 animate-spin rounded-full border-2 border-emerald-900/25 border-t-emerald-900" /> : <Fingerprint className="size-6 text-emerald-700" />}
            {busy ? "جارٍ التسجيل" : openRecord ? "تسجيل بصمة الخروج" : todayRecord?.check_out_at ? "تم إكمال البصمة" : "تسجيل بصمة الدخول"}
          </button>
          <div className="flex items-center gap-2 text-[11px] text-emerald-100/75">
            {todayRecord?.check_out_at ? <CheckCircle2 className="size-4 text-emerald-300" /> : <Clock3 className="size-4 text-amber-300" />}
            <span>{statusLabel}</span>
          </div>
        </div>

        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-1">
          <div className="rounded-2xl border border-white/10 bg-black/10 p-4">
            <div className="flex items-center justify-between gap-2">
              <span className="flex items-center gap-2 text-xs font-semibold text-emerald-100"><span className="size-2 rounded-full bg-emerald-300" /> وقت الدخول</span>
              <span className="text-[10px] text-emerald-50/55">اليوم</span>
            </div>
            <p className="mt-3 text-3xl font-black tabular-nums">{timeLabel(todayRecord?.check_in_at ?? null)}</p>
            <p className="mt-1 text-[11px] text-emerald-50/60">{todayRecord ? "تم حفظ وقت الحضور" : "لم يتم تسجيل الدخول"}</p>
          </div>
          <div className="rounded-2xl border border-white/10 bg-black/10 p-4">
            <div className="flex items-center justify-between gap-2">
              <span className="flex items-center gap-2 text-xs font-semibold text-amber-100"><span className="size-2 rounded-full bg-amber-300" /> وقت الخروج</span>
              <span className="text-[10px] text-emerald-50/55">اليوم</span>
            </div>
            <p className="mt-3 text-3xl font-black tabular-nums">{timeLabel(todayRecord?.check_out_at ?? null)}</p>
            <p className="mt-1 text-[11px] text-emerald-50/60">{todayRecord?.check_out_at ? "تم حفظ وقت الانصراف" : "بانتظار تسجيل الخروج"}</p>
          </div>
          <div className="hidden items-center justify-between rounded-2xl border border-white/10 bg-white/[0.07] px-4 py-3 text-xs sm:flex">
            <span className="flex items-center gap-2 text-emerald-50/75"><MapPin className="size-4 text-sky-200" /> طريقة التحقق</span>
            <strong className="text-emerald-100">{isElectronic ? "تسجيل إلكتروني" : "موقع العمل و GPS"}</strong>
          </div>
        </div>
      </div>
      {todayRecord?.check_out_at && <div className="relative mt-4 flex items-center justify-between gap-3 rounded-xl border border-white/10 bg-white/[0.07] px-4 py-3 text-xs">
        <span className="text-emerald-50/75">إجمالي وقت العمل</span>
        <strong className="font-bold text-white">{Math.floor((todayRecord.worked_minutes ?? 0) / 60)} ساعة و {(todayRecord.worked_minutes ?? 0) % 60} دقيقة</strong>
      </div>}
    </section>

    {isManager && <Card className="border-primary/25 bg-primary/5"><div className="flex flex-wrap items-center justify-between gap-3"><div><p className="font-bold">البصمة المفاجئة</p><p className="mt-1 text-xs text-muted-foreground">إرسال طلب فوري لكل الموظفين والمشرفين، ومتابعة من استجاب.</p></div><button type="button" disabled={surpriseBusy || !members.some((m) => m.role === "agent" || m.role === "supervisor")} onClick={() => void sendSurpriseAttendance()} className="rounded-xl bg-primary px-4 py-3 text-sm font-bold text-primary-foreground disabled:opacity-50">{surpriseBusy ? "جارٍ الإرسال..." : "إرسال بصمة مفاجئة"}</button></div><div className="mt-3 space-y-2">{surpriseChecks.slice(0, 20).map((item) => <div key={item.id} className="flex items-center justify-between rounded-xl border bg-background p-3 text-xs"><span>{members.find((m) => m.user_id === item.recipient_id)?.display_name ?? "عضو فريق"}</span><Pill tone={item.status === "responded" ? "success" : "warning"}>{item.status === "responded" ? "استجاب" : "بانتظار الاستجابة"}</Pill></div>)}</div></Card>}
    {!isManager && surpriseChecks.filter((item) => item.recipient_id === user?.id && item.status === "pending").map((item) => <Card key={item.id} className="border-warning/40 bg-warning/5"><p className="font-bold">طلب بصمة مفاجئة</p><p className="mt-1 text-xs text-muted-foreground">المدير طلب تأكيد حضورك الآن. اضغط للاستجابة.</p><button type="button" disabled={surpriseBusy} onClick={() => void respondSurpriseAttendance(item.id)} className="mt-3 w-full rounded-xl bg-primary px-4 py-3 text-sm font-bold text-primary-foreground disabled:opacity-50">{surpriseBusy ? "جارٍ التأكيد..." : "تأكيد الاستجابة"}</button></Card>)}
    {error && <p role="alert" className="rounded-2xl border border-destructive/20 bg-destructive/10 p-3 text-xs text-destructive">{error}</p>}
    {notice && <p role="status" className="rounded-2xl border border-success/20 bg-success-soft p-3 text-xs text-success">{notice}</p>}
    {!isElectronic && <div className="rounded-2xl border border-warning/30 bg-warning/5 px-4 py-3 text-xs leading-6 text-muted-foreground"><strong className="text-foreground">تنبيه الموقع:</strong> اسمح بالوصول إلى GPS، ويجب أن تكون دقته 100 متر أو أفضل. التحقق من نطاق الموقع يتم على الخادم.</div>}

    {isManager && <Card>
      <SectionTitle title="تحديد موقع العمل" hint="للمدير فقط" />
      <form onSubmit={(event) => void addSite(event)} className="grid gap-2 sm:grid-cols-2">
        <input required minLength={2} value={siteName} onChange={(event) => setSiteName(event.target.value)}
          placeholder="اسم الموقع أو الفرع" className="rounded-xl border bg-background px-3 py-3 text-sm sm:col-span-2" />
        <input required inputMode="decimal" value={siteLat} onChange={(event) => setSiteLat(event.target.value)}
          placeholder="خط العرض Latitude" className="rounded-xl border bg-background px-3 py-3 text-sm" />
        <input required inputMode="decimal" value={siteLon} onChange={(event) => setSiteLon(event.target.value)}
          placeholder="خط الطول Longitude" className="rounded-xl border bg-background px-3 py-3 text-sm" />
        <input required type="number" min="20" max="2000" value={siteRadius} onChange={(event) => setSiteRadius(event.target.value)}
          placeholder="نصف القطر بالمتر" className="rounded-xl border bg-background px-3 py-3 text-sm" />
        <button type="button" disabled={busy} onClick={() => void captureSitePosition()}
          className="rounded-xl border px-4 py-3 text-sm font-semibold disabled:opacity-50">استخدم موقعي الحالي</button>
        <button disabled={busy} className="rounded-xl bg-primary px-4 py-3 text-sm font-bold text-primary-foreground disabled:opacity-50 sm:col-span-2">
          {busy ? "جارٍ الحفظ..." : "حفظ موقع العمل"}
        </button>
      </form>
      <div className="mt-4 space-y-2">
        {sites.map((site) => <div key={site.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border p-3">
          <div><p className="text-sm font-semibold">{site.name}</p><p className="mt-1 text-[11px] text-muted-foreground" dir="ltr">{site.latitude.toFixed(5)}, {site.longitude.toFixed(5)} · {site.radius_meters} m</p></div>
          <div className="flex items-center gap-2"><Pill tone={site.is_active ? "success" : "muted"}>{site.is_active ? "فعال" : "متوقف"}</Pill>
            <button type="button" disabled={busy} onClick={() => void toggleSite(site)} className="rounded-lg border px-3 py-2 text-xs">{site.is_active ? "إيقاف" : "تفعيل"}</button>
          </div>
        </div>)}
      </div>
    </Card>}

    {isManager && <Card>
      <SectionTitle title="جدول شفتات الموظف" hint="تحديد وقت الحضور والانصراف لكل يوم" />
      <form onSubmit={(event) => void saveWeeklyShifts(event)} className="space-y-3">
        <select required value={selectedMember} onChange={(event) => setSelectedMember(event.target.value)}
          className="w-full rounded-xl border bg-background px-3 py-3 text-sm">
          <option value="">اختر الموظف أو المشرف</option>
          {members.map((member) => <option key={member.user_id} value={member.user_id}>{member.display_name} · {roleName(member.role)}</option>)}
        </select>
        <div className="space-y-2">
          {weekDays.map((day) => {
            const shift = shiftDraft[day.value];
            return <div key={day.value} className="grid grid-cols-[auto_1fr_1fr] items-center gap-2 rounded-xl border p-3">
              <label className="flex min-w-[82px] items-center gap-2 text-xs font-bold">
                <input type="checkbox" checked={shift.is_working_day} onChange={(event) => setShiftDraft((current) => ({ ...current, [day.value]: { ...current[day.value], is_working_day: event.target.checked } }))} />
                {day.label}
              </label>
              <label className="text-[10px] text-muted-foreground">من
                <input aria-label={day.label + " وقت الحضور"} type="time" disabled={!shift.is_working_day} value={shift.start_time} onChange={(event) => setShiftDraft((current) => ({ ...current, [day.value]: { ...current[day.value], start_time: event.target.value } }))} className="mt-1 w-full rounded-lg border bg-background px-2 py-2 text-sm text-foreground disabled:opacity-40" />
              </label>
              <label className="text-[10px] text-muted-foreground">إلى
                <input aria-label={day.label + " وقت الانصراف"} type="time" disabled={!shift.is_working_day} value={shift.end_time} onChange={(event) => setShiftDraft((current) => ({ ...current, [day.value]: { ...current[day.value], end_time: event.target.value } }))} className="mt-1 w-full rounded-lg border bg-background px-2 py-2 text-sm text-foreground disabled:opacity-40" />
              </label>
            </div>;
          })}
        </div>
        <button disabled={busy || !selectedMember} className="w-full rounded-xl bg-primary px-4 py-3 text-sm font-bold text-primary-foreground disabled:opacity-50">
          {busy ? "جارٍ حفظ جدول الشفتات..." : "حفظ جدول الشفتات"}
        </button>
      </form>
      <p className="mt-2 text-[11px] leading-5 text-muted-foreground">تقدر تخصص وقت مختلف لكل يوم وتحدد أيام العطلة. الإعداد يخص الموظف المختار فقط.</p>
    </Card>}

    {!isManager && <Card>
      <SectionTitle title="جدول شفتاتي الأسبوعي" hint="المواعيد المحددة من المدير" />
      {ownShifts.length ? <div className="space-y-2">{weekDays.map((day) => {
        const shift = ownShifts.find((item) => item.day_of_week === day.value);
        return <div key={day.value} className="flex items-center justify-between rounded-xl border p-3 text-sm">
          <span className="font-semibold">{day.label}</span>
          {shift ? shift.is_working_day
            ? <span dir="ltr" className="font-bold text-primary">{shift.start_time?.slice(0, 5)} – {shift.end_time?.slice(0, 5)}</span>
            : <Pill tone="muted">عطلة</Pill>
            : <span className="text-xs text-muted-foreground">غير محدد</span>}
        </div>;
      })}</div> : <p className="rounded-xl border border-dashed p-4 text-center text-xs text-muted-foreground">لم يحدد المدير جدول شفتاتك بعد.</p>}
    </Card>}

    {isManager && <Card>
      <SectionTitle title="الأجر اليومي وساعات الدوام" hint="تحديد مستحقات كل موظف" />
      <form onSubmit={(event) => void saveCompensation(event)} className="grid gap-2 sm:grid-cols-2">
        <select required value={selectedMember} onChange={(event) => setSelectedMember(event.target.value)}
          className="rounded-xl border bg-background px-3 py-3 text-sm sm:col-span-2">
          <option value="">اختر الموظف أو المشرف</option>
          {members.map((member) => <option key={member.user_id} value={member.user_id}>{member.display_name} · {roleName(member.role)}</option>)}
        </select>
        <input required type="number" min="0" step="1" value={dailyWage} onChange={(event) => setDailyWage(event.target.value)}
          placeholder="الأجر اليومي" className="rounded-xl border bg-background px-3 py-3 text-sm" />
        <input required type="number" min="0.25" max="24" step="0.25" value={scheduledHours} onChange={(event) => setScheduledHours(event.target.value)}
          placeholder="ساعات الدوام" className="rounded-xl border bg-background px-3 py-3 text-sm" />
        <select value={currency} onChange={(event) => setCurrency(event.target.value as "IQD" | "USD")}
          className="rounded-xl border bg-background px-3 py-3 text-sm">
          <option value="IQD">دينار عراقي</option><option value="USD">دولار</option>
        </select>
        <label className="text-xs text-muted-foreground">فترة السماح للتأخير بالدقائق
          <input type="number" min="0" max="240" step="1" value={lateGraceMinutes} onChange={(event) => setLateGraceMinutes(event.target.value)} className="mt-1 w-full rounded-xl border bg-background px-3 py-3 text-sm text-foreground" />
        </label>
        <label className="text-xs text-muted-foreground">خصم التأخير عن كل يوم بالدينار/الدولار
          <input type="number" min="0" step="1" value={lateDeductionAmount} onChange={(event) => setLateDeductionAmount(event.target.value)} className="mt-1 w-full rounded-xl border bg-background px-3 py-3 text-sm text-foreground" />
        </label>
        <button disabled={busy || !selectedMember} className="rounded-xl bg-primary px-4 py-3 text-sm font-bold text-primary-foreground disabled:opacity-50 sm:col-span-2">
          {busy ? "جارٍ الحفظ..." : "حفظ الأجر والدوام"}
        </button>
      </form>
      <p className="mt-3 text-[11px] leading-5 text-muted-foreground">يُحسب الاستحقاق بالدقيقة، ثم يُخصم مبلغ التأخير الذي حدده المدير إذا تجاوز الموظف فترة السماح. لا يُحتسب يوم بلا بصمة، ولا يُخصم عن الإجازة المعتمدة.</p>
    </Card>}

    <section>
      <SectionTitle title={canViewTeam ? "سجل حضور الفريق" : "سجل حضوري"} hint={loading ? "جارٍ التحميل..." : visibleRecords.length + " سجل"} />
      <Card className="overflow-x-auto p-0 sm:p-0">
        {visibleRecords.length ? <table className="w-full min-w-[720px] text-sm">
          <thead><tr className="border-b text-xs text-muted-foreground">
            {canViewTeam && <th className="px-4 py-3 text-start">العضو</th>}
            <th className="px-4 py-3 text-start">التاريخ</th><th className="px-4 py-3 text-start">الدخول</th>
            <th className="px-4 py-3 text-start">الخروج</th><th className="px-4 py-3 text-start">العمل</th><th className="px-4 py-3 text-start">التأخير</th><th className="px-4 py-3 text-start">الخصم</th><th className="px-4 py-3 text-start">المستحق</th>
          </tr></thead>
          <tbody className="divide-y">{visibleRecords.map((record) => {
            const member = members.find((item) => item.user_id === record.user_id);
            return <tr key={record.id}>
              {canViewTeam && <td className="px-4 py-3 font-semibold">{member?.display_name ?? "عضو فريق"} <span className="text-[10px] text-muted-foreground">({member?.employee_type === "electronic" ? "إلكتروني" : "حضوري"})</span></td>}
              <td className="px-4 py-3">{record.work_date}</td>
              <td className="px-4 py-3">{timeLabel(record.check_in_at)}</td>
              <td className="px-4 py-3">{record.check_out_at ? timeLabel(record.check_out_at) : "—"}</td>
              <td className="px-4 py-3">{record.worked_minutes == null ? "جارٍ الدوام" : `${Math.floor(record.worked_minutes / 60)} س ${record.worked_minutes % 60} د`}</td>
              <td className="px-4 py-3">{record.late_minutes > 0 ? record.late_minutes + " د" : "—"}</td>
              <td className="px-4 py-3 text-destructive">{record.late_deduction_amount > 0 ? money(record.late_deduction_amount, record.currency_code) : "—"}</td>
              <td className="px-4 py-3 font-semibold">{record.earned_amount == null ? "—" : money(record.earned_amount, record.currency_code)}</td>
            </tr>;
          })}</tbody>
        </table> : <p className="p-6 text-center text-sm text-muted-foreground">{loading ? "جارٍ التحميل..." : "لا توجد سجلات حضور بعد."}</p>}
      </Card>
    </section>
    <Card><p className="text-sm font-semibold">الصلاحيات</p><p className="mt-2 text-xs leading-6 text-muted-foreground">الموظف يرى بصماته ومستحقاته فقط. المدير يحدد المواقع والأجور وساعات الدوام. المشرف يطّلع على سجل الفريق ضمن صلاحيات الشركة. تسجيل البصمة يتم عبر إجراءات قاعدة البيانات مع التحقق من نطاق الموقع.</p></Card>
  </Page>;
}

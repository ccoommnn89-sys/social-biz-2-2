import { createFileRoute } from "@tanstack/react-router";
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
type Compensation = { user_id: string; daily_wage: number; scheduled_minutes: number; currency_code: "IQD" | "USD" };
type Attendance = {
  id: string; user_id: string; site_id: string | null; work_date: string; check_in_at: string;
  check_in_distance_m: number | null; check_out_at: string | null; check_out_distance_m: number | null;
  worked_minutes: number | null; earned_amount: number | null; currency_code: "IQD" | "USD";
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

function AttendancePage() {
  const { membership, user } = useAuth();
  const isElectronic = membership?.employeeType === "electronic";
  const { role } = useRole();
  const isManager = role === "manager";
  const canViewTeam = role === "manager" || role === "supervisor";
  const [sites, setSites] = useState<Site[]>([]);
  const [members, setMembers] = useState<Member[]>([]);
  const [compensations, setCompensations] = useState<Compensation[]>([]);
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
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const load = useCallback(async () => {
    if (!membership || !user) return;
    setLoading(true);
    setError("");
    const siteQuery = supabase.from("attendance_sites")
      .select("id,name,latitude,longitude,radius_meters,is_active")
      .eq("company_id", membership.companyId).order("created_at", { ascending: false });
    const recordsQuery = supabase.from("attendance_records")
      .select("id,user_id,site_id,work_date,check_in_at,check_in_distance_m,check_out_at,check_out_distance_m,worked_minutes,earned_amount,currency_code")
      .eq("company_id", membership.companyId).order("work_date", { ascending: false }).limit(100);
    const memberQuery = canViewTeam
      ? supabase.from("company_members").select("user_id,role,employee_type").eq("company_id", membership.companyId)
      : Promise.resolve({ data: [{ user_id: user.id, role }], error: null } as any);
    const compensationQuery = supabase.from("employee_compensation")
      .select("user_id,daily_wage,scheduled_minutes,currency_code").eq("company_id", membership.companyId);
    const [siteResult, recordResult, memberResult, compensationResult] = await Promise.all([
      siteQuery, recordsQuery, memberQuery, compensationQuery,
    ]);
    if (siteResult.error || recordResult.error || memberResult.error || compensationResult.error) {
      setError(siteResult.error?.message ?? recordResult.error?.message ?? memberResult.error?.message ?? compensationResult.error?.message ?? "تعذر تحميل بيانات الدوام.");
      setLoading(false);
      return;
    }
    const memberRows = memberResult.data ?? [];
    const ids = memberRows.map((item: { user_id: string }) => item.user_id);
    const { data: profiles, error: profileError } = ids.length
      ? await supabase.from("profiles").select("id,display_name,username").in("id", ids)
      : { data: [], error: null };
    if (profileError) setError(profileError.message);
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
    if (!selectedSite && siteResult.data?.length) setSelectedSite(siteResult.data.find((site) => site.is_active)?.id ?? "");
    if (!selectedMember && ids.length) setSelectedMember(isManager ? ids.find((id: string) => id !== user.id) ?? ids[0] : user.id);
    setLoading(false);
  }, [membership, user, role, canViewTeam, isManager, selectedSite, selectedMember]);

  useEffect(() => { void load(); }, [load]);

  const todayRecord = useMemo(
    () => records.find((record) => record.user_id === user?.id && !record.check_out_at)
      ?? records.find((record) => record.user_id === user?.id && record.work_date === baghdadDate()),
    [records, user],
  );
  const openRecord = Boolean(todayRecord && !todayRecord.check_out_at);
  const ownCompensation = compensations.find((item) => item.user_id === user?.id);
  const selectedCompensation = compensations.find((item) => item.user_id === selectedMember);
  const activeSites = sites.filter((site) => site.is_active);
  const visibleRecords = canViewTeam ? records : records.filter((record) => record.user_id === user?.id);

  useEffect(() => {
    if (!selectedCompensation) return;
    setDailyWage(String(selectedCompensation.daily_wage));
    setScheduledHours(String(selectedCompensation.scheduled_minutes / 60));
    setCurrency(selectedCompensation.currency_code);
  }, [selectedCompensation?.user_id, selectedCompensation?.daily_wage, selectedCompensation?.scheduled_minutes, selectedCompensation?.currency_code]);

  async function captureSitePosition() {
    setError(""); setNotice("");
    try {
      const position = await getPosition();
      setSiteLat(position.latitude.toFixed(6));
      setSiteLon(position.longitude.toFixed(6));
      setNotice("تم التقاط إحداثيات موقعك. راجعها واحفظ الموقع.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "تعذر تحديد الموقع.");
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
    if (insertError) setError(insertError.message);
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
    if (updateError) setError(updateError.message);
    else { setNotice(site.is_active ? "تم إيقاف موقع البصمة." : "تم تفعيل موقع البصمة."); await load(); }
  }

  async function saveCompensation(event: React.FormEvent) {
    event.preventDefault();
    if (!membership || !isManager || !selectedMember) return;
    const wage = Number(dailyWage), hours = Number(scheduledHours);
    if (!Number.isFinite(wage) || wage < 0 || !Number.isFinite(hours) || hours <= 0 || hours > 24) {
      setError("أدخل أجراً صحيحاً وساعات دوام من أكثر من صفر إلى 24 ساعة.");
      return;
    }
    setBusy(true); setError(""); setNotice("");
    const { error: saveError } = await supabase.from("employee_compensation").upsert({
      company_id: membership.companyId, user_id: selectedMember,
      daily_wage: wage, scheduled_minutes: Math.round(hours * 60), currency_code: currency,
    }, { onConflict: "company_id,user_id" });
    if (saveError) setError(saveError.message);
    else {
      await recordAudit(membership.companyId, "تحديث أجر وساعات دوام", "employee_compensation", selectedMember);
      setNotice("تم حفظ الأجر اليومي وساعات الدوام.");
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
      setError(err instanceof Error ? err.message : "تعذر تسجيل البصمة.");
    } finally {
      setBusy(false);
    }
  }

  return <Page>
    <PageHeader title={isElectronic ? "بصمة الموظف الإلكتروني" : "بصمة الموظف الحضوري"} subtitle={isElectronic ? "تسجيل حضور وانصراف من أي مكان بدون GPS أو موقع أو نطاق جغرافي." : "تسجيل حضور وانصراف من داخل نطاق موقع العمل المحدد من المدير."} />
    {!isElectronic && <div className="rounded-xl border border-warning/30 bg-warning/5 px-3 py-3 text-xs leading-6 text-muted-foreground"><strong className="text-foreground">نسخة تجريبية:</strong> يجب السماح بالموقع ودقة GPS لا تتجاوز 100 متر. فحص النطاق يتم على الخادم.</div>}
    {error && <p role="alert" className="rounded-xl bg-destructive/10 p-3 text-xs text-destructive">{error}</p>}
    {notice && <p role="status" className="rounded-xl bg-success-soft p-3 text-xs text-success">{notice}</p>}

    <Card>
      <SectionTitle title="بصمة اليوم" hint={loading ? "جارٍ التحميل..." : baghdadDate()} />
      {todayRecord ? <div className="grid gap-3 sm:grid-cols-2">
        <div className="rounded-xl bg-secondary/60 p-3">
          <p className="text-xs text-muted-foreground">وقت الدخول</p>
          <p className="mt-1 font-bold">{new Date(todayRecord.check_in_at).toLocaleTimeString("ar-IQ")}</p>
          <p className="mt-1 text-[11px] text-muted-foreground">{todayRecord.check_in_distance_m == null ? "بصمة إلكترونية — بدون تحديد موقع" : `يبعد عن الموقع ${todayRecord.check_in_distance_m} متر`}</p>
        </div>
        <div className="rounded-xl bg-secondary/60 p-3">
          <p className="text-xs text-muted-foreground">وقت الخروج</p>
          <p className="mt-1 font-bold">{todayRecord.check_out_at ? new Date(todayRecord.check_out_at).toLocaleTimeString("ar-IQ") : "لم تسجل بعد"}</p>
          {todayRecord.check_out_at && <p className="mt-1 text-[11px] text-muted-foreground">مدة العمل {todayRecord.worked_minutes ?? 0} دقيقة</p>}
        </div>
        {todayRecord.check_out_at && <div className="rounded-xl bg-primary/5 p-3 sm:col-span-2">
          <p className="text-xs text-muted-foreground">مستحق اليوم</p>
          <p className="mt-1 text-xl font-extrabold">{money(todayRecord.earned_amount, todayRecord.currency_code)}</p>
        </div>}
      </div> : <p className="text-sm text-muted-foreground">ما مسجل حضورك لهذا اليوم بعد.</p>}
      <div className="mt-4 grid gap-2 sm:grid-cols-2">
        {!isElectronic && <label className="grid gap-1 text-xs text-muted-foreground">موقع العمل
          <select value={selectedSite} onChange={(event) => setSelectedSite(event.target.value)} disabled={openRecord || !activeSites.length}
            className="rounded-xl border bg-background px-3 py-3 text-sm text-foreground">
            <option value="">اختر موقع العمل</option>
            {activeSites.map((site) => <option key={site.id} value={site.id}>{site.name} · نطاق {site.radius_meters}م</option>)}
          </select>
        </label>}
        <div className="flex items-end gap-2">
          {!todayRecord && <button type="button" disabled={busy || (!isElectronic && !activeSites.length)} onClick={() => void punch("in")}
            className="flex-1 rounded-xl bg-primary px-4 py-3 text-sm font-bold text-primary-foreground disabled:opacity-50">
            {busy ? (isElectronic ? "جارٍ التسجيل..." : "جارٍ تحديد الموقع...") : "بصمة دخول"}
          </button>}
          {openRecord && <button type="button" disabled={busy} onClick={() => void punch("out")}
            className="flex-1 rounded-xl bg-destructive px-4 py-3 text-sm font-bold text-destructive-foreground disabled:opacity-50">
            {busy ? (isElectronic ? "جارٍ التسجيل..." : "جارٍ تحديد الموقع...") : "بصمة خروج"}
          </button>}
          {todayRecord?.check_out_at && <Pill tone="success">اكتمل دوام اليوم</Pill>}
        </div>
      </div>
      {!isElectronic && !activeSites.length && <p className="mt-3 text-xs text-muted-foreground">لا يوجد موقع عمل فعال. على المدير إضافة الموقع أولاً.</p>}
      {ownCompensation && <p className="mt-3 text-xs text-muted-foreground">الأجر اليومي: {money(ownCompensation.daily_wage, ownCompensation.currency_code)} · ساعات الدوام: {(ownCompensation.scheduled_minutes / 60).toLocaleString("ar-IQ")} ساعة</p>}
    </Card>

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
        <button disabled={busy || !selectedMember} className="rounded-xl bg-primary px-4 py-3 text-sm font-bold text-primary-foreground disabled:opacity-50">
          {busy ? "جارٍ الحفظ..." : "حفظ الأجر والدوام"}
        </button>
      </form>
      <p className="mt-3 text-[11px] leading-5 text-muted-foreground">يُحسب الاستحقاق بالدقيقة: الأجر اليومي × دقائق العمل ÷ دقائق الدوام المحددة، وبحد أقصى الأجر اليومي.</p>
    </Card>}

    <section>
      <SectionTitle title={canViewTeam ? "سجل حضور الفريق" : "سجل حضوري"} hint={loading ? "جارٍ التحميل..." : visibleRecords.length + " سجل"} />
      <Card className="overflow-x-auto p-0 sm:p-0">
        {visibleRecords.length ? <table className="w-full min-w-[720px] text-sm">
          <thead><tr className="border-b text-xs text-muted-foreground">
            {canViewTeam && <th className="px-4 py-3 text-start">العضو</th>}
            <th className="px-4 py-3 text-start">التاريخ</th><th className="px-4 py-3 text-start">الدخول</th>
            <th className="px-4 py-3 text-start">الخروج</th><th className="px-4 py-3 text-start">العمل</th><th className="px-4 py-3 text-start">المستحق</th>
          </tr></thead>
          <tbody className="divide-y">{visibleRecords.map((record) => {
            const member = members.find((item) => item.user_id === record.user_id);
            return <tr key={record.id}>
              {canViewTeam && <td className="px-4 py-3 font-semibold">{member?.display_name ?? "عضو فريق"} <span className="text-[10px] text-muted-foreground">({member?.employee_type === "electronic" ? "إلكتروني" : "حضوري"})</span></td>}
              <td className="px-4 py-3">{record.work_date}</td>
              <td className="px-4 py-3">{new Date(record.check_in_at).toLocaleTimeString("ar-IQ")}</td>
              <td className="px-4 py-3">{record.check_out_at ? new Date(record.check_out_at).toLocaleTimeString("ar-IQ") : "—"}</td>
              <td className="px-4 py-3">{record.worked_minutes == null ? "جارٍ الدوام" : `${Math.floor(record.worked_minutes / 60)} س ${record.worked_minutes % 60} د`}</td>
              <td className="px-4 py-3 font-semibold">{record.earned_amount == null ? "—" : money(record.earned_amount, record.currency_code)}</td>
            </tr>;
          })}</tbody>
        </table> : <p className="p-6 text-center text-sm text-muted-foreground">{loading ? "جارٍ التحميل..." : "لا توجد سجلات حضور بعد."}</p>}
      </Card>
    </section>
    <Card><p className="text-sm font-semibold">الصلاحيات</p><p className="mt-2 text-xs leading-6 text-muted-foreground">الموظف يرى بصماته ومستحقاته فقط. المدير يحدد المواقع والأجور وساعات الدوام. المشرف يطّلع على سجل الفريق ضمن صلاحيات الشركة. تسجيل البصمة يتم عبر إجراءات قاعدة البيانات مع التحقق من نطاق الموقع.</p></Card>
  </Page>;
}

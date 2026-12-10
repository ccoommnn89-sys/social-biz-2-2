import { createFileRoute } from "@tanstack/react-router";
import { useCallback, useEffect, useState } from "react";
import { Card, Page, PageHeader, Pill, SectionTitle } from "@/components/app/ui";
import { getArabicErrorMessage } from "@/lib/error-messages";
import { useAuth } from "@/lib/auth";
import { useRole } from "@/lib/role";
import { supabase } from "@/lib/supabase";
import { recordAudit } from "@/lib/audit";
import { pageHead } from "@/lib/seo";

export const Route = createFileRoute("/shifts")({
  head: () => pageHead("الورديات والتوزيع", "جدول دوام الفريق المحفوظ."),
  component: ShiftsPage,
});

const days = ["الأحد", "الاثنين", "الثلاثاء", "الأربعاء", "الخميس", "الجمعة", "السبت"];
type Member = { user_id: string; role: string; display_name: string };
type Shift = {
  id: string;
  user_id: string;
  day_of_week: number;
  is_working_day: boolean;
  start_time: string | null;
  end_time: string | null;
  legacy_ids: string[];
  needs_sync: boolean;
  name?: string;
};

export function ShiftsPage() {
  const { membership, user } = useAuth();
  const { role } = useRole();
  const isManager = role === "manager";
  const [members, setMembers] = useState<Member[]>([]);
  const [shifts, setShifts] = useState<Shift[]>([]);
  const [selectedUser, setSelectedUser] = useState("");
  const [day, setDay] = useState("0");
  const [start, setStart] = useState("09:00");
  const [end, setEnd] = useState("17:00");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const load = useCallback(async () => {
    if (!membership || !user) return;
    setError("");

    const memberQuery = isManager
      ? supabase.from("company_members").select("user_id,role").eq("company_id", membership.companyId)
      : Promise.resolve({ data: [{ user_id: user.id, role }], error: null } as any);
    const scheduleQuery = supabase
      .from("employee_shift_schedules")
      .select("id,user_id,day_of_week,is_working_day,start_time,end_time")
      .eq("company_id", membership.companyId)
      .order("day_of_week")
      .order("start_time");
    const legacyQuery = supabase
      .from("shifts")
      .select("id,user_id,weekday,starts_at,ends_at,is_active")
      .eq("company_id", membership.companyId)
      .order("weekday")
      .order("starts_at");

    const [
      { data: memberRows, error: memberError },
      { data: scheduleRows, error: scheduleError },
      { data: legacyRows, error: legacyError },
    ] = await Promise.all([memberQuery, scheduleQuery, legacyQuery]);

    if (memberError || scheduleError || legacyError) {
      setError(getArabicErrorMessage(memberError || scheduleError || legacyError, "تعذر تحميل جداول الدوام."));
      return;
    }

    const people = memberRows ?? [];
    const ids = people.map((item: { user_id: string }) => item.user_id);
    const { data: profiles, error: profileError } = ids.length
      ? await supabase.from("profiles").select("id,display_name").in("id", ids)
      : { data: [], error: null };
    if (profileError) setError(getArabicErrorMessage(profileError));

    const mappedMembers = people.map((item: { user_id: string; role: string }) => ({
      user_id: item.user_id,
      role: item.role,
      display_name: profiles?.find((profile) => profile.id === item.user_id)?.display_name || "عضو فريق",
    }));

    const legacyByKey = new Map<string, typeof legacyRows>();
    for (const legacy of legacyRows ?? []) {
      const key = legacy.user_id + ":" + legacy.weekday;
      legacyByKey.set(key, [...(legacyByKey.get(key) ?? []), legacy]);
    }

    const canonicalKeys = new Set<string>();
    const merged: Shift[] = (scheduleRows ?? []).map((item) => {
      const key = item.user_id + ":" + item.day_of_week;
      canonicalKeys.add(key);
      const matchingLegacy = legacyByKey.get(key) ?? [];
      const activeLegacy = matchingLegacy.filter((legacy) => legacy.is_active);
      const canonicalActive = item.is_working_day;
      const sameTimes = activeLegacy.some((legacy) =>
        legacy.starts_at.slice(0, 5) === item.start_time?.slice(0, 5)
        && legacy.ends_at.slice(0, 5) === item.end_time?.slice(0, 5),
      );
      const synchronized = canonicalActive
        ? activeLegacy.length === 1 && sameTimes
        : activeLegacy.length === 0;
      return {
        ...item,
        is_working_day: canonicalActive || activeLegacy.length > 0,
        legacy_ids: matchingLegacy.map((legacy) => legacy.id),
        needs_sync: !synchronized,
        name: mappedMembers.find((person) => person.user_id === item.user_id)?.display_name
          || (item.user_id === user.id ? "أنت" : "عضو فريق"),
      };
    });

    for (const [key, legacyItems] of legacyByKey) {
      if (canonicalKeys.has(key)) continue;
      for (const legacy of legacyItems.filter((item) => item.is_active)) {
        merged.push({
          id: "legacy-" + legacy.id,
          user_id: legacy.user_id,
          day_of_week: legacy.weekday,
          is_working_day: true,
          start_time: legacy.starts_at,
          end_time: legacy.ends_at,
          legacy_ids: [legacy.id],
          needs_sync: true,
          name: mappedMembers.find((person) => person.user_id === legacy.user_id)?.display_name
            || (legacy.user_id === user.id ? "أنت" : "عضو فريق"),
        });
      }
    }

    setMembers(mappedMembers);
    setShifts(merged.sort((a, b) => a.day_of_week - b.day_of_week || (a.start_time ?? "").localeCompare(b.start_time ?? "")));
    if (isManager && !mappedMembers.some((item) => item.user_id === selectedUser)) {
      setSelectedUser(mappedMembers[0]?.user_id ?? "");
    }
  }, [membership, user, role, isManager, selectedUser]);

  useEffect(() => { void load(); }, [load]);

  async function save(event: React.FormEvent) {
    event.preventDefault();
    if (!membership || !selectedUser || !isManager) return;
    if (!start || !end || start >= end) {
      setError("يجب أن يكون وقت نهاية الوردية بعد وقت بدايتها؛ الورديات العابرة لمنتصف الليل غير مدعومة حالياً.");
      return;
    }

    setBusy(true);
    setError("");
    setNotice("");
    const canonicalSave = await supabase.from("employee_shift_schedules").upsert({
      company_id: membership.companyId,
      user_id: selectedUser,
      day_of_week: Number(day),
      is_working_day: true,
      start_time: start,
      end_time: end,
    }, { onConflict: "company_id,user_id,day_of_week" });

    if (canonicalSave.error) {
      setError(getArabicErrorMessage(canonicalSave.error, "تعذر حفظ جدول الدوام المعتمد."));
      setBusy(false);
      return;
    }

    const { data: existingLegacy, error: legacyLoadError } = await supabase.from("shifts")
      .select("id")
      .eq("company_id", membership.companyId)
      .eq("user_id", selectedUser)
      .eq("weekday", Number(day));
    if (legacyLoadError) {
      setError(getArabicErrorMessage(legacyLoadError, "تم حفظ جدول الحضور، لكن تعذر تحديث توزيع المحادثات القديم. أعد المحاولة."));
      setBusy(false);
      return;
    }

    const legacyRows = existingLegacy ?? [];
    if (legacyRows.length) {
      const { error: legacyUpdateError } = await supabase.from("shifts")
        .update({ starts_at: start, ends_at: end, is_active: true })
        .eq("company_id", membership.companyId)
        .eq("user_id", selectedUser)
        .eq("weekday", Number(day));
      if (legacyUpdateError) {
        setError(getArabicErrorMessage(legacyUpdateError, "تم حفظ جدول الحضور، لكن تعذر تحديث توزيع المحادثات القديم."));
        setBusy(false);
        return;
      }
    } else {
      const { error: legacyInsertError } = await supabase.from("shifts").insert({
        company_id: membership.companyId,
        user_id: selectedUser,
        weekday: Number(day),
        starts_at: start,
        ends_at: end,
        is_active: true,
      });
      if (legacyInsertError) {
        setError(getArabicErrorMessage(legacyInsertError, "تم حفظ جدول الحضور، لكن تعذر إضافة وردية توزيع المحادثات."));
        setBusy(false);
        return;
      }
    }

    await recordAudit(membership.companyId, "تحديث وردية وربطها بتوزيع المحادثات", "employee_shift_schedules", selectedUser);
    setNotice("تم حفظ الوردية وربطها بحساب التأخير وتوزيع المحادثات.");
    await load();
    setBusy(false);
  }

  async function disableShift(shift: Shift) {
    if (!membership || !isManager || busy) return;
    setBusy(true);
    setError("");
    setNotice("");

    const canonicalId = shift.id.startsWith("legacy-") ? null : shift.id;
    if (canonicalId) {
      const { error: updateError } = await supabase.from("employee_shift_schedules")
        .update({ is_working_day: false, start_time: null, end_time: null })
        .eq("id", canonicalId)
        .eq("company_id", membership.companyId);
      if (updateError) {
        setError(getArabicErrorMessage(updateError, "تعذر إيقاف وردية الحضور."));
        setBusy(false);
        return;
      }
    }

    if (shift.legacy_ids.length) {
      const { error: legacyError } = await supabase.from("shifts")
        .update({ is_active: false })
        .eq("company_id", membership.companyId)
        .in("id", shift.legacy_ids);
      if (legacyError) {
        setError(getArabicErrorMessage(legacyError, "تم إيقاف جدول الحضور، لكن تعذر إيقاف توزيع المحادثات."));
        setBusy(false);
        return;
      }
    }

    await recordAudit(membership.companyId, "إيقاف وردية الحضور وتوزيع المحادثات", "employee_shift_schedules", shift.id);
    setNotice("تم إيقاف الوردية في الحضور وتوزيع المحادثات مع الاحتفاظ بالسجلات.");
    await load();
    setBusy(false);
  }

  const shown = shifts.filter((shift) => shift.is_working_day && (isManager || shift.user_id === user?.id));

  return <Page>
    <PageHeader
      title="الورديات والتوزيع"
      subtitle={isManager ? "إدارة جدول الدوام المرتبط بحساب التأخير وتوزيع المحادثات." : "جدول دوامك الأسبوعي المرتبط بالحضور وتوزيع المحادثات."}
    />
    {error && <p role="alert" className="rounded-xl bg-destructive/10 p-3 text-xs text-destructive">{error}</p>}
    {notice && <p role="status" className="rounded-xl bg-success-soft p-3 text-xs text-success">{notice}</p>}

    {isManager && <Card>
      <SectionTitle title="إضافة أو تعديل وردية" hint="يتم تحديث جدول الحضور وجدول توزيع المحادثات معاً." />
      <form onSubmit={(event) => void save(event)} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        <label className="grid gap-1 text-xs text-muted-foreground">الموظف
          <select required value={selectedUser} onChange={(event) => setSelectedUser(event.target.value)} className="rounded-xl border bg-background px-3 py-3 text-sm text-foreground">
            {members.map((member) => <option key={member.user_id} value={member.user_id}>{member.display_name} · {member.role === "manager" ? "مدير" : member.role === "supervisor" ? "مشرف" : "موظف"}</option>)}
          </select>
        </label>
        <label className="grid gap-1 text-xs text-muted-foreground">اليوم
          <select value={day} onChange={(event) => setDay(event.target.value)} className="rounded-xl border bg-background px-3 py-3 text-sm text-foreground">
            {days.map((label, index) => <option key={label} value={index}>{label}</option>)}
          </select>
        </label>
        <label className="grid gap-1 text-xs text-muted-foreground">من
          <input required type="time" value={start} onChange={(event) => setStart(event.target.value)} className="rounded-xl border bg-background px-3 py-3 text-sm text-foreground" />
        </label>
        <label className="grid gap-1 text-xs text-muted-foreground">إلى
          <input required type="time" value={end} onChange={(event) => setEnd(event.target.value)} className="rounded-xl border bg-background px-3 py-3 text-sm text-foreground" />
        </label>
        <button disabled={busy || !members.length} className="self-end rounded-xl bg-primary px-4 py-3 text-sm font-bold text-primary-foreground disabled:opacity-50">
          {busy ? "جارٍ الحفظ..." : "حفظ الوردية"}
        </button>
      </form>
    </Card>}

    <section>
      <SectionTitle title={isManager ? "جدول الفريق" : "وردياتي"} hint={shown.length + " وردية فعالة"} />
      <Card className="overflow-x-auto p-0 sm:p-0">
        {shown.length ? <table className="w-full min-w-[600px] text-sm">
          <thead><tr className="border-b text-xs text-muted-foreground">
            {isManager && <th className="px-4 py-3 text-start">الموظف</th>}
            <th className="px-4 py-3 text-start">اليوم</th>
            <th className="px-4 py-3 text-start">من</th>
            <th className="px-4 py-3 text-start">إلى</th>
            {isManager && <th className="px-4 py-3 text-start">الحالة</th>}
            {isManager && <th className="px-4 py-3" />}
          </tr></thead>
          <tbody className="divide-y">{shown.map((shift) => <tr key={shift.id}>
            {isManager && <td className="px-4 py-3 font-semibold">{shift.name}</td>}
            <td className="px-4 py-3">{days[shift.day_of_week]}</td>
            <td className="px-4 py-3">{shift.start_time?.slice(0, 5) ?? "—"}</td>
            <td className="px-4 py-3">{shift.end_time?.slice(0, 5) ?? "—"}</td>
            {isManager && <td className="px-4 py-3">{shift.needs_sync ? <Pill tone="warning">يحتاج مزامنة</Pill> : <Pill tone="success">متزامن</Pill>}</td>}
            {isManager && <td className="px-4 py-3"><button disabled={busy} onClick={() => void disableShift(shift)} className="text-xs text-destructive disabled:opacity-50">إيقاف اليوم</button></td>}
          </tr>)}</tbody>
        </table> : <p className="p-6 text-center text-sm text-muted-foreground">لا توجد ورديات فعالة محفوظة بعد.</p>}
      </Card>
    </section>

    <Card>
      <div className="flex items-center justify-between gap-3">
        <p className="text-sm font-semibold">التوزيع التلقائي للمحادثات</p>
        <Pill tone="success">مفعّل في قاعدة البيانات</Pill>
      </div>
      <p className="mt-2 text-xs leading-6 text-muted-foreground">تعتمد عملية توزيع المحادثات على جدول الورديات القديم، بينما يعتمد التأخير والتنبيه على جدول الحضور الأسبوعي. هذه الصفحة تزامن الجدولين حتى لا يختلف التوزيع عن الحضور. استقبال الرسائل من المنصات نفسها ينتظر إكمال الربط الرسمي.</p>
    </Card>
  </Page>;
}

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

    const [{ data: memberRows, error: memberError }, { data: scheduleRows, error: scheduleError }] =
      await Promise.all([memberQuery, scheduleQuery]);

    if (memberError || scheduleError) {
      setError(getArabicErrorMessage(memberError || scheduleError, "تعذر تحميل جداول الدوام."));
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
    setMembers(mappedMembers);
    setShifts((scheduleRows ?? []).map((item) => ({
      ...item,
      name: mappedMembers.find((person) => person.user_id === item.user_id)?.display_name
        || (item.user_id === user.id ? "أنت" : "عضو فريق"),
    })));

    if (isManager && !mappedMembers.some((item) => item.user_id === selectedUser)) {
      setSelectedUser(mappedMembers[0]?.user_id ?? "");
    }
  }, [membership, user, role, isManager, selectedUser]);

  useEffect(() => { void load(); }, [load]);

  async function save(event: React.FormEvent) {
    event.preventDefault();
    if (!membership || !selectedUser || !isManager) return;
    if (!start || !end || start === end) {
      setError("حدد وقت بداية ونهاية مختلفين للوردية.");
      return;
    }

    setBusy(true);
    setError("");
    setNotice("");
    const { error: saveError } = await supabase.from("employee_shift_schedules").upsert({
      company_id: membership.companyId,
      user_id: selectedUser,
      day_of_week: Number(day),
      is_working_day: true,
      start_time: start,
      end_time: end,
    }, { onConflict: "company_id,user_id,day_of_week" });

    if (saveError) {
      setError(getArabicErrorMessage(saveError, "تعذر حفظ الوردية."));
    } else {
      await recordAudit(membership.companyId, "تحديث وردية موظف", "employee_shift_schedules", selectedUser);
      setNotice("تم حفظ الوردية في جدول الدوام المعتمد.");
      await load();
    }
    setBusy(false);
  }

  async function disableShift(shift: Shift) {
    if (!membership || !isManager || busy) return;
    setBusy(true);
    setError("");
    setNotice("");
    const { error: updateError } = await supabase.from("employee_shift_schedules")
      .update({ is_working_day: false, start_time: null, end_time: null })
      .eq("id", shift.id)
      .eq("company_id", membership.companyId);

    if (updateError) {
      setError(getArabicErrorMessage(updateError, "تعذر إيقاف الوردية."));
    } else {
      await recordAudit(membership.companyId, "إيقاف يوم دوام", "employee_shift_schedules", shift.id);
      setNotice("تم إيقاف يوم الدوام مع الاحتفاظ بسجل الجدول.");
      await load();
    }
    setBusy(false);
  }

  const shown = shifts.filter((shift) => shift.is_working_day && (isManager || shift.user_id === user?.id));

  return <Page>
    <PageHeader
      title="الورديات والتوزيع"
      subtitle={isManager ? "إدارة جدول الدوام الأسبوعي الذي يعتمد عليه حساب التأخير والتنبيهات." : "جدول دوامك الأسبوعي المعتمد في حساب التأخير والتنبيهات."}
    />
    {error && <p role="alert" className="rounded-xl bg-destructive/10 p-3 text-xs text-destructive">{error}</p>}
    {notice && <p role="status" className="rounded-xl bg-success-soft p-3 text-xs text-success">{notice}</p>}

    {isManager && <Card>
      <SectionTitle title="إضافة أو تعديل وردية" hint="إذا كانت للموظف وردية في اليوم نفسه، فسيتم تحديثها بدلاً من إنشاء نسخة مكررة." />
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
        {shown.length ? <table className="w-full min-w-[560px] text-sm">
          <thead><tr className="border-b text-xs text-muted-foreground">
            {isManager && <th className="px-4 py-3 text-start">الموظف</th>}
            <th className="px-4 py-3 text-start">اليوم</th>
            <th className="px-4 py-3 text-start">من</th>
            <th className="px-4 py-3 text-start">إلى</th>
            {isManager && <th className="px-4 py-3" />}
          </tr></thead>
          <tbody className="divide-y">{shown.map((shift) => <tr key={shift.id}>
            {isManager && <td className="px-4 py-3 font-semibold">{shift.name}</td>}
            <td className="px-4 py-3">{days[shift.day_of_week]}</td>
            <td className="px-4 py-3">{shift.start_time?.slice(0, 5) ?? "—"}</td>
            <td className="px-4 py-3">{shift.end_time?.slice(0, 5) ?? "—"}</td>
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
      <p className="mt-2 text-xs leading-6 text-muted-foreground">يتم توزيع المحادثة الجديدة على موظف داخل ورديته عند إدخالها للنظام، وتُراجع الإسنادات كل ٥ دقائق لنقل المحادثات عند انتهاء الدوام. استقبال الرسائل من المنصات نفسها ينتظر إكمال الربط الرسمي.</p>
    </Card>
  </Page>;
}

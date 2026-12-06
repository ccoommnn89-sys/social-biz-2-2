import { createFileRoute } from "@tanstack/react-router";
import { getArabicErrorMessage } from "@/lib/error-messages";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Card, Page, PageHeader, Pill, SectionTitle } from "@/components/app/ui";
import { useAuth } from "@/lib/auth";
import { useRole } from "@/lib/role";
import { supabase } from "@/lib/supabase";
import { recordAudit } from "@/lib/audit";
import { pageHead } from "@/lib/seo";

export const Route = createFileRoute("/tasks")({
  head: () => pageHead("إدارة المهام", "توزيع المهام ومتابعة إنجاز الفريق."),
  component: TasksPage,
});

type Task = {
  id: string; title: string; description: string | null; status: string;
  priority: string; due_at: string | null; assigned_to: string | null;
  created_at: string; completed_at: string | null;
};
type Member = { user_id: string; role: string; display_name: string | null };
const statuses = [["todo","جديدة"],["in_progress","قيد التنفيذ"],["done","مكتملة"],["cancelled","ملغاة"]] as const;
const priorities = [["low","منخفضة"],["normal","عادية"],["high","عالية"],["urgent","عاجلة"]] as const;
const statusLabel = (value: string) => statuses.find((x) => x[0] === value)?.[1] ?? value;
const priorityLabel = (value: string) => priorities.find((x) => x[0] === value)?.[1] ?? value;
const priorityTone = (value: string): "muted" | "primary" | "warning" | "danger" =>
  value === "urgent" ? "danger" : value === "high" ? "warning" : value === "normal" ? "primary" : "muted";

function TasksPage() {
  const { membership, user } = useAuth();
  const { role } = useRole();
  const canManage = role === "manager" || role === "supervisor";
  const [tasks, setTasks] = useState<Task[]>([]);
  const [members, setMembers] = useState<Member[]>([]);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [priority, setPriority] = useState("normal");
  const [dueAt, setDueAt] = useState("");
  const [assignedTo, setAssignedTo] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const load = useCallback(async () => {
    if (!membership) return;
    setLoading(true); setError("");
    let query = supabase.from("company_tasks")
      .select("id,title,description,status,priority,due_at,assigned_to,created_at,completed_at")
      .eq("company_id", membership.companyId).order("created_at", { ascending: false }).limit(300);
    if (role === "agent" && user) query = query.eq("assigned_to", user.id);
    const { data, error: fetchError } = await query;
    if (fetchError) setError(getArabicErrorMessage(fetchError));
    else setTasks((data ?? []) as Task[]);
    setLoading(false);
  }, [membership, role, user]);

  useEffect(() => { void load(); }, [load]);
  useEffect(() => {
    if (!membership || !canManage) return;
    supabase.from("company_members").select("user_id,role").eq("company_id", membership.companyId)
      .then(async ({ data, error: memberError }) => {
        if (memberError) { setError(getArabicErrorMessage(memberError)); return; }
        const rows = data ?? [];
        const ids = rows.map((row) => row.user_id);
        const { data: profiles } = ids.length
          ? await supabase.from("profiles").select("id,display_name").in("id", ids)
          : { data: [] as { id: string; display_name: string | null }[] };
        setMembers(rows.map((row) => ({
          user_id: row.user_id, role: row.role,
          display_name: profiles?.find((profile) => profile.id === row.user_id)?.display_name ?? null,
        })) as Member[]);
      });
  }, [membership, canManage]);

  const visible = useMemo(() => {
    const term = search.trim().toLocaleLowerCase();
    return tasks.filter((task) =>
      (statusFilter === "all" || task.status === statusFilter) &&
      (!term || task.title.toLocaleLowerCase().includes(term) || (task.description ?? "").toLocaleLowerCase().includes(term))
    );
  }, [tasks, search, statusFilter]);

  async function createTask(event: React.FormEvent) {
    event.preventDefault();
    if (!membership || !canManage) return;
    setBusy(true); setError(""); setNotice("");
    const { data, error: createError } = await supabase.rpc("create_company_task", {
      p_company_id: membership.companyId,
      p_title: title.trim(),
      p_description: description.trim() || null,
      p_priority: priority,
      p_due_at: dueAt ? new Date(dueAt).toISOString() : null,
      p_assigned_to: assignedTo || null,
    });
    if (createError) setError(getArabicErrorMessage(createError));
    else {
      await recordAudit(membership.companyId, "إنشاء مهمة", "task", data, { priority, assigned_to: assignedTo || null });
      setTitle(""); setDescription(""); setPriority("normal"); setDueAt(""); setAssignedTo("");
      setNotice("تم إنشاء المهمة وإضافتها إلى قائمة الفريق.");
      await load();
    }
    setBusy(false);
  }

  async function changeStatus(task: Task, nextStatus: string) {
    if (!membership) return;
    setError(""); setNotice("");
    const { data, error: updateError } = await supabase.rpc("update_company_task_status", {
      p_task_id: task.id, p_status: nextStatus,
    });
    if (updateError) setError(getArabicErrorMessage(updateError));
    else if (!data) setError("المهمة غير موجودة أو لا تملك صلاحية تحديثها.");
    else {
      await recordAudit(membership.companyId, "تحديث حالة مهمة", "task", task.id, { from: task.status, to: nextStatus });
      setNotice("تم تحديث حالة المهمة.");
      await load();
    }
  }

  const counts = {
    todo: tasks.filter((task) => task.status === "todo").length,
    in_progress: tasks.filter((task) => task.status === "in_progress").length,
    done: tasks.filter((task) => task.status === "done").length,
  };

  return <Page>
    <PageHeader title="إدارة المهام" subtitle="وزّع العمل على الموظفين، وحدد الأولويات والمواعيد، وتابع الإنجاز." />
    {error && <p role="alert" className="rounded-xl bg-destructive/10 px-3 py-2 text-xs text-destructive">{error}</p>}
    {notice && <p role="status" className="rounded-xl bg-success-soft px-3 py-2 text-xs text-success">{notice}</p>}
    <div className="grid grid-cols-3 gap-3">
      <Card><p className="text-xs text-muted-foreground">جديدة</p><p className="mt-1 text-2xl font-extrabold">{counts.todo}</p></Card>
      <Card><p className="text-xs text-muted-foreground">قيد التنفيذ</p><p className="mt-1 text-2xl font-extrabold">{counts.in_progress}</p></Card>
      <Card><p className="text-xs text-muted-foreground">مكتملة</p><p className="mt-1 text-2xl font-extrabold">{counts.done}</p></Card>
    </div>
    {canManage && <Card>
      <SectionTitle title="إنشاء مهمة وتوزيعها" hint="المدير والمشرف" />
      <form onSubmit={(event) => void createTask(event)} className="grid gap-2 sm:grid-cols-2">
        <input required minLength={2} maxLength={180} value={title} onChange={(event) => setTitle(event.target.value)} placeholder="عنوان المهمة" className="rounded-xl border bg-background px-3 py-3 text-sm sm:col-span-2" />
        <textarea value={description} onChange={(event) => setDescription(event.target.value)} rows={2} placeholder="تفاصيل وتعليمات المهمة (اختياري)" className="rounded-xl border bg-background px-3 py-3 text-sm sm:col-span-2" />
        <select value={assignedTo} onChange={(event) => setAssignedTo(event.target.value)} className="rounded-xl border bg-background px-3 py-3 text-sm">
          <option value="">بدون إسناد</option>
          {members.map((member) => <option key={member.user_id} value={member.user_id}>{member.display_name || member.user_id.slice(0,8)} — {member.role === "manager" ? "مدير" : member.role === "supervisor" ? "مشرف" : "موظف"}</option>)}
        </select>
        <select value={priority} onChange={(event) => setPriority(event.target.value)} className="rounded-xl border bg-background px-3 py-3 text-sm">
          {priorities.map(([value,label]) => <option key={value} value={value}>الأولوية: {label}</option>)}
        </select>
        <label className="grid gap-1 text-xs text-muted-foreground sm:col-span-2">موعد التسليم (اختياري)
          <input type="datetime-local" value={dueAt} onChange={(event) => setDueAt(event.target.value)} className="rounded-xl border bg-background px-3 py-3 text-sm text-foreground" />
        </label>
        <button disabled={busy} className="rounded-xl bg-primary px-5 py-3 text-sm font-bold text-primary-foreground disabled:opacity-50 sm:col-span-2">{busy ? "جارٍ الحفظ..." : "إنشاء المهمة"}</button>
      </form>
    </Card>}
    <section>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <SectionTitle title="قائمة المهام" hint={loading ? "جارٍ التحميل..." : visible.length + " مهمة"} />
        <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row">
          <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="بحث بعنوان المهمة" className="min-w-0 rounded-xl border bg-background px-3 py-2.5 text-sm" />
          <select value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)} className="rounded-xl border bg-background px-3 py-2.5 text-sm">
            <option value="all">كل الحالات</option>{statuses.map(([value,label]) => <option key={value} value={value}>{label}</option>)}
          </select>
        </div>
      </div>
      <div className="grid gap-3 md:grid-cols-2">
        {visible.map((task) => {
          const member = members.find((item) => item.user_id === task.assigned_to);
          const overdue = task.due_at && new Date(task.due_at).getTime() < Date.now() && !["done","cancelled"].includes(task.status);
          return <Card key={task.id}>
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="min-w-0"><p className="font-bold">{task.title}</p><p className="mt-1 text-xs text-muted-foreground">{task.assigned_to ? (member?.display_name || (canManage ? task.assigned_to.slice(0,8) : "مسند إليك")) : "غير مسندة"}</p></div>
              <Pill tone={priorityTone(task.priority)}>{priorityLabel(task.priority)}</Pill>
            </div>
            {task.description && <p className="mt-3 whitespace-pre-wrap text-sm text-muted-foreground">{task.description}</p>}
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <Pill tone={task.status === "done" ? "success" : task.status === "cancelled" ? "muted" : task.status === "in_progress" ? "warning" : "primary"}>{statusLabel(task.status)}</Pill>
              {task.due_at && <span className={`text-xs ${overdue ? "font-bold text-destructive" : "text-muted-foreground"}`}>{overdue ? "متأخرة · " : "التسليم: "}{new Date(task.due_at).toLocaleString("ar-IQ")}</span>}
            </div>
            <div className="mt-3">
              <select aria-label="تغيير حالة المهمة" value={task.status} onChange={(event) => void changeStatus(task, event.target.value)} className="w-full rounded-lg border bg-background px-2 py-2.5 text-xs">
                {statuses.map(([value,label]) => <option key={value} value={value}>{label}</option>)}
              </select>
            </div>
          </Card>;
        })}
      </div>
      {!loading && !visible.length && <Card><p className="py-5 text-center text-sm text-muted-foreground">ماكو مهام تطابق البحث أو الفلتر.</p></Card>}
    </section>
    <Card><p className="text-sm font-semibold">الصلاحيات</p><p className="mt-2 text-xs leading-6 text-muted-foreground">المدير والمشرف ينشئان ويوزعان المهام. الموظف يرى المهام المسندة إليه فقط ويحدث حالتها. التحقق يتم داخل قاعدة البيانات وليس من الواجهة وحدها.</p></Card>
  </Page>;
}

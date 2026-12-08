import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { Users, CalendarClock, ClipboardCheck, Fingerprint } from "lucide-react";
import { AddEmployeePage } from "./employees";
import { ShiftsPage } from "./shifts";
import { LeavePage } from "./leave";
import { AttendancePage } from "./attendance";
import { pageHead } from "@/lib/seo";

export const Route = createFileRoute("/team-management")({
  head: () => pageHead("إدارة الفريق", "ملفات الموظفين والورديات والإجازات والحضور في مكان واحد."),
  component: TeamManagementPage,
});

const sections = [
  { id: "employees", label: "ملف الموظفين", icon: Users, Component: AddEmployeePage },
  { id: "shifts", label: "الورديات والتوزيع", icon: CalendarClock, Component: ShiftsPage },
  { id: "leave", label: "طلبات الإجازة", icon: ClipboardCheck, Component: LeavePage },
  { id: "attendance", label: "الحضور والانصراف", icon: Fingerprint, Component: AttendancePage },
] as const;

function TeamManagementPage() {
  const [active, setActive] = useState<(typeof sections)[number]["id"]>("employees");
  const section = sections.find((item) => item.id === active) ?? sections[0];
  const ActiveComponent = section.Component;

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-2xl font-black">إدارة الفريق</h1>
        <p className="mt-1 text-sm text-muted-foreground">كل شؤون الموظفين والدوام والإجازات من مكان واحد.</p>
      </div>
      <div className="grid grid-cols-2 gap-2 rounded-2xl border bg-card p-2 sm:grid-cols-4">
        {sections.map((item) => {
          const Icon = item.icon;
          const selected = active === item.id;
          return (
            <button key={item.id} type="button" onClick={() => setActive(item.id)}
              aria-pressed={selected}
              className={`flex min-h-16 items-center justify-center gap-2 rounded-xl px-3 py-3 text-center text-xs font-bold transition-colors sm:text-sm ${selected ? "bg-primary text-primary-foreground shadow-sm" : "text-muted-foreground hover:bg-muted hover:text-foreground"}`}>
              <Icon className="size-4 shrink-0" />
              <span>{item.label}</span>
            </button>
          );
        })}
      </div>
      <ActiveComponent />
    </div>
  );
}

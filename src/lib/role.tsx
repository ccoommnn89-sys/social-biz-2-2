import { createContext, useContext, type ReactNode } from "react";
import { useAuth } from "@/lib/auth";

export type Role = "manager" | "supervisor" | "agent";
export const roleLabels: Record<Role, string> = {
  manager: "مدير",
  supervisor: "مشرف",
  agent: "موظف خدمة",
};
const RoleContext = createContext<{ role: Role; setRole: (r: Role) => void }>({ role: "manager", setRole: () => {} });

export function RoleProvider({ children }: { children: ReactNode }) {
  const { membership } = useAuth();
  const role = membership?.role ?? "manager";
  return <RoleContext.Provider value={{ role, setRole: () => {} }}>{children}</RoleContext.Provider>;
}
export const useRole = () => useContext(RoleContext);

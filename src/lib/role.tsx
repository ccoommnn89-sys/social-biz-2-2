import { createContext, useContext, useState, type ReactNode } from "react";

export type Role = "manager" | "supervisor" | "agent";
export const roleLabels: Record<Role, string> = {
  manager: "مدير",
  supervisor: "مشرف",
  agent: "موظف خدمة",
};

const RoleContext = createContext<{ role: Role; setRole: (r: Role) => void }>({
  role: "manager",
  setRole: () => {},
});

export function RoleProvider({ children }: { children: ReactNode }) {
  const [role, setRole] = useState<Role>("manager");
  return <RoleContext.Provider value={{ role, setRole }}>{children}</RoleContext.Provider>;
}

export const useRole = () => useContext(RoleContext);
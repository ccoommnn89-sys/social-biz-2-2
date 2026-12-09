import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import type { Session, User } from "@supabase/supabase-js";
import { supabase } from "@/lib/supabase";

export type WorkspaceMembership = { companyId: string; companyName: string; role: "manager" | "supervisor" | "agent"; employeeType: "electronic" | "onsite" };
type AuthContextValue = {
  session: Session | null;
  user: User | null;
  membership: WorkspaceMembership | null;
  workspaces: WorkspaceMembership[];
  switchWorkspace: (companyId: string) => void;
  loading: boolean;
  signIn: (email: string, password: string, expectedRole: WorkspaceMembership["role"], expectedEmployeeType?: "electronic" | "onsite") => Promise<void>;
  signUp: (name: string, email: string, password: string, companyName: string, businessCategory?: string, subtype?: string, customActivityName?: string) => Promise<boolean>;
  createWorkspace: (name: string, businessCategory?: string, subtype?: string, customActivityName?: string) => Promise<void>;
  signOut: () => Promise<void>;
};
const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [membership, setMembership] = useState<WorkspaceMembership | null>(null);
  const [workspaces, setWorkspaces] = useState<WorkspaceMembership[]>([]);
  const [loading, setLoading] = useState(true);

  const refreshMembership = useCallback(async (userId: string): Promise<WorkspaceMembership[]> => {
    const { data: memberRows, error } = await supabase
      .from("company_members")
      .select("company_id, role, created_at, employee_type")
      .eq("user_id", userId)
      .order("created_at", { ascending: true });
    if (error) throw error;
    const ids = (memberRows ?? []).map((row) => row.company_id);
    if (!ids.length) {
      setMembership(null);
      setWorkspaces([]);
      setLoading(false);
      return [];
    }
    const { data: companies, error: companyError } = await supabase
      .from("companies")
      .select("id, name")
      .in("id", ids);
    if (companyError) throw companyError;
    const available = (memberRows ?? []).map((row) => {
      const company = companies?.find((item) => item.id === row.company_id);
      return company ? { companyId: company.id, companyName: company.name, role: row.role as WorkspaceMembership["role"], employeeType: (row.employee_type ?? "onsite") as "electronic" | "onsite" } : null;
    }).filter((item): item is WorkspaceMembership => item !== null);
    setWorkspaces(available);
    const preferred = window.localStorage.getItem("socialbiz.activeCompanyId");
    const selected = available.find((item) => item.companyId === preferred) ?? available[0];
    setMembership(selected);
    if (selected) window.localStorage.setItem("socialbiz.activeCompanyId", selected.companyId);
    setLoading(false);
    return available;
  }, []);

  useEffect(() => {
    let active = true;
    let syncing = false;

    const restoreSession = async () => {
      if (syncing) return;
      syncing = true;
      try {
        const { data, error } = await supabase.auth.getSession();
        if (!active || error) return;

        if (data.session?.user) {
          const { data: accessRows } = await supabase.rpc("get_my_platform_access_status");
          const restriction = Array.isArray(accessRows) ? accessRows[0] : accessRows;
          if (restriction?.status === "suspended" || restriction?.status === "banned") {
            await supabase.auth.signOut();
            if (active) { setSession(null); setMembership(null); setWorkspaces([]); setLoading(false); }
            return;
          }
        }
        setSession(data.session);
        if (data.session?.user) {
          try {
            await refreshMembership(data.session.user.id);
          } catch {
            if (active) {
              setMembership(null);
              setWorkspaces([]);
              setLoading(false);
            }
          }
        } else {
          setMembership(null);
          setWorkspaces([]);
          setLoading(false);
        }
      } finally {
        syncing = false;
        if (active) setLoading(false);
      }
    };

    void restoreSession();

    const { data: listener } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      if (!active) return;
      setSession(nextSession);
      if (!nextSession) {
        setMembership(null);
        setWorkspaces([]);
        setLoading(false);
      }
    });

    // iOS home-screen web apps can be suspended while backgrounded.
    // Re-read the persisted Supabase session when the app becomes active again.
    const handleResume = () => {
      if (document.visibilityState === "visible") void restoreSession();
    };
    window.addEventListener("pageshow", handleResume);
    document.addEventListener("visibilitychange", handleResume);

    return () => {
      active = false;
      window.removeEventListener("pageshow", handleResume);
      document.removeEventListener("visibilitychange", handleResume);
      listener.subscription.unsubscribe();
    };
  }, [refreshMembership]);

  const createWorkspaceForUser = useCallback(async (name: string, businessCategory = "other", subtype?: string, customActivityName?: string) => {
    const cleanName = name.trim();
    if (cleanName.length < 2) throw new Error("اكتب اسم الشركة بشكل صحيح");
    const { data, error } = await supabase.rpc("create_company_workspace", { p_company_name: cleanName, p_business_category: businessCategory, p_subtype: subtype ?? null, p_custom_activity_name: customActivityName ?? (businessCategory === "other" ? "نشاط تجاري عام" : null) });
    if (error) throw error;
    const row = Array.isArray(data) ? data[0] : data;
    if (row?.company_name?.includes("غير مسموح بإنشاء مساحة شركة إضافية")) {
      throw new Error(row.company_name);
    }
    if (!row?.company_id || !row?.company_name) throw new Error("تعذر استلام مساحة الشركة بعد إنشائها");
    const created = { companyId: row.company_id, companyName: row.company_name, role: "manager" as const, employeeType: "onsite" as const };
    setMembership(created);
    setWorkspaces((current) => [created, ...current.filter((item) => item.companyId !== created.companyId)]);
    window.localStorage.setItem("socialbiz.activeCompanyId", created.companyId);
    window.localStorage.removeItem("socialbiz.pendingCompanyName");
  }, []);

  const createWorkspace = useCallback(async (name: string, businessCategory = "other", subtype?: string, customActivityName?: string) => {
    if (!session?.user) throw new Error("سجّل الدخول أولاً");
    await createWorkspaceForUser(name, businessCategory, subtype, customActivityName);
  }, [session, createWorkspaceForUser]);

  const switchWorkspace = useCallback((companyId: string) => {
    const selected = workspaces.find((item) => item.companyId === companyId);
    if (!selected) return;
    setMembership(selected);
    window.localStorage.setItem("socialbiz.activeCompanyId", companyId);
  }, [workspaces]);

  const signIn = useCallback(async (email: string, password: string, expectedRole: WorkspaceMembership["role"], expectedEmployeeType?: "electronic" | "onsite") => {
    const identifier = email.trim().toLowerCase();
    const loginEmail = identifier.includes("@") ? identifier : `${identifier}@staff.socialbiziq.invalid`;
    const { data, error } = await supabase.auth.signInWithPassword({ email: loginEmail, password });
    if (error) throw error;
    if (!data.user) throw new Error("تعذر التحقق من الحساب");
    const { data: accessRows } = await supabase.rpc("get_my_platform_access_status");
    const restriction = Array.isArray(accessRows) ? accessRows[0] : accessRows;
    if (restriction?.status === "suspended" || restriction?.status === "banned") {
      await supabase.auth.signOut();
      throw new Error(restriction.status === "banned" ? "هذا الحساب محظور من استخدام مدارك." : "هذا الحساب موقوف مؤقتاً عن استخدام مدارك.");
    }
    setSession(data.session);
    const available = await refreshMembership(data.user.id);
    const selected = available.find((item) => item.role === expectedRole && (expectedRole !== "agent" || !expectedEmployeeType || item.employeeType === expectedEmployeeType));
    if (!selected) {
      await supabase.auth.signOut();
      setSession(null); setMembership(null); setWorkspaces([]);
      throw new Error("نوع الدخول لا يطابق صلاحية حسابك. اختَر نوع حسابك الصحيح.");
    }
    setMembership(selected);
    window.localStorage.setItem("socialbiz.activeCompanyId", selected.companyId);
  }, [refreshMembership]);

  const signUp = useCallback(async (name: string, email: string, password: string, companyName: string, businessCategory = "food_restaurants", subtype?: string, customActivityName?: string) => {
    window.localStorage.setItem("socialbiz.pendingCompanyName", companyName.trim());
    const { data, error } = await supabase.auth.signUp({
      email: email.trim(),
      password,
      options: { data: { name: name.trim() } },
    });
    if (error) throw error;
    setSession(data.session);
    if (data.session?.user) {
      await createWorkspaceForUser(companyName, businessCategory, subtype, customActivityName ?? (businessCategory === "other" ? "نشاط تجاري عام" : undefined));
      return false;
    }
    return true;
  }, [createWorkspaceForUser]);

  const signOut = useCallback(async () => {
    const { error } = await supabase.auth.signOut();
    if (error) throw error;
    setSession(null);
    setMembership(null);
    setWorkspaces([]);
    window.localStorage.removeItem("socialbiz.activeCompanyId");
  }, []);

  return <AuthContext.Provider value={{ session, user: session?.user ?? null, membership, workspaces, switchWorkspace, loading, signIn, signUp, createWorkspace, signOut }}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const value = useContext(AuthContext);
  if (!value) throw new Error("useAuth must be used inside AuthProvider");
  return value;
}

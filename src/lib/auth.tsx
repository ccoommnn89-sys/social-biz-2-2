import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import type { Session, User } from "@supabase/supabase-js";
import { supabase } from "@/lib/supabase";

export type WorkspaceMembership = { companyId: string; companyName: string; role: "manager" | "supervisor" | "agent" };
type AuthContextValue = {
  session: Session | null;
  user: User | null;
  membership: WorkspaceMembership | null;
  loading: boolean;
  signIn: (email: string, password: string) => Promise<void>;
  signUp: (name: string, email: string, password: string, companyName: string) => Promise<boolean>;
  createWorkspace: (name: string) => Promise<void>;
  signOut: () => Promise<void>;
};
const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [membership, setMembership] = useState<WorkspaceMembership | null>(null);
  const [loading, setLoading] = useState(true);

  const refreshMembership = useCallback(async (userId: string) => {
    const { data: member, error } = await supabase
      .from("company_members")
      .select("company_id, role")
      .eq("user_id", userId)
      .limit(1)
      .maybeSingle();
    if (error) throw error;
    if (!member) {
      setMembership(null);
      setLoading(false);
      return;
    }
    const { data: company, error: companyError } = await supabase
      .from("companies")
      .select("name")
      .eq("id", member.company_id)
      .single();
    if (companyError) throw companyError;
    setMembership({ companyId: member.company_id, companyName: company.name, role: member.role });
    setLoading(false);
  }, []);

  useEffect(() => {
    let active = true;
    supabase.auth.getSession().then(async ({ data, error }) => {
      if (!active) return;
      if (error) {
        setLoading(false);
        return;
      }
      setSession(data.session);
      if (data.session?.user) {
        try { await refreshMembership(data.session.user.id); }
        catch { setMembership(null); setLoading(false); }
      } else {
        setLoading(false);
      }
    });
    const { data: listener } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      if (!active) return;
      setSession(nextSession);
      if (nextSession?.user) {
        queueMicrotask(() => { void refreshMembership(nextSession.user.id).catch(() => setLoading(false)); });
      } else {
        setMembership(null);
        setLoading(false);
      }
    });
    return () => {
      active = false;
      listener.subscription.unsubscribe();
    };
  }, [refreshMembership]);

  const createWorkspaceForUser = useCallback(async (userId: string, name: string) => {
    const cleanName = name.trim();
    if (cleanName.length < 2) throw new Error("اكتب اسم الشركة بشكل صحيح");
    const { data, error } = await supabase.from("companies")
      .insert({ name: cleanName, created_by: userId })
      .select("id, name")
      .single();
    if (error) throw error;
    setMembership({ companyId: data.id, companyName: data.name, role: "manager" });
    window.localStorage.removeItem("socialbiz.pendingCompanyName");
  }, []);

  const createWorkspace = useCallback(async (name: string) => {
    if (!session?.user) throw new Error("سجّل الدخول أولاً");
    await createWorkspaceForUser(session.user.id, name);
  }, [session, createWorkspaceForUser]);

  const signIn = useCallback(async (email: string, password: string) => {
    const { data, error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
    if (error) throw error;
    setSession(data.session);
    if (data.user) {
      await refreshMembership(data.user.id);
      const pendingName = window.localStorage.getItem("socialbiz.pendingCompanyName");
      if (pendingName) {
        const { data: existing } = await supabase.from("company_members").select("company_id").eq("user_id", data.user.id).limit(1).maybeSingle();
        if (!existing) await createWorkspaceForUser(data.user.id, pendingName);
      }
      if (!data.session) setLoading(false);
    }
  }, [refreshMembership, createWorkspaceForUser]);

  const signUp = useCallback(async (name: string, email: string, password: string, companyName: string) => {
    window.localStorage.setItem("socialbiz.pendingCompanyName", companyName.trim());
    const { data, error } = await supabase.auth.signUp({
      email: email.trim(),
      password,
      options: { data: { name: name.trim() } },
    });
    if (error) throw error;
    setSession(data.session);
    if (data.session?.user) {
      await createWorkspaceForUser(data.session.user.id, companyName);
      return false;
    }
    return true;
  }, [createWorkspaceForUser]);

  const signOut = useCallback(async () => {
    const { error } = await supabase.auth.signOut();
    if (error) throw error;
    setSession(null);
    setMembership(null);
  }, []);

  return <AuthContext.Provider value={{ session, user: session?.user ?? null, membership, loading, signIn, signUp, createWorkspace, signOut }}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const value = useContext(AuthContext);
  if (!value) throw new Error("useAuth must be used inside AuthProvider");
  return value;
}

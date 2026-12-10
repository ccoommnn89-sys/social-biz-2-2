import React from "react";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AppShell } from "@/components/app/app-shell";

vi.mock("@tanstack/react-router", () => ({
  Link: ({ to, children, ...props }: React.AnchorHTMLAttributes<HTMLAnchorElement> & { to: string }) =>
    React.createElement("a", { href: to, ...props }, children),
  useRouterState: ({ select }: { select: (state: { location: { pathname: string } }) => unknown }) =>
    select({ location: { pathname: "/" } }),
}));

vi.mock("@/lib/role", () => ({
  roleLabels: { manager: "مدير" },
  useRole: () => ({ role: "manager" }),
}));

vi.mock("@/lib/auth", () => ({
  useAuth: () => ({
    user: null,
    membership: null,
    workspaces: [],
    switchWorkspace: vi.fn(),
    signOut: vi.fn(),
  }),
}));

vi.mock("@/lib/i18n", () => ({
  LanguageSwitcher: () => null,
  useLanguage: () => ({ direction: "rtl", t: (value: string) => value }),
}));

vi.mock("@/lib/supabase", () => ({
  supabase: { from: vi.fn() },
}));

describe("MADARIK mobile More menu", () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it("opens a single touch-scrollable area containing the full navigation list", () => {
    render(<AppShell><div>محتوى الصفحة</div></AppShell>);

    fireEvent.click(screen.getByRole("button", { name: "المزيد وفتح القائمة" }));

    const dialog = screen.getByRole("dialog", { name: "قائمة المزيد" });
    const scrollArea = dialog.querySelector(".overflow-y-auto.touch-pan-y");
    expect(scrollArea).not.toBeNull();
    expect(scrollArea).toHaveClass("overflow-y-auto", "overscroll-contain", "touch-pan-y", "[-webkit-overflow-scrolling:touch]");
    expect(scrollArea?.firstElementChild).toHaveClass("min-h-full", "overflow-visible");
    expect(within(dialog).queryByText("اشتراك الشركة")).not.toBeInTheDocument();
  });

  it("closes the menu after a navigation item is selected", () => {
    render(<AppShell><div>محتوى الصفحة</div></AppShell>);

    fireEvent.click(screen.getByRole("button", { name: "المزيد وفتح القائمة" }));
    const dialog = screen.getByRole("dialog", { name: "قائمة المزيد" });
    fireEvent.click(within(dialog).getByText("الإعدادات"));

    expect(screen.queryByRole("dialog", { name: "قائمة المزيد" })).not.toBeInTheDocument();
  });
});

import { describe, expect, it } from "vitest";
import { getMobileNavigation } from "@/components/app/app-shell";

describe("MADARIK mobile navigation", () => {
  it("keeps three primary destinations plus the More menu for managers", () => {
    const items = getMobileNavigation("manager");
    expect(items.map((item) => item.to)).toEqual(["/", "/business-tools", "/command-center"]);
    expect(items.map((item) => item.label)).toEqual(["الرئيسية", "الأعمال", "الذكاء"]);
  });

  it("routes supervisors to reports without exposing manager-only intelligence", () => {
    const items = getMobileNavigation("supervisor");
    expect(items.map((item) => item.to)).toEqual(["/", "/business-tools", "/reports"]);
  });

  it("keeps employee destinations within the existing employee route set", () => {
    const items = getMobileNavigation("agent");
    expect(items.map((item) => item.to)).toEqual(["/", "/orders", "/tasks"]);
  });
});

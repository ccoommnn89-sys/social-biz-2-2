import { describe, expect, it } from "vitest";
import { getMobileNavigation } from "@/components/app/app-shell";

describe("MADARIK mobile navigation", () => {
  it("includes messages in the primary destinations for managers", () => {
    const items = getMobileNavigation("manager");
    expect(items.map((item) => item.to)).toEqual(["/", "/business-tools", "/inbox", "/command-center"]);
    expect(items.map((item) => item.label)).toEqual(["الرئيسية", "الأعمال", "الرسائل", "الذكاء"]);
  });

  it("routes supervisors to reports without exposing manager-only intelligence", () => {
    const items = getMobileNavigation("supervisor");
    expect(items.map((item) => item.to)).toEqual(["/", "/business-tools", "/inbox", "/reports"]);
  });

  it("keeps employee destinations within the existing employee route set", () => {
    const items = getMobileNavigation("agent");
    expect(items.map((item) => item.to)).toEqual(["/", "/orders", "/inbox", "/tasks"]);
  });
});

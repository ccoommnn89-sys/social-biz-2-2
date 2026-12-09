import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const styles = readFileSync(resolve(process.cwd(), "src/styles.css"), "utf8");
const shell = readFileSync(resolve(process.cwd(), "src/components/app/app-shell.tsx"), "utf8");
const sharedUi = readFileSync(resolve(process.cwd(), "src/components/app/ui.tsx"), "utf8");
const rootRoute = readFileSync(resolve(process.cwd(), "src/routes/__root.tsx"), "utf8");

const viewportWidths = [320, 360, 375, 390, 414, 430, 768, 1024, 1280, 1440] as const;

function layoutTier(width: number) {
  if (width < 640) return "compact-mobile";
  if (width < 768) return "mobile";
  if (width < 1024) return "tablet";
  if (width < 1280) return "desktop";
  if (width < 1440) return "wide-desktop";
  return "large-desktop";
}

describe("MADARIK adaptive responsive design system", () => {
  it("defines fluid tokens for typography, spacing, controls, icons and cards", () => {
    for (const token of [
      "--madarik-page-gutter",
      "--madarik-card-padding",
      "--madarik-control-height",
      "--madarik-icon-size",
      "--madarik-icon-button-size",
      "--madarik-grid-min",
      "--madarik-text-xs",
      "--madarik-text-sm",
      "--madarik-text-base",
      "--madarik-text-lg",
      "--madarik-text-xl",
      "--madarik-section-gap",
    ]) {
      expect(styles, `Missing responsive token: ${token}`).toContain(token);
    }
    expect(styles).toContain("clamp(");
  });

  it("defines the shared width-based breakpoints used by the viewport matrix", () => {
    for (const breakpoint of [
      "@media (min-width: 40rem)",
      "@media (min-width: 48rem)",
      "@media (min-width: 64rem)",
      "@media (min-width: 80rem)",
      "@media (min-width: 90rem)",
      "@media (max-width: 39.999rem)",
    ]) {
      expect(styles).toContain(breakpoint);
    }
  });

  it.each(viewportWidths)("covers the %ipx viewport in the responsive breakpoint matrix", (width) => {
    const tier = layoutTier(width);
    const activeRule = width < 640 ? "@media (max-width: 39.999rem)"
      : width < 768 ? "@media (min-width: 40rem)"
      : width < 1024 ? "@media (min-width: 48rem)"
      : width < 1280 ? "@media (min-width: 64rem)"
      : width < 1440 ? "@media (min-width: 80rem)"
      : "@media (min-width: 90rem)";
    expect(width).toBeGreaterThanOrEqual(320);
    expect(width).toBeLessThanOrEqual(1440);
    expect(["compact-mobile", "mobile", "tablet", "desktop", "wide-desktop", "large-desktop"]).toContain(tier);
    expect(styles).toContain(activeRule);
  });

  it("applies the shared responsive shell to every routed page", () => {
    expect(shell).toContain("madarik-app-shell");
    expect(shell).toContain("madarik-main-content");
    expect(shell).toContain("var(--madarik-sidebar-width)");
    expect(shell).toContain("var(--madarik-sidebar-offset)");
    expect(rootRoute).toContain("<AppShell>");
    expect(sharedUi).toContain("madarik-page-flow");
    expect(sharedUi).toContain("madarik-card");
  });

  it("guards content against horizontal overflow and keeps dialogs within the viewport", () => {
    expect(styles).toContain("overflow-x: clip");
    expect(styles).toContain("min-inline-size: 0");
    expect(styles).toContain("max-inline-size: calc(100vw - var(--madarik-modal-gutter) - var(--madarik-modal-gutter))");
    expect(styles).toContain("repeat(auto-fit, minmax(min(100%, var(--madarik-grid-min)), 1fr))");
  });
});

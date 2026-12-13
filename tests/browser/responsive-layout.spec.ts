import { mkdirSync } from "node:fs";
import { expect, test, type Page, type Route } from "@playwright/test";

const widths = [320, 360, 375, 390, 414, 430, 768, 1024, 1280, 1440];
const heights = [568, 640, 667, 720, 812, 844, 900, 768, 900, 900];
const userId = "11111111-1111-4111-8111-111111111111";
const companyId = "22222222-2222-4222-8222-222222222222";
const conversationId = "33333333-3333-4333-8333-333333333333";

async function installAuthenticatedSession(page: Page) {
  const now = Math.floor(Date.now() / 1000);
  const header = btoa(JSON.stringify({ alg: "HS256", typ: "JWT" }));
  const payload = btoa(JSON.stringify({
    sub: userId,
    aud: "authenticated",
    role: "authenticated",
    exp: now + 3600,
    iat: now,
  }));
  const session = {
    access_token: header + "." + payload + ".test-signature",
    token_type: "bearer",
    expires_in: 3600,
    expires_at: now + 3600,
    refresh_token: "browser-layout-test-refresh-token",
    user: {
      id: userId,
      aud: "authenticated",
      role: "authenticated",
      email: "layout-test@example.invalid",
      app_metadata: { provider: "email", providers: ["email"] },
      user_metadata: { name: "اختبار التخطيط" },
      created_at: new Date().toISOString(),
    },
  };
  await page.addInitScript((value) => {
    localStorage.setItem("sb-xgumnyoqwdhsywlhiayr-auth-token", JSON.stringify(value));
    localStorage.setItem("socialbiz.activeCompanyId", "22222222-2222-4222-8222-222222222222");
  }, session);
}

async function mockWorkspaceApi(page: Page) {
  const conversation = {
    id: conversationId,
    company_id: companyId,
    platform: "whatsapp",
    customer_name: "اسم عميل طويل جداً لاختبار عدم تداخل النص مع الأزرار",
    status: "human",
    assigned_to: userId,
    last_message_at: new Date().toISOString(),
    channel_id: null,
    customer_id: null,
    branch_id: "44444444-4444-4444-8444-444444444444",
  };
  const messages = Array.from({ length: 24 }, (_, index) => ({
    id: "message-" + index,
    sender_type: index % 2 ? "agent" : "customer",
    body: index === 23
      ? "رسالة طويلة لاختبار التفاف النصوص داخل فقاعة المحادثة على الشاشات الضيقة. ".repeat(5)
      : "رسالة اختبار رقم " + (index + 1) + " من سجل المحادثة.",
    created_at: new Date(Date.now() - (24 - index) * 60_000).toISOString(),
    attachment_path: null,
    attachment_name: null,
    attachment_mime_type: null,
    attachment_size_bytes: null,
    attachment_kind: null,
  }));
  const sentMessages: Array<Record<string, unknown>> = [];

  await page.route("https://xgumnyoqwdhsywlhiayr.supabase.co/**", async (route: Route) => {
    const request = route.request();
    const url = new URL(request.url());
    const path = url.pathname;
    const method = request.method();

    const headers = {
      "access-control-allow-origin": "*",
      "access-control-allow-methods": "GET,POST,PATCH,DELETE,OPTIONS",
      "access-control-allow-headers": "*",
      "content-type": "application/json",
    };
    if (method === "OPTIONS") {
      await route.fulfill({ status: 204, headers });
      return;
    }

    if (path.endsWith("/rpc/get_my_platform_access_status")) {
      await route.fulfill({ status: 200, headers, body: JSON.stringify([{ status: "active" }]) });
      return;
    }
    if (path.endsWith("/rpc/claim_conversation")) {
      await route.fulfill({ status: 200, headers, body: "true" });
      return;
    }
    if (path.endsWith("/company_members")) {
      await route.fulfill({ status: 200, headers, body: JSON.stringify([{ company_id: companyId, role: "manager", employee_type: "onsite", created_at: "2026-01-01T00:00:00Z" }]) });
      return;
    }
    if (path.endsWith("/companies")) {
      await route.fulfill({ status: 200, headers, body: JSON.stringify([{ id: companyId, name: "شركة الاختبار" }]) });
      return;
    }
    if (path.endsWith("/conversations")) {
      if (method === "GET") {
        await route.fulfill({ status: 200, headers, body: JSON.stringify([conversation]) });
      } else {
        await route.fulfill({ status: 204, headers, body: "" });
      }
      return;
    }
    if (path.endsWith("/messages")) {
      if (method === "GET") {
        const rows = [...messages, ...sentMessages];
        if (url.searchParams.get("order")?.startsWith("created_at.desc")) {
          rows.sort((left, right) => String(right.created_at).localeCompare(String(left.created_at)));
        }
        await route.fulfill({ status: 200, headers, body: JSON.stringify(rows) });
      } else if (method === "POST") {
        const body = request.postDataJSON() as Record<string, unknown>;
        sentMessages.push({ ...body, id: "sent-message", created_at: new Date().toISOString(), attachment_path: null, attachment_kind: null });
        await route.fulfill({ status: 201, headers, body: "[]" });
      } else {
        await route.fulfill({ status: 204, headers, body: "" });
      }
      return;
    }
    if (path.endsWith("/company_subscriptions")) {
      await route.fulfill({
        status: 200,
        headers,
        body: JSON.stringify([{ status: "active", ends_at: "2099-12-31T23:59:59.000Z", trial_ends_at: null }]),
      });
      return;
    }
    if (path.endsWith("/company_branches") || path.endsWith("/company_business_units") ||
        path.endsWith("/company_module_settings") || path.endsWith("/customers") ||
        path.endsWith("/platform_admins") || path.endsWith("/audit_logs") ||
        path.endsWith("/profiles")) {
      await route.fulfill({ status: method === "POST" ? 201 : 200, headers, body: "[]" });
      return;
    }

    await route.fulfill({ status: 200, headers, body: "[]" });
  });
}

async function expectNoHorizontalOverflow(page: Page) {
  const metrics = await page.evaluate(() => ({
    viewport: window.innerWidth,
    document: document.documentElement.scrollWidth,
    body: document.body.scrollWidth,
  }));
  expect(metrics.document, "document must not overflow horizontally").toBeLessThanOrEqual(metrics.viewport + 1);
  expect(metrics.body, "body must not overflow horizontally").toBeLessThanOrEqual(metrics.viewport + 1);
}

test("splash and login remain centered and usable across target viewport sizes", async ({ page }) => {
  mkdirSync("test-results/screenshots", { recursive: true });

  for (let index = 0; index < widths.length; index += 1) {
    const width = widths[index];
    const height = heights[index];
    await page.setViewportSize({ width, height });
    await page.goto("/");
    const logo = page.locator('img[src="/madarik-logo.svg"]').first();
    await expect(logo).toBeVisible();
    await expectNoHorizontalOverflow(page);

    const splashContent = page.locator("main > div.relative").first();
    const contentBox = await splashContent.boundingBox();
    const logoBox = await logo.locator("xpath=..").boundingBox();
    expect(contentBox, "splash content should have a rendered box").not.toBeNull();
    expect(logoBox, "logo frame should have a rendered box").not.toBeNull();
    expect(Math.abs(contentBox!.x + contentBox!.width / 2 - width / 2)).toBeLessThanOrEqual(1);
    expect(Math.abs(contentBox!.y + contentBox!.height / 2 - height / 2)).toBeLessThanOrEqual(2);
    expect(logoBox!.x).toBeGreaterThanOrEqual(-1);
    expect(logoBox!.x + logoBox!.width).toBeLessThanOrEqual(width + 1);

    const initialLogoBox = logoBox!;
    await page.waitForTimeout(120);
    const animatedLogoBox = await logo.locator("xpath=..").boundingBox();
    expect(animatedLogoBox).not.toBeNull();
    expect(Math.abs(animatedLogoBox!.x - initialLogoBox.x)).toBeLessThanOrEqual(0.5);
    expect(Math.abs(animatedLogoBox!.y - initialLogoBox.y)).toBeLessThanOrEqual(0.5);
    expect(Math.abs(animatedLogoBox!.width - initialLogoBox.width)).toBeLessThanOrEqual(0.5);
    expect(Math.abs(animatedLogoBox!.height - initialLogoBox.height)).toBeLessThanOrEqual(0.5);

    if ([320, 390, 768, 1440].includes(width)) {
      await page.screenshot({ path: `test-results/screenshots/splash-${width}x${height}.png` });
    }
  }

  await expect(page.getByRole("heading", { name: "تسجيل الدخول" })).toBeVisible();
  for (let index = 0; index < widths.length; index += 1) {
    const width = widths[index];
    const height = heights[index];
    await page.setViewportSize({ width, height });
    await expectNoHorizontalOverflow(page);

    const panel = page.locator("main > section").first();
    await expect(panel).toBeVisible();
    const box = await panel.boundingBox();
    expect(box, "login panel should have a rendered box").not.toBeNull();
    expect(box!.x).toBeGreaterThanOrEqual(-1);
    expect(box!.x + box!.width).toBeLessThanOrEqual(width + 1);
    expect(box!.y).toBeGreaterThanOrEqual(-1);
    expect(box!.y + box!.height).toBeLessThanOrEqual(height + 1);

    if ([320, 390, 768, 1440].includes(width)) {
      await page.screenshot({ path: `test-results/screenshots/login-${width}x${height}.png` });
    }
  }
});

test("inbox list, conversation, composer and scrolling fit target widths and short viewports", async ({ page }) => {
  mkdirSync("test-results/screenshots", { recursive: true });
  await installAuthenticatedSession(page);
  await mockWorkspaceApi(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await expect(page.getByRole("heading", { name: /لوحة التحكم/ })).toBeVisible({ timeout: 30_000 });
  for (let index = 0; index < widths.length; index += 1) {
    const width = widths[index];
    const height = heights[index];
    await page.setViewportSize({ width, height });
    await expectNoHorizontalOverflow(page);
    if ([320, 390, 768, 1440].includes(width)) {
      await page.screenshot({ path: `test-results/screenshots/dashboard-${width}x${height}.png` });
    }
  }

  await page.getByRole("link", { name: /صندوق الرسائل/ }).first().click();
  await expect(page.getByRole("heading", { name: "مدارك", exact: true })).toBeVisible();
  await page.screenshot({ path: "test-results/screenshots/inbox-list-390x844.png" });
  const liveConversationList = page.locator('[aria-label="المحادثات الحقيقية"]');
  const demoConversationSection = page.locator('[aria-label="المحادثات التجريبية"]');
  await expect(liveConversationList).toBeVisible();
  await expect(demoConversationSection).toBeVisible();
  await expect(demoConversationSection).toContainText("أمثلة تجريبية منفصلة");
  await expect(liveConversationList).not.toContainText("سارة أحمد");

  const conversationRow = page.locator("button").filter({ hasText: "اسم عميل طويل جداً" }).first();
  await expect(conversationRow).toBeVisible({ timeout: 30_000 });
  await conversationRow.click();
  const overlay = page.locator('body > div[dir="rtl"]').last();
  await expect(overlay.getByRole("button", { name: "العودة إلى الصفحة الرئيسية" })).toBeVisible();
  const composer = overlay.locator('textarea[placeholder="اكتب رسالة..."]').locator("xpath=ancestor::form[1]");
  const quickActions = overlay.locator("div.overflow-x-auto").last().locator("xpath=ancestor::div[1]");
  const messagePane = overlay.locator("div[style*='background-image']").first();

  for (let index = 0; index < widths.length; index += 1) {
    const width = widths[index];
    const height = heights[index];
    await page.setViewportSize({ width, height });
    await page.evaluate(() => window.dispatchEvent(new Event("resize")));
    await expectNoHorizontalOverflow(page);

    const overlayBox = await overlay.boundingBox();
    const composerBox = await composer.boundingBox();
    const actionsBox = await quickActions.boundingBox();
    expect(overlayBox).not.toBeNull();
    expect(composerBox).not.toBeNull();
    expect(actionsBox).not.toBeNull();
    expect(overlayBox!.x).toBeGreaterThanOrEqual(-1);
    expect(overlayBox!.x + overlayBox!.width).toBeLessThanOrEqual(width + 1);
    expect(composerBox!.y + composerBox!.height).toBeLessThanOrEqual(height + 2);
    expect(actionsBox!.y + actionsBox!.height).toBeLessThanOrEqual(height + 2);
    expect(composerBox!.y).toBeGreaterThanOrEqual(overlayBox!.y);

    if ([320, 390, 768, 1440].includes(width)) {
      await page.screenshot({ path: `test-results/screenshots/inbox-${width}x${height}.png` });
    }
  }

  await page.setViewportSize({ width: 390, height: 844 });
  await expect(messagePane).toBeVisible();
  const scrollMetrics = await messagePane.evaluate((element) => ({
    scrollHeight: element.scrollHeight,
    clientHeight: element.clientHeight,
    scrollTop: element.scrollTop,
  }));
  expect(scrollMetrics.scrollHeight).toBeGreaterThan(scrollMetrics.clientHeight);
  await expect.poll(async () => messagePane.evaluate((element) =>
    element.scrollTop + element.clientHeight >= element.scrollHeight - 8
  ), { timeout: 5_000 }).toBe(true);

  await messagePane.evaluate((element) => { element.scrollTop = 0; });
  await expect.poll(() => messagePane.evaluate((element) => element.scrollTop), { timeout: 2_000 }).toBe(0);
  await messagePane.evaluate((element) => { element.scrollTop = element.scrollHeight; });
  await expect.poll(async () => messagePane.evaluate((element) =>
    element.scrollTop + element.clientHeight >= element.scrollHeight - 8
  ), { timeout: 2_000 }).toBe(true);

  const input = overlay.locator('textarea[placeholder="اكتب رسالة..."]');
  await input.fill("اختبار إرسال رسالة من المتصفح");
  await input.press("Enter");
  await expect(page.getByRole("status").filter({ hasText: "حُفظ الرد داخل سجل المحادثة" })).toBeVisible();

  await input.focus();
  await page.setViewportSize({ width: 390, height: 420 });
  await page.evaluate(() => window.dispatchEvent(new Event("resize")));
  await expectNoHorizontalOverflow(page);
  const keyboardComposerBox = await composer.boundingBox();
  expect(keyboardComposerBox).not.toBeNull();
  expect(keyboardComposerBox!.y + keyboardComposerBox!.height).toBeLessThanOrEqual(422);

  await overlay.getByRole("button", { name: "العودة إلى الصفحة الرئيسية" }).click();
  await expect(conversationRow).toBeVisible();
  await page.goBack();
  await expect(page.getByRole("heading", { name: /لوحة التحكم/ })).toBeVisible();
  await page.goForward();
  await expect(page.getByRole("heading", { name: "مدارك", exact: true })).toBeVisible();
  await expect(conversationRow).toBeVisible();
});

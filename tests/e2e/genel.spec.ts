// Herkese açık sayfalar: açılıyor mu, hata var mı, erişilebilir mi, güvenlik başlıkları geliyor mu.

import { expect, test } from "@playwright/test";
import { collectErrors, EVENTS, expectAccessible, noHorizontalOverflow } from "./helpers";

const PUBLIC_PAGES = ["/", "/arsiv", "/oyunlar", "/giris", "/kayit", `/etkinlik/${EVENTS.jam}`, `/arsiv/${EVENTS.archived}`];

for (const path of PUBLIC_PAGES) {
  test(`${path} açılır, hatasızdır ve erişilebilirdir`, async ({ page }) => {
    const errors = collectErrors(page);
    const res = await page.goto(path);
    expect(res?.status()).toBe(200);
    await expect(page.locator("h1:visible").first()).toBeVisible();
    expect(await page.locator("html").getAttribute("lang")).toBe("tr");
    await noHorizontalOverflow(page);
    await expectAccessible(page);
    expect(errors).toEqual([]);
  });
}

test("koyu temada da erişilebilir (kontrast)", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("gj-tema", "dark"));
  for (const path of ["/", "/arsiv", "/giris"]) {
    await page.goto(path);
    await expect(page.locator("html")).toHaveClass(/dark/);
    await expectAccessible(page);
  }
});

test("güvenlik başlıkları her sayfada gelir", async ({ request }) => {
  const res = await request.get("/");
  const h = res.headers();
  expect(h["content-security-policy"]).toContain("frame-ancestors 'none'");
  expect(h["content-security-policy"]).toContain("object-src 'none'");
  expect(h["x-frame-options"]).toBe("DENY");
  expect(h["x-content-type-options"]).toBe("nosniff");
  expect(h["referrer-policy"]).toBe("strict-origin-when-cross-origin");
  expect(h["x-powered-by"]).toBeUndefined();
});

test("tema seçimi sayfalar arasında korunur", async ({ page }) => {
  await page.goto("/");
  const toggle = page.getByRole("button", { name: /koyu|açık|tema/i }).first();
  await toggle.click();
  const dark = await page.evaluate(() => document.documentElement.classList.contains("dark"));
  await page.goto("/arsiv");
  expect(await page.evaluate(() => document.documentElement.classList.contains("dark"))).toBe(dark);
});

test("stüdyoda yedi oda var ve klavyeyle gezilebilir", async ({ page }) => {
  await page.goto("/");
  const zones = page.locator("a.zone");
  await expect(zones).toHaveCount(7);
  for (const z of await zones.all()) expect(await z.getAttribute("aria-label")).toBeTruthy();
  // Oda Suspense ile akarak gelir: React kutuyu açana ve kamera ölçülene kadar bölgeler gizlidir.
  await expect(zones.first()).toBeVisible();
  // Tab ile odaklanılan oda görünür odak çerçevesi alır.
  await zones.first().focus();
  expect(await zones.first().evaluate((el) => el === document.activeElement)).toBe(true);
  expect(
    await zones.first().evaluate((el) => el.matches(":focus-visible") && getComputedStyle(el).outlineStyle !== "none"),
  ).toBe(true);
});

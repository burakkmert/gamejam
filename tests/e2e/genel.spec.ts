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

// Ana sayfadan menüyle geçince oda sahnesinin stilleri yüklü kalır. Sayfa başlığı odadaki sınıflarla
// çakışırsa başlık mutlak konuma kayar ve "Odaya dön" büyür; sayfayı doğrudan açmak bunu göstermez.
for (const label of ["Oyun Salonu", "Kupa Odası", "Anı Duvarı", "Kayıtlı Oyunlar"]) {
  test(`ana sayfadan menüyle ${label} açılınca başlık yerinde kalır`, async ({ page }) => {
    const headOf = async () => {
      const head = page.locator("main header").filter({ has: page.locator("h1") }).first();
      const h1 = head.locator("h1");
      const lead = head.locator("h1 + p");
      const back = head.getByRole("link", { name: /Odaya dön/ });
      await expect(h1).toHaveText(label);
      await expect(lead).toBeVisible();
      await expect(back).toBeVisible();
      return {
        position: await h1.evaluate((el) => getComputedStyle(el).position),
        h1: (await h1.boundingBox())!,
        lead: (await lead.boundingBox())!,
        back: await back.evaluate((el) => {
          const s = getComputedStyle(el);
          return { fontSize: s.fontSize, height: Math.round(el.getBoundingClientRect().height), width: Math.round(el.getBoundingClientRect().width) };
        }),
      };
    };

    // Doğrudan açılış: karşılaştırma için.
    await page.goto("/");
    await page.getByRole("navigation", { name: "Ana menü" }).getByRole("link", { name: label, exact: true }).first().click();
    await page.waitForURL((u) => u.pathname !== "/");
    const path = new URL(page.url()).pathname;
    const direct = await (async () => {
      await page.goto(path);
      return headOf();
    })();

    // Menüyle geçiş: oda sahnesi önce yüklenir, sonra istemci tarafında sayfa değişir.
    await page.goto("/");
    await expect(page.locator("a.zone").first()).toBeVisible();
    await page.getByRole("navigation", { name: "Ana menü" }).getByRole("link", { name: label, exact: true }).first().click();
    await page.waitForURL((u) => u.pathname === path);
    const viaMenu = await headOf();

    expect(viaMenu.position).toBe("static");
    // Başlık açıklamanın üstünde biter, üst üste binmez.
    expect(viaMenu.h1.y + viaMenu.h1.height).toBeLessThanOrEqual(viaMenu.lead.y + 0.5);
    // "Odaya dön" doğrudan açılıştaki boyutunda kalır.
    expect(viaMenu.back).toEqual(direct.back);
  });
}

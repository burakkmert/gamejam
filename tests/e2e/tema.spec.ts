// Etkinlik teması alt sayfalarda: başvuru, program, galeri, sonuçlar, takım ve jam sayfaları etkinliğin
// ana sayfasıyla aynı rengi ve yazı tipini kullanır; oda başlığı yerinde kalır.

import { expect, test, type Page } from "@playwright/test";
import { ACCOUNTS, EVENTS, expectAccessible, login } from "./helpers";

/** Etkinlik ana sayfasındaki giriş bölümünün rengi ve başlık yazı tipi. */
async function homeTheme(page: Page, slug: string) {
  await page.goto(`/etkinlik/${slug}`);
  const h1 = page.locator("main h1").first();
  return {
    color: await h1.evaluate((el) => getComputedStyle(el.closest("section")!).backgroundColor),
    font: await h1.evaluate((el) => getComputedStyle(el).fontFamily),
  };
}

async function expectThemedBand(page: Page, path: string, theme: { color: string; font: string }, name: string) {
  await page.goto(path);
  // Oda başlığı (şerit ve sayfa başlığı) bozulmadan duruyor.
  await expect(page.locator(".oda-sayfa-bas .oda-iz-serit")).toBeVisible();
  await expect(page.locator(".oda-sayfa-bas h1")).toBeVisible();
  const band = page.locator("[data-etkinlik-temasi]");
  await expect(band).toBeVisible();
  await expect(band).toHaveAccessibleName(new RegExp(name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));
  expect(await band.evaluate((el) => getComputedStyle(el).backgroundColor)).toBe(theme.color);
  expect(await band.locator("span.truncate").evaluate((el) => getComputedStyle(el).fontFamily)).toBe(theme.font);
}

test("herkese açık alt sayfalar etkinliğin temasıyla", async ({ page }) => {
  const theme = await homeTheme(page, EVENTS.jam);
  const name = (await page.locator("main h1").first().textContent())!.trim();
  for (const sub of ["galeri", "sonuclar", "basvuru"]) {
    await expectThemedBand(page, `/etkinlik/${EVENTS.jam}/${sub}`, theme, name);
  }
  await expectAccessible(page);
});

test("katılımcı sayfaları (program, takım, jam) etkinliğin temasıyla", async ({ page }) => {
  await login(page, ACCOUNTS.participant);
  const theme = await homeTheme(page, EVENTS.jam);
  const name = (await page.locator("main h1").first().textContent())!.trim();
  for (const sub of ["program", "takim", "jam"]) {
    await expectThemedBand(page, `/etkinlik/${EVENTS.jam}/${sub}`, theme, name);
  }
  await expectAccessible(page);
});

test("arşivlenmiş etkinliğin alt sayfası kendi tema sürümüyle", async ({ page }) => {
  await page.goto(`/etkinlik/${EVENTS.archived}/galeri`);
  await expect(page.locator("[data-etkinlik-temasi]")).toHaveAttribute("data-etkinlik-temasi", /^(v\d+|varsayilan)$/);
});

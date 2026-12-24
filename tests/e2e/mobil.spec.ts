// Telefon görünümü: menü, oda kartları, taşma, odadan "Odaya dön".

import { expect, test, type Page } from "@playwright/test";
import { ACCOUNTS, expectAccessible, expectOnScreen, login, noHorizontalOverflow } from "./helpers";

test("menü açılır, yedi odayı içerir ve Esc ile kapanır", async ({ page }) => {
  await page.goto("/");
  await noHorizontalOverflow(page);
  const button = page.getByRole("button", { name: "Menüyü aç" });
  await button.click();
  const sheet = page.locator(".menu-sheet");
  await expect(sheet).toHaveAttribute("data-open", "true");
  await expect(sheet.getByRole("link", { name: "Kayıtlı Oyunlar", exact: true })).toBeVisible();
  await expect(sheet.locator("section").first().getByRole("listitem")).toHaveCount(7);
  await page.keyboard.press("Escape");
  await expect(sheet).toHaveAttribute("data-open", "false");
});

test("oda kartına dokununca ilgili sayfa açılır", async ({ page }) => {
  await page.goto("/");
  await page.locator('a[data-room="arcade"]:visible').tap();
  await page.waitForURL("**/oyunlar");
  await expect(page.locator("h1:visible").first()).toBeVisible();
});

test("giriş yapmış kullanıcıda başlık taşmaz; form sayfaları erişilebilir", async ({ page }) => {
  await login(page, ACCOUNTS.participant);
  for (const path of ["/", "/panel", "/panel/profil"]) {
    await page.goto(path);
    await noHorizontalOverflow(page);
  }
  await page.goto("/panel/profil");
  await expectAccessible(page);
});

// --- oyun odası (telefon): yakınlaşmalarda "Odaya dön" ekranın köşesinde durur, sayfa kaysa da görünür.

const backButton = (page: Page) => page.getByRole("button", { name: "Odaya dön", exact: true });

async function openRoom(page: Page) {
  await page.goto("/");
  await expect(page.locator("a.zone").first()).toBeAttached();
  await expect(page.getByRole("group", { name: "Oyun kolu" })).toBeVisible();
}

/** Tek "Odaya dön" düğmesi; TV ekranında ve panelde ikinci bir geri düğmesi yok. */
async function expectBack(page: Page) {
  await expect(backButton(page)).toHaveCount(1);
  await expect(page.locator(".oda-ekran, .oda-panel").getByRole("button", { name: /geri|odaya dön/i })).toHaveCount(0);
  await expectOnScreen(page, backButton(page));
}

async function expectHome(page: Page) {
  await expect(backButton(page)).toHaveCount(0);
  await expect(page.locator("section.oda")).not.toHaveClass(/mesgul/);
}

test("odada TV ve eşya yakınlaşmasında 'Odaya dön' görünür, dokununca odaya döner", async ({ page }) => {
  await openRoom(page);
  // Oyun kolunun ✕ tuşu seçili TV satırına (Ana Sahne) girer.
  await page.getByRole("button", { name: "Seç", exact: true }).tap();
  await expect(page.locator(".oda-ekran")).toBeVisible();
  await expectBack(page);
  await backButton(page).tap();
  await expectHome(page);

  // Eşya: panel odanın altında açılır; panelin sonuna kaydırılınca da düğme ekranda kalır.
  await page.locator('a.oda-spot[data-zone="jury"]').click();
  const panel = page.locator(".oda-panel");
  await expect(panel).toBeVisible();
  await expectBack(page);
  await panel.locator(".oda-satir").last().scrollIntoViewIfNeeded();
  await expectBack(page);
  await backButton(page).tap();
  await expectHome(page);
});

test("oyun yüklenirken 'Odaya dön' oyunu iptal eder", async ({ page }) => {
  await openRoom(page);
  // Oyun Salonu telefonda ilk kadrajın dışında; oyun kolunun sol tuşu odada oraya yürür.
  await page.getByRole("button", { name: "Sol", exact: true }).tap();
  await expect(page.locator(".oda-panel h2")).toHaveText("Oyun Salonu");
  const cassette = page.locator(".oda-panel a.oda-kaset").first();
  await cassette.scrollIntoViewIfNeeded();
  await cassette.tap();
  await expect(page.getByRole("group", { name: "Oyun yükleniyor" })).toBeAttached();
  await expectBack(page);
  await backButton(page).tap();
  await expectHome(page);
  await page.waitForTimeout(3500);
  expect(new URL(page.url()).pathname).toBe("/");
});

test("menüdeki 'Ana sayfa' ana sayfadayken odayı başlangıç görünümüne döndürür", async ({ page }) => {
  await openRoom(page);
  await page.locator('a.oda-spot[data-zone="gallery"]').click();
  await expect(page.locator(".oda-panel")).toBeVisible();
  await page.getByRole("button", { name: "Menüyü aç" }).click();
  const sheet = page.locator(".menu-sheet");
  await expect(sheet).toHaveAttribute("data-open", "true");
  await sheet.getByRole("link", { name: "Ana sayfa", exact: true }).tap();
  await expect(sheet).toHaveAttribute("data-open", "false");
  await expectHome(page);
  await expect(page.locator(".oda-panel")).toHaveCount(0);
  expect(new URL(page.url()).pathname).toBe("/");
});

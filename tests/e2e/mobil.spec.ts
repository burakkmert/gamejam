// Telefon görünümü: menü, oda kartları, taşma.

import { expect, test } from "@playwright/test";
import { ACCOUNTS, expectAccessible, login, noHorizontalOverflow } from "./helpers";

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

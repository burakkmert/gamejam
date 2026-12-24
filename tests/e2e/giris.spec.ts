// Giriş, çıkış ve zorunlu şifre değişikliği (KT-05: geçici kimlik bilgisi).

import { expect, test } from "@playwright/test";
import { ACCOUNTS, login } from "./helpers";

test("hatalı şifre reddedilir ve hangi bilginin yanlış olduğu söylenmez", async ({ page }) => {
  await page.goto("/giris");
  await page.locator('input[name="email"]').fill(ACCOUNTS.participant);
  await page.locator('input[name="password"]').fill("yanlis-sifre-123");
  await page.locator('form button[type="submit"]').click();
  await expect(page.locator('form [role="alert"]')).toContainText(/e-posta veya şifre/i);
  await expect(page).toHaveURL(/\/giris/);
});

test("giriş yapmamış kullanıcı korumalı sayfadan giriş sayfasına gider", async ({ page }) => {
  await page.goto("/panel");
  await expect(page).toHaveURL(/\/giris/);
  await page.goto("/yonetim/kullanicilar");
  await expect(page).toHaveURL(/\/giris/);
});

test("organizatör giriş yapar, panelini görür ve çıkış yapar", async ({ page }) => {
  await login(page, ACCOUNTS.organizer);
  await page.goto("/panel");
  await expect(page.locator("h1:visible").first()).toBeVisible();
  await expect(page.getByRole("heading", { level: 1, name: "Merhaba, Demo Organizatör" })).toBeVisible();
  // Çıkış bir form gönderimidir; oturum silinip yönlendirme bitmeden sonraki sayfaya geçilmez.
  await Promise.all([page.waitForURL((url) => url.pathname !== "/panel"), page.getByRole("button", { name: /çıkış/i }).first().click()]);
  await page.goto("/panel");
  await expect(page).toHaveURL(/\/giris/);
});

test("KT-05: geçici şifreli hesap şifresini değiştirmeden hiçbir sayfaya geçemez", async ({ page }) => {
  await login(page, ACCOUNTS.newcomer);
  await expect(page).toHaveURL(/\/sifre-degistir/);
  await page.goto("/panel");
  await expect(page).toHaveURL(/\/sifre-degistir/);
});

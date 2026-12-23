// Kullanıcı akışları: odaya giriş ve dönüş, eğitim takvimi, takvim dosyası.

import { expect, test } from "@playwright/test";
import { ACCOUNTS, collectErrors, EVENTS, login } from "./helpers";

test("stüdyodan arşiv odasına girilir ve stüdyoya dönülür", async ({ page }) => {
  const errors = collectErrors(page);
  await page.goto("/");
  await page.locator('a.zone[data-zone="archive"]').click();
  await page.waitForURL("**/arsiv");
  await expect(page.locator("h1:visible").first()).toContainText(/arşiv/i);
  await expect(page.locator("#room-transition-veil")).toHaveCount(0, { timeout: 15_000 });
  await page.getByRole("link", { name: /Stüdyoya dön/ }).click();
  await page.waitForURL((u) => u.pathname === "/");
  await expect(page.locator("#room-transition-veil")).toHaveCount(0, { timeout: 15_000 });
  await expect(page.locator("a.zone")).toHaveCount(7);
  expect(errors).toEqual([]);
});

test("arşivde yıl rafı süzer; kupa rafı görünür", async ({ page }) => {
  await page.goto("/arsiv");
  await expect(page.getByRole("heading", { name: /Son şampiyonlar/ })).toBeVisible();
  await page.getByRole("link", { name: "2025 yılı" }).click();
  await expect(page).toHaveURL(/yil=2025/);
  await expect(page.locator("main")).toContainText(/2025 rafı/);
});

test("katılımcı eğitim takvimini görür ve takvim dosyasını indirir", async ({ page }) => {
  await login(page, ACCOUNTS.participant);
  await page.goto(`/etkinlik/${EVENTS.jam}/program?gorunum=takvim`);
  await expect(page.getByRole("heading", { level: 2 }).first()).toBeVisible();
  const [download] = await Promise.all([page.waitForEvent("download"), page.getByRole("link", { name: /Takvimime ekle/ }).click()]);
  expect(download.suggestedFilename()).toBe(`${EVENTS.jam}-egitim-programi.ics`);
  const text = await (await download.createReadStream())?.toArray().then((c) => Buffer.concat(c).toString("utf8"));
  expect(text).toContain("BEGIN:VCALENDAR");
  expect(text).toMatch(/BEGIN:VEVENT[\s\S]+END:VEVENT/);
});

test("katılımcı profilini günceller", async ({ page }) => {
  await login(page, ACCOUNTS.participant);
  await page.goto("/panel/profil");
  await page.locator('input[name="phone"]').fill("12");
  await page.locator('form button[type="submit"]').click();
  await expect(page.getByText(/10–15 rakam/)).toBeVisible();
  await page.locator('input[name="phone"]').fill("0532 111 22 33");
  await page.locator('form button[type="submit"]').click();
  await expect(page.getByText("Profiliniz güncellendi.")).toBeVisible();
});

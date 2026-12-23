// Yetki engelleri, gerçek HTTP istekleriyle (KT-06, KT-07, KT-18'in kullanıcı tarafı).

import { expect, test } from "@playwright/test";
import { ACCOUNTS, EVENTS, login } from "./helpers";

test("KT-06: başkasının transkripti indirilemez (404); organizatör indirebilir", async ({ browser }) => {
  const org = await browser.newContext();
  const orgPage = await org.newPage();
  await login(orgPage, ACCOUNTS.organizer);
  await orgPage.goto(`/yonetim/etkinlikler/${EVENTS.jam}/basvurular`);
  // Başvuru detayı bağlantısı (/basvurular/<kimlik>); sekme bağlantısı ve dışa aktarma hariç.
  await orgPage.locator(`a[href^="/yonetim/etkinlikler/${EVENTS.jam}/basvurular/c"]`).first().click();
  const href = await orgPage.locator('a[href^="/api/dosyalar/"]').first().getAttribute("href");
  expect(href).toBeTruthy();
  const asOrganizer = await orgPage.request.get(href!, { maxRedirects: 0 });
  expect(asOrganizer.status()).toBe(302);

  const other = await browser.newContext();
  const otherPage = await other.newPage();
  await login(otherPage, ACCOUNTS.jury);
  expect((await otherPage.request.get(href!, { maxRedirects: 0 })).status()).toBe(404);

  const anon = await browser.newContext();
  expect((await anon.request.get(href!, { maxRedirects: 0 })).status()).toBe(404);
  await Promise.all([org.close(), other.close(), anon.close()]);
});

test("KT-07: katılımcı yönetim sayfalarını ve tutarları göremez", async ({ page }) => {
  await login(page, ACCOUNTS.participant);
  for (const tab of ["butce", "basvurular", "hakedis", "istatistik"]) {
    await page.goto(`/yonetim/etkinlikler/${EVENTS.jam}/${tab}`);
    const main = page.locator("main");
    await expect(main).toContainText(/yetkiniz yok|bulunamadı/i);
    await expect(main).not.toContainText("₺");
  }
  // Rolü olmadığı etkinliğin yönetim sayfası hiç görünmez.
  await page.goto(`/yonetim/etkinlikler/${EVENTS.camp}/basvurular`);
  await expect(page.locator("body")).toContainText(/Sayfa bulunamadı|yetkiniz yok/i);
  await expect(page.locator("body")).not.toContainText("₺");
});

test("KT-07: dışa aktarma uçları yetkisiz kullanıcıya veri vermez", async ({ page }) => {
  await login(page, ACCOUNTS.participant);
  for (const path of [`/yonetim/etkinlikler/${EVENTS.jam}/butce/disa-aktar`, `/yonetim/etkinlikler/${EVENTS.jam}/basvurular/disa-aktar`]) {
    const res = await page.request.get(path, { maxRedirects: 0 });
    expect([403, 404]).toContain(res.status());
    expect(await res.text()).not.toMatch(/;\d+[.,]\d{2}/);
  }
});

test("KT-18: eğitmen hakediş sayfasında yalnızca kendi kaydını görür", async ({ page }) => {
  await login(page, ACCOUNTS.instructor);
  await page.goto(`/etkinlik/${EVENTS.jam}/hakedis`);
  const main = page.locator("main");
  await expect(main).toBeVisible();
  await expect(main).not.toContainText("Demo Yardımcı Eğitmen");
});

test("yönetici olmayan kullanıcı listesine erişemez", async ({ page }) => {
  await login(page, ACCOUNTS.organizer);
  await page.goto("/yonetim/kullanicilar");
  await expect(page.locator("main")).toContainText(/yetkiniz yok/i);
  await expect(page.locator("main")).not.toContainText(ACCOUNTS.participant);
});

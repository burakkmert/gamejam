// Ana sayfadaki oyun odası (geniş ekran): yakınlaşmalardan "Odaya dön", oyun yüklenirken geri dönüş,
// menüdeki "Ana Sayfa" kaseti. Telefondaki karşılıkları mobil.spec.ts'tedir.

import { expect, test, type Page } from "@playwright/test";
import { expectOnScreen } from "./helpers";

/** Oyun yüklenme ekranının oyun sayfasına geçtiği süreden (BOOT_NAV_MS = 2400) uzun bir bekleme. */
const PAST_BOOT_MS = 3500;

const room = (page: Page) => page.locator("section.oda");
const backButton = (page: Page) => page.getByRole("button", { name: "Odaya dön", exact: true });

async function openRoom(page: Page) {
  await page.goto("/");
  await expect(page.locator("a.zone").first()).toBeVisible();
}

/** Yakınlaşmada tek bir geri düğmesi vardır: "Odaya dön". */
async function expectSingleBack(page: Page) {
  await expect(backButton(page)).toHaveCount(1);
  await expect(page.getByRole("button", { name: /geri|odaya dön/i })).toHaveCount(1);
  await expectOnScreen(page, backButton(page));
}

async function expectHome(page: Page) {
  await expect(backButton(page)).toHaveCount(0);
  await expect(room(page)).not.toHaveClass(/mesgul/);
  await expect(page.locator(".oda-panel")).toHaveCount(0);
  await expect(page.locator(".oda-ekran")).toHaveCount(0);
}

/** Oyun Salonu'nu açıp ilk kasete basar; yüklenme ekranı açılır. */
async function bootGame(page: Page) {
  await page.locator('a.oda-spot[data-zone="arcade"]').click();
  const cassette = page.locator(".oda-panel a.oda-kaset").first();
  await expect(cassette).toBeVisible();
  await cassette.click();
  await expect(page.getByRole("group", { name: "Oyun yükleniyor" })).toBeVisible();
}

test.describe("oyun odası: Odaya dön", () => {
  test("TV yakınlaşmalarında tek 'Odaya dön' düğmesi görünür ve odaya döndürür", async ({ page }) => {
    await openRoom(page);
    await expectHome(page);
    for (const zone of ["stage", "desks"]) {
      await page.locator(`.oda-menu a[data-zone="${zone}"]`).click();
      await expect(page.locator(".oda-ekran")).toBeVisible();
      await expectSingleBack(page);
      await backButton(page).click();
      await expectHome(page);
    }
    // Bug Avı da bir TV yakınlaşmasıdır.
    await page.locator(".oda-menu").getByRole("button", { name: "Bug Avı" }).click();
    await expectSingleBack(page);
    await backButton(page).click();
    await expectHome(page);
  });

  test("eşya yakınlaşmalarının hepsinde tek 'Odaya dön' düğmesi görünür ve odaya döndürür", async ({ page }) => {
    await openRoom(page);
    for (const zone of ["gallery", "arcade", "jury", "program", "archive"]) {
      await page.locator(`a.oda-spot[data-zone="${zone}"]`).click();
      await expect(page.locator(".oda-panel")).toBeVisible();
      await expectSingleBack(page);
      await backButton(page).click();
      await expectHome(page);
    }
  });

  test("oyun yüklenirken 'Odaya dön' oyunu iptal eder; oyun sonradan kendiliğinden açılmaz", async ({ page }) => {
    await openRoom(page);
    await bootGame(page);
    await expectSingleBack(page);
    // Yüklenme çubuğu çıkana kadar bekle: TV açılmış, sayfa geçişi sırada.
    await expect(page.locator(".oda-ekran .oda-bar")).toBeVisible();
    await backButton(page).click();
    await expectHome(page);
    await page.waitForTimeout(PAST_BOOT_MS);
    expect(new URL(page.url()).pathname).toBe("/");
    await expectHome(page);
  });

  test("oyun yüklenirken Esc oyunu iptal eder ve odak odaya döner", async ({ page }) => {
    await openRoom(page);
    await bootGame(page);
    // Yüklenme ekranı odağı alır; ekran okuyucu "Oyun yükleniyor" duyar.
    await expect(page.getByRole("group", { name: "Oyun yükleniyor" })).toBeFocused();
    await page.keyboard.press("Escape");
    await expectHome(page);
    await expect(page.locator('a.oda-spot[data-zone="arcade"]')).toBeFocused();
    await page.waitForTimeout(PAST_BOOT_MS);
    expect(new URL(page.url()).pathname).toBe("/");
  });

  test("klavyeyle: panelden Shift+Tab 'Odaya dön'e gelir, Enter odaya döndürür; TV'den Esc döndürür", async ({ page }) => {
    await openRoom(page);
    const arcade = page.locator('a.oda-spot[data-zone="arcade"]');
    await arcade.focus();
    await page.keyboard.press("Enter");
    await expect(page.locator(".oda-panel")).toBeFocused();
    await page.keyboard.press("Shift+Tab");
    await expect(backButton(page)).toBeFocused();
    await page.keyboard.press("Enter");
    await expectHome(page);
    await expect(arcade).toBeFocused();

    const stage = page.locator('.oda-menu a[data-zone="stage"]');
    await stage.focus();
    await page.keyboard.press("Enter");
    await expect(page.locator(".oda-ekran")).toBeFocused();
    await expectSingleBack(page);
    await page.keyboard.press("Escape");
    await expectHome(page);
    await expect(stage).toBeFocused();
  });

  test.describe("hareketi azalt açıkken", () => {
    test.use({ reducedMotion: "reduce" });

    test("'Odaya dön' yakınlaşmalarda çalışır; kaset yüklenme ekranı olmadan oyunu açar", async ({ page }) => {
      await openRoom(page);
      await page.locator('a.oda-spot[data-zone="jury"]').click();
      await expectSingleBack(page);
      await backButton(page).click();
      await expectHome(page);

      await page.locator('.oda-menu a[data-zone="stage"]').click();
      await expectSingleBack(page);
      await backButton(page).click();
      await expectHome(page);

      await page.locator('a.oda-spot[data-zone="arcade"]').click();
      await page.locator(".oda-panel a.oda-kaset").first().click();
      await page.waitForURL("**/oyunlar/**");
    });
  });
});

test.describe("menüdeki Ana Sayfa kaseti", () => {
  const homeCassette = (page: Page) =>
    page.getByRole("navigation", { name: "Ana menü" }).getByRole("link", { name: "Ana Sayfa", exact: true });

  test("ana sayfadayken odayı başlangıç görünümüne döndürür", async ({ page }) => {
    await openRoom(page);
    const stage = page.locator('.oda-menu a[data-zone="stage"]');
    await expect(stage).toHaveAttribute("aria-current", "true");

    // TV'de başka bir satıra girilmişken.
    await page.locator('.oda-menu a[data-zone="desks"]').click();
    await expect(page.locator(".oda-ekran")).toBeVisible();
    await homeCassette(page).click();
    await expectHome(page);
    await expect(stage).toHaveAttribute("aria-current", "true");
    expect(new URL(page.url()).pathname).toBe("/");

    // Eşya yakınlaşmasındayken.
    await page.locator('a.oda-spot[data-zone="gallery"]').click();
    await expect(page.locator(".oda-panel")).toBeVisible();
    await homeCassette(page).click();
    await expectHome(page);
  });

  test("oyun yüklenirken basılınca oyun açılmaz", async ({ page }) => {
    await openRoom(page);
    await bootGame(page);
    await homeCassette(page).click();
    await expectHome(page);
    await page.waitForTimeout(PAST_BOOT_MS);
    expect(new URL(page.url()).pathname).toBe("/");
  });

  test("başka sayfadayken ana sayfaya gider", async ({ page }) => {
    await page.goto("/arsiv");
    await homeCassette(page).click();
    await page.waitForURL((u) => u.pathname === "/");
    await expect(page.locator("a.zone").first()).toBeVisible();
    await expectHome(page);
  });
});

test("giriş sayfasında kayıt bağlantısı 'Kayıt ol' der", async ({ page }) => {
  await page.goto("/giris");
  const link = page.getByRole("link", { name: "Kayıt ol", exact: true });
  await expect(link).toBeVisible();
  await expect(link).toHaveAttribute("href", "/kayit");
  await expect(page.getByText("Öğrenci kaydı")).toHaveCount(0);
});

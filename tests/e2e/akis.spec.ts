// Kullanıcı akışları: odaya giriş ve dönüş, eğitim takvimi, takvim dosyası.

import { expect, test } from "@playwright/test";
import { ACCOUNTS, collectErrors, EVENTS, login } from "./helpers";

test("odada kaset rafı açılır, panelden arşive girilir ve odaya dönülür", async ({ page }) => {
  const errors = collectErrors(page);
  await page.goto("/");
  // Normal tıklamada sayfa değişmez: kamera rafa yaklaşır ve gerçek veriyle panel açılır.
  await page.locator('a.zone[data-zone="archive"]').click();
  const panel = page.getByRole("complementary", { name: "Kayıtlı Oyunlar" });
  await expect(panel).toBeVisible();
  expect(new URL(page.url()).pathname).toBe("/");
  await panel.getByRole("link", { name: "Kayıtlı Oyunlar'a git" }).click();
  await page.waitForURL("**/arsiv");
  await expect(page.locator("h1:visible").first()).toHaveText("Kayıtlı Oyunlar");
  // Sayfanın başında geldiği eşyanın izi ve odadaki adı durur.
  await expect(page.locator(".oda-iz-serit")).toContainText("Kayıtlı Oyunlar");
  await expect(page.locator("#room-transition-veil")).toHaveCount(0, { timeout: 15_000 });
  await page.getByRole("link", { name: /Odaya dön/ }).click();
  await page.waitForURL((u) => u.pathname === "/");
  await expect(page.locator("#room-transition-veil")).toHaveCount(0, { timeout: 15_000 });
  await expect(page.locator("a.zone")).toHaveCount(7);
  expect(errors).toEqual([]);
});

test("oda klavyeyle gezilir: eşya paneli Esc ile kapanır, TV menüsünden Bug Avı açılır", async ({ page }) => {
  const errors = collectErrors(page);
  await page.goto("/");
  const gallery = page.locator('a.zone[data-zone="gallery"]');
  // Oda akarak gelir; bölge görünür olduğunda JS bağlanmış ve kamera hazırdır.
  await expect(gallery).toBeVisible();
  await gallery.focus();
  await page.keyboard.press("Enter");
  const panel = page.getByRole("complementary", { name: "Anı Duvarı" });
  await expect(panel).toBeVisible();
  await expect(panel).toBeFocused();
  // Sağ ok bir sonraki eşyaya (Oyun Salonu) geçer.
  await page.keyboard.press("ArrowRight");
  await expect(page.getByRole("complementary", { name: "Oyun Salonu" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("complementary")).toHaveCount(0);
  await expect(page.locator('a.zone[data-zone="arcade"]')).toBeFocused();
  // Bölge bağlantısı yeni sekmede açılırsa doğrudan sayfaya gider (gerçek href).
  await expect(page.locator('a.zone[data-zone="arcade"]')).toHaveAttribute("href", "/oyunlar");
  // Bug Avı yalnızca açılınca yüklenir; TV ekranı açılır ve Esc ile odaya dönülür.
  await page.getByRole("button", { name: "Bug Avı" }).click();
  await expect(page.getByRole("group", { name: "Bug Avı" })).toBeVisible();
  await page.keyboard.press("ArrowLeft");
  await page.keyboard.press("Escape");
  await expect(page.getByRole("group", { name: "Bug Avı" })).toHaveCount(0);
  // Ses kapalı başlar.
  await expect(page.getByRole("button", { name: "Ses kapalı" })).toHaveAttribute("aria-pressed", "false");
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

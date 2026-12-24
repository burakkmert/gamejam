// Kritik işlem onayı: geri dönüşsüz düğme önce ne olacağını anlatan bir <dialog> açar.
// Vazgeç ve Esc hiçbir şey yapmaz ve odağı düğmeye geri verir; Evet işlemi yapar. Tarayıcının confirm()
// penceresi hiç açılmaz. JavaScript kapalıyken düğme formu doğrudan gönderir.

import { expect, test, type Page } from "@playwright/test";
import { ACCOUNTS, EVENTS, expectAccessible, login } from "./helpers";

const CONTENT = `/yonetim/etkinlikler/${EVENTS.jam}/icerik`;

async function addFaq(page: Page, question: string) {
  await page.goto(CONTENT);
  const form = page.locator("form").filter({ has: page.getByRole("button", { name: "Soru ekle" }) });
  await form.getByLabel("Soru").fill(question);
  await form.getByLabel("Cevap").fill("Onay penceresi denemesi.");
  await form.getByRole("button", { name: "Soru ekle" }).click();
  await expect(page.getByText(question)).toBeVisible();
}

function faqRow(page: Page, question: string) {
  return page.getByRole("listitem").filter({ hasText: question });
}

test("silme onay penceresi: Vazgeç, Esc, odak dönüşü ve Evet", async ({ page }) => {
  page.on("dialog", (d) => {
    throw new Error(`tarayıcı penceresi açıldı: ${d.message()}`);
  });
  await login(page, ACCOUNTS.organizer);
  const question = `Onay denemesi ${Date.now()}?`;
  await addFaq(page, question);

  const remove = faqRow(page, question).getByRole("button", { name: "Kaldır" });
  await expect(remove).toHaveAttribute("aria-haspopup", "dialog");

  // Fareyle aç: pencere ne olacağını söyler, ekran okuyucu için adı ve açıklaması var, odak Vazgeç'te.
  await remove.click();
  const dialog = page.getByRole("dialog", { name: "Emin misiniz?" });
  await expect(dialog).toBeVisible();
  await expect(dialog).toHaveAccessibleDescription(`"${question}" sorusu kaldırılır.`);
  await expect(dialog.getByRole("button", { name: "Vazgeç" })).toBeFocused();
  await expectAccessible(page);

  // Vazgeç: kapanır, odak düğmeye döner, kayıt yerinde.
  await dialog.getByRole("button", { name: "Vazgeç" }).click();
  await expect(dialog).toBeHidden();
  await expect(remove).toBeFocused();
  await expect(page.getByText(question)).toBeVisible();

  // Klavyeyle aç, Esc ile kapat.
  await page.keyboard.press("Enter");
  await expect(dialog).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(remove).toBeFocused();
  await page.reload();
  await expect(page.getByText(question)).toBeVisible();

  // Klavyeyle Evet: kayıt kalkar.
  await faqRow(page, question).getByRole("button", { name: "Kaldır" }).focus();
  await page.keyboard.press("Enter");
  await expect(dialog).toBeVisible();
  await page.keyboard.press("Tab");
  await expect(dialog.getByRole("button", { name: "Evet" })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.getByText(question)).toHaveCount(0);
});

test.describe("JavaScript kapalı", () => {
  test.use({ javaScriptEnabled: false });

  test("onaylı düğme formu bugünkü gibi doğrudan gönderir", async ({ page }) => {
    await login(page, ACCOUNTS.organizer);
    const question = `JS kapalı onay ${Date.now()}?`;
    await addFaq(page, question);
    await faqRow(page, question).getByRole("button", { name: "Kaldır" }).click();
    await page.goto(CONTENT);
    await expect(page.getByText(question)).toHaveCount(0);
  });
});

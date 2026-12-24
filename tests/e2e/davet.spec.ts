// Davetle hesap açma, uçtan uca: yönetici davet eder, kişi e-postadaki bağlantıyla şifresini belirler
// ve giriş yapar. E-posta gerçek SMTP sunucusuna (Mailpit) gider; bağlantı oradan okunur, çünkü
// ekranda ve veritabanında bulunmaz.

import { expect, test, type APIRequestContext } from "@playwright/test";
import { ACCOUNTS, EVENTS, login } from "./helpers";

/** Mailpit'in adresi: CI'da servis olarak 8025'te çalışır; yerelde MAIL_UI_PORT ile değişebilir. */
const MAILPIT = process.env.MAILPIT_URL ?? `http://localhost:${process.env.MAIL_UI_PORT ?? "8025"}`;
const PASSWORD = "Davet-Sifre-2027";

async function inviteLinkFor(request: APIRequestContext, email: string): Promise<string> {
  let text = "";
  await expect
    .poll(
      async () => {
        const search = await request.get(`${MAILPIT}/api/v1/search?query=${encodeURIComponent(`to:"${email}"`)}`);
        const { messages } = (await search.json()) as { messages: { ID: string }[] };
        if (messages.length === 0) return false;
        const message = await request.get(`${MAILPIT}/api/v1/message/${messages[0].ID}`);
        text = ((await message.json()) as { Text: string }).Text;
        return true;
      },
      { message: `${email} adresine davet e-postası gelmedi`, timeout: 20_000 },
    )
    .toBe(true);
  const match = /https?:\/\/\S+\/hesap-ac\?token=\S+/.exec(text);
  expect(match, "e-postada davet bağlantısı yok").not.toBeNull();
  return match![0];
}

test("yönetici davet eder; kişi bağlantıda şifresini belirler, giriş yapar; bağlantı ikinci kez çalışmaz", async ({ page, browser, request }) => {
  const email = `davet-${Date.now()}@e2e.gamejam.local`;
  const name = "Davetli Jüri Üyesi";

  await login(page, ACCOUNTS.admin);
  await page.goto("/yonetim/kullanicilar");
  const form = page.locator("section", { has: page.getByRole("heading", { name: "Kişi davet et" }) });
  await form.getByLabel("Ad soyad").fill(name);
  await form.getByLabel("E-posta").fill(email);
  await form.locator('select[name="eventId"]').selectOption({ index: 1 });
  await form.locator('select[name="role"]').selectOption("JURY");
  await form.getByRole("button", { name: "Davet gönder" }).click();
  await expect(form.getByText(`Davet ${email} adresine gönderildi`)).toBeVisible();
  // Bağlantı ya da şifre ekranda gösterilmez.
  await expect(page.locator("body")).not.toContainText("hesap-ac");
  await expect(page.locator("body")).not.toContainText("token=");

  await page.goto(`/yonetim/kullanicilar?q=${encodeURIComponent(email)}`);
  const row = page.getByRole("listitem").filter({ hasText: email });
  await expect(row.getByText("Davet bekliyor")).toBeVisible();
  await expect(row.getByRole("button", { name: "Daveti yeniden gönder" })).toBeVisible();

  const link = await inviteLinkFor(request, email);

  // Davet edilen kişi başka bir tarayıcıda: şifresini belirlemeden giriş yapamaz.
  const context = await browser.newContext();
  const guest = await context.newPage();
  await guest.goto("/giris");
  await guest.locator('input[name="email"]').fill(email);
  await guest.locator('input[name="password"]').fill(PASSWORD);
  await guest.locator('form button[type="submit"]').click();
  await expect(guest.getByText("E-posta veya şifre hatalı.")).toBeVisible();

  await guest.goto(link);
  await expect(guest.getByRole("heading", { level: 1, name: "Hesabını aç" })).toBeVisible();
  await guest.getByLabel("Şifre", { exact: true }).fill(PASSWORD);
  await guest.getByLabel("Şifre (tekrar)").fill(PASSWORD);
  await guest.getByRole("button", { name: "Şifremi belirle" }).click();
  await expect(guest.getByText("Şifreniz belirlendi")).toBeVisible();

  await login(guest, email, PASSWORD);
  await guest.goto("/panel");
  await expect(guest.getByRole("heading", { level: 1, name: `Merhaba, ${name}` })).toBeVisible();

  // Kullanılmış bağlantı.
  await guest.goto(link);
  await expect(guest.getByText("Davet bağlantısı geçersiz")).toBeVisible();
  await expect(guest.getByLabel("Şifre (tekrar)")).toHaveCount(0);
  await context.close();

  // Listede artık bekleyen davet yok.
  await page.goto(`/yonetim/kullanicilar?q=${encodeURIComponent(email)}`);
  await expect(page.getByRole("listitem").filter({ hasText: email }).getByText("Davet bekliyor")).toHaveCount(0);
});

test("bağlantısı olmayan ya da uydurma bağlantı şifre formu göstermez", async ({ page }) => {
  await page.goto("/hesap-ac?token=uydurma-bir-deger");
  await expect(page.getByText("Davet bağlantısı geçersiz")).toBeVisible();
  await expect(page.locator('input[name="newPassword"]')).toHaveCount(0);
  await page.goto("/hesap-ac");
  await expect(page.getByText("Davet bağlantısı geçersiz")).toBeVisible();
});

test("organizatör sistem geneli davet sayfasına giremez", async ({ page }) => {
  await login(page, ACCOUNTS.organizer);
  await page.goto("/yonetim/kullanicilar");
  await expect(page.getByText("Bu sayfayı görüntüleme yetkiniz yok.")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Kişi davet et" })).toHaveCount(0);
});

test("giriş ve kayıt sayfaları kimin nereden gireceğini söyler", async ({ page }) => {
  await page.goto("/giris");
  await expect(page.getByText("Öğrenci, eğitmen, jüri ve organizatör aynı yerden girer")).toBeVisible();
  await page.goto("/kayit");
  await expect(page.getByText("Eğitmen ya da jüriyseniz hesabınızı organizasyon ekibi davetle de açabilir")).toBeVisible();
});

test("organizatör Roller sayfasında hesabı olmayan kişiyi davet eder; kişi listede davet bekler", async ({ page, request }) => {
  const email = `rol-davet-${Date.now()}@e2e.gamejam.local`;
  await login(page, ACCOUNTS.organizer);
  await page.goto(`/yonetim/etkinlikler/${EVENTS.jam}/roller`);
  const form = page.locator("form", { has: page.getByRole("button", { name: "Rolü ata ya da davet et" }) });
  await form.getByLabel("E-posta").fill(email);
  await form.locator('select[name="role"]').selectOption("INSTRUCTOR");

  // Hesap yoksa ad soyad istenir.
  await form.getByRole("button", { name: "Rolü ata ya da davet et" }).click();
  await expect(form.getByText("Hesap yok: davet için ad ve soyadı girin.")).toBeVisible();

  // Gönderimden sonra form alanları boşalır; kişi bilgileri yeniden girilir.
  await form.getByLabel("E-posta").fill(email);
  await form.locator('select[name="role"]').selectOption("INSTRUCTOR");
  await form.getByLabel("Ad soyad (hesabı yoksa)").fill("Davetli Eğitmen");
  await form.getByRole("button", { name: "Rolü ata ya da davet et" }).click();
  await expect(form.getByText(`davet ${email} adresine gönderildi`)).toBeVisible();
  await expect(page.locator("body")).not.toContainText("token=");

  await page.reload();
  const row = page.getByRole("listitem").filter({ hasText: email });
  await expect(row.getByText("Davet bekliyor")).toBeVisible();
  await expect(row.getByText("Eğitmen", { exact: true })).toBeVisible();
  expect(await inviteLinkFor(request, email)).toContain("/hesap-ac?token=");
});

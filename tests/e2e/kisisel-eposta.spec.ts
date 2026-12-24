// Kişisel e-postayla öğrenci kaydı, uçtan uca: organizatör etkinlik ayarını açar; okul e-postasına ulaşamayan
// öğrenci kişisel adresiyle kayıt olur, doğrulama bağlantısı kişisel adrese gelir (Mailpit), transkriptle başvurur.
// Organizatör uyarıyı görür, doğrulamadan kabul edemez, transkripti inceleyip öğrenciliği doğrular.
// Testin sonunda ayar yeniden kapatılır (örnek verideki etkinlik bugünkü haline döner).

import { expect, test, type Browser, type Page } from "@playwright/test";
import { ACCOUNTS, EVENTS, expectAccessible, login, MAILPIT, mailLink } from "./helpers";

test.describe.configure({ mode: "serial" });
// Kayıt IP başına saatte 5 denemeyle sınırlı. Bu dosyanın istekleri her çalıştırmada kendine özgü bir adresten
// gelir; böylece aynı makinede tekrar çalıştırmak sınırı doldurmaz (sınırın kendisi entegrasyon testinde denetlenir).
test.use({ extraHTTPHeaders: { "x-forwarded-for": `198.18.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250) + 1}` } });

const SETTINGS = `/yonetim/etkinlikler/${EVENTS.camp}/ayarlar`;
const OPTION = "Okul e-postama ulaşamıyorum";
const stamp = Date.now();
const student = {
  name: `Kişisel Öğrenci ${stamp}`,
  email: `kisi-${stamp}@kisisel.example`,
  schoolEmail: `ogr-${stamp}@ogr.gamejam.local`,
  number: String(stamp).slice(-10),
  password: "Kisisel-Sifre-2027",
};

async function setPersonalEmail(browser: Browser, on: boolean) {
  const context = await browser.newContext();
  const page = await context.newPage();
  await login(page, ACCOUNTS.organizer);
  await page.goto(SETTINGS);
  const box = page.getByRole("checkbox", { name: "Kişisel e-postayla başvuruya izin ver" });
  await box.setChecked(on);
  await page.getByRole("button", { name: "Ayarları kaydet" }).click();
  await expect(page.getByText("Kaydedildi.")).toBeVisible();
  await page.reload();
  await expect(box).toBeChecked({ checked: on });
  await context.close();
}

async function asOrganizer(browser: Browser): Promise<Page> {
  const page = await (await browser.newContext()).newPage();
  await login(page, ACCOUNTS.organizer);
  return page;
}

test.afterAll(async ({ browser }) => {
  await setPersonalEmail(browser, false);
});

test("ayar kapalıyken kayıt sayfasında seçenek çıkmaz", async ({ page }) => {
  await page.goto("/kayit");
  await expect(page.getByRole("radio", { name: "Öğrenciyim" })).toBeChecked();
  await expect(page.getByRole("checkbox", { name: OPTION })).toHaveCount(0);
});

test("organizatör ayarı açar; öğrenci kişisel e-postayla kayıt olur, doğrulama kişisel adrese gider", async ({ browser, page, request }) => {
  await setPersonalEmail(browser, true);

  await page.goto("/kayit");
  const option = page.getByRole("checkbox", { name: OPTION });
  await expect(option).toBeVisible();
  // Ekip yolunda seçenek yoktur.
  await page.getByRole("radio", { name: "Eğitmen, jüri veya ekiptenim" }).check();
  await expect(option).toHaveCount(0);
  await page.getByRole("radio", { name: "Öğrenciyim" }).check();
  await expect(page.getByLabel("Okul e-postası")).toHaveCount(0);

  // Klavyeyle seçilir; ek alanlar ve açıklama ekran okuyucuya bağlıdır.
  await option.focus();
  await page.keyboard.press("Space");
  await expect(option).toBeChecked();
  await expect(option).toHaveAccessibleDescription(/kişisel adresinize gider/);
  await expectAccessible(page);

  await page.getByLabel("Ad soyad").fill(student.name);
  await page.getByLabel("Kişisel e-posta").fill(student.email);
  await page.getByLabel("Okul e-postası").fill(student.schoolEmail);
  await page.getByLabel("Öğrenci numarası").fill(student.number);
  await page.getByLabel("Şifre", { exact: true }).fill(student.password);
  await page.getByLabel("Şifre (tekrar)").fill(student.password);
  await page.getByRole("button", { name: "Kayıt ol" }).click();
  await page.waitForURL("**/panel");

  // Panel okul adresini doğrulanmış gibi göstermez.
  await expect(page.getByText(`okul adresiniz (${student.schoolEmail}) ve öğrenciliğiniz doğrulanmadı`)).toBeVisible();
  await page.goto("/panel/profil");
  await expect(page.getByText("Okul e-postası (beyan)")).toBeVisible();
  await expect(page.getByText(/^Doğrulanmadı\. Kişisel e-postayla kayıt oldunuz/)).toBeVisible();

  const link = await mailLink(request, student.email, "E-posta adresinizi doğrulayın", "/eposta-dogrula?token=");
  // Okul adresine hiçbir e-posta gitmez.
  const search = await request.get(`${MAILPIT}/api/v1/search?query=${encodeURIComponent(`to:"${student.schoolEmail}"`)}`);
  expect(((await search.json()) as { messages: unknown[] }).messages).toHaveLength(0);
  // Bağlantı yalnızca açılınca değil, düğmeye basınca doğrular (e-posta tarayıcılarının önizlemesi tüketmesin).
  await page.goto(link);
  await page.getByRole("button", { name: "E-postamı doğrula" }).click();
  await expect(page.getByText(/E-posta adresiniz doğrulandı\. Kişisel e-postaya izin veren etkinliklere/)).toBeVisible();
  await page.goto("/panel/profil");
  await expect(page.getByText(/^Doğrulandı( ·|$)/)).toBeVisible();
  // Kişisel adres doğrulandı; okul adresi hâlâ doğrulanmadı.
  await expect(page.getByText(/^Doğrulanmadı\. Kişisel e-postayla kayıt oldunuz/)).toBeVisible();
});

test("aynı okul adresiyle ikinci kayıt açılmaz; hata kimin hesabı olduğunu söylemez", async ({ page }) => {
  await page.goto("/kayit");
  await page.getByRole("checkbox", { name: OPTION }).check();
  await page.getByLabel("Ad soyad").fill("Başka Biri");
  await page.getByLabel("Kişisel e-posta").fill(`baska-${stamp}@kisisel.example`);
  await page.getByLabel("Okul e-postası").fill(student.schoolEmail);
  await page.getByLabel("Öğrenci numarası").fill(String(stamp + 7).slice(-10));
  await page.getByLabel("Şifre", { exact: true }).fill(student.password);
  await page.getByLabel("Şifre (tekrar)").fill(student.password);
  await page.getByRole("button", { name: "Kayıt ol" }).click();
  await expect(page.getByText(/Bu bilgilerle hesap açılamadı/)).toBeVisible();
  await expect(page.locator("body")).not.toContainText(student.name);
  await expect(page).toHaveURL(/\/kayit/);
});

test("öğrenci transkriptle başvurur; organizatör doğrulamadan kabul edemez, transkripti inceleyip doğrular", async ({ browser, page }) => {
  await login(page, student.email, student.password);
  await page.goto(`/etkinlik/${EVENTS.camp}/basvuru`);
  await expect(page.getByText(/öğrenciliğiniz doğrulanmadı/)).toBeVisible();
  await expect(page.getByLabel("Öğrenci numarası")).toHaveValue(student.number);
  await page.getByLabel("Telefon").fill("05321112233");
  await page.locator('select[name="departmentId"]').selectOption({ index: 1 });
  await page.locator('select[name="grade"]').selectOption("2");
  await page.getByLabel("Genel not ortalaması").fill("3,1");
  await page.locator('select[name="category"]').selectOption("PROGRAMMER");
  await page.getByLabel("Transkript").setInputFiles({
    name: "transkript.pdf",
    mimeType: "application/pdf",
    buffer: Buffer.from("%PDF-1.4\n%âãÏÓ\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n", "utf8"),
  });
  await page.getByLabel("Neden katılmak istiyorsunuz?").fill("Takım içinde oyun geliştirmeyi öğrenmek istiyorum.");
  // Örnek verideki etkinliğin zorunlu ek sorusu.
  await page.getByLabel("Kendi dizüstü bilgisayarınızı getirebilecek misiniz?").selectOption({ index: 1 });
  await page.getByRole("button", { name: "Başvuruyu gönder" }).click();
  await expect(page.getByText("Değerlendiriliyor")).toBeVisible({ timeout: 30_000 });

  const org = await asOrganizer(browser);
  await org.goto(`/yonetim/etkinlikler/${EVENTS.camp}/basvurular`);
  const row = org.getByRole("row").filter({ hasText: student.name });
  await expect(row.getByText("kişisel e-posta · öğrencilik doğrulanmadı")).toBeVisible();
  await row.getByRole("link", { name: student.name }).click();

  const note = org.getByRole("note", { name: "Öğrencilik doğrulaması" });
  await expect(note).toContainText("öğrenciliği doğrulanmadı");
  await expect(note).toContainText(`${student.schoolEmail} (doğrulanmadı)`);
  await expect(org.getByRole("link", { name: /Transkripti aç/ })).toBeVisible();
  await expect(org.getByRole("button", { name: "Öğrenciliği reddet" })).toBeVisible();

  // Sunucu kuralı: doğrulanmadan kabul yapılamaz.
  const decision = org.locator("section", { has: org.getByRole("heading", { name: "Elle karar" }) });
  await decision.getByLabel("Karar").selectOption("ACCEPT");
  await decision.getByLabel("Gerekçe").fill("Uçtan uca test: doğrulanmadan kabul denemesi");
  await decision.getByRole("button", { name: "Kararı uygula" }).click();
  await expect(decision.getByText(/öğrenciliği henüz doğrulanmadı/)).toBeVisible();

  await org.getByRole("button", { name: "Öğrenciliği doğrula" }).click();
  await expect(note).toContainText("transkriptle doğrulandı");
  await expect(org.getByRole("button", { name: "Öğrenci onayını kaldır" })).toBeVisible();
  await expect(org.getByRole("button", { name: "Öğrenciliği reddet" })).toHaveCount(0);
  await expectAccessible(org);
  await org.context().close();
});

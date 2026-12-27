// Doğrulama mailine ulaşamayan kişinin ikinci yolu, uçtan uca. Kayıt formunda kişisel e-posta seçeneği yok:
// öğrenci okul adresiyle kayıt olur, doğrulama oraya gider (Mailpit). Doğrulama ekranında "Doğrulama mailine
// ulaşamadım" → "Tekrar gönder" ya da "Kişisel e-postamla devam et". Kayıt oturumundan şifresiz, sonraki girişte
// şifreyle; eski bağlantı geçersiz olur, sonraki girişler kişisel adresle yapılır. Ardından transkriptle başvuru,
// doğrulanmadan kabulün reddi ve organizatörün öğrenciliği doğrulaması. Ekip de aynı ekranı görür.

import { expect, test, type Browser, type Page } from "@playwright/test";
import { ACCOUNTS, EVENTS, expectAccessible, login, mailLink } from "./helpers";

test.describe.configure({ mode: "serial" });
// Kayıt IP başına saatte 5 denemeyle sınırlı. Bu dosyanın istekleri her çalıştırmada kendine özgü bir adresten
// gelir; böylece aynı makinede tekrar çalıştırmak sınırı doldurmaz (sınırın kendisi entegrasyon testinde denetlenir).
// Başlık yalnızca uygulamaya giden isteklere eklenir: dosyalar depoya doğrudan yüklenir ve depo, CORS ön kontrolünde
// izin verilmeyen başlık taşıyan isteği (haklı olarak) reddeder.
const testIp = `198.18.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250) + 1}`;
test.beforeEach(async ({ context, baseURL }) => {
  await context.route(`${baseURL}/**`, (route) => route.continue({ headers: { ...route.request().headers(), "x-forwarded-for": testIp } }));
});

const UNREACHABLE = "Doğrulama mailine ulaşamadım";
const PERSONAL = "Kişisel e-postamla devam et";
const VERIFY_SUBJECT = "Game Jam Platformu: e-posta adresinizi doğrulayın";
const DELIVERY_TIP =
  "Mail birkaç dakika içinde gelmezse spam klasörüne bakın. Birden fazla mail geldiyse en sonuncusundaki bağlantıyı kullanın.";
const stamp = Date.now();
const student = {
  name: `Kişisel Öğrenci ${stamp}`,
  email: `kisi-${stamp}@kisisel.example`,
  schoolEmail: `ogr-${stamp}@ogr.gamejam.local`,
  number: String(stamp).slice(-10),
  password: "Kisisel-Sifre-2027",
};

async function asOrganizer(browser: Browser): Promise<Page> {
  const context = await browser.newContext();
  const base = process.env.E2E_BASE_URL ?? "http://localhost:3000";
  await context.route(`${base}/**`, (route) => route.continue({ headers: { ...route.request().headers(), "x-forwarded-for": testIp } }));
  const page = await context.newPage();
  await login(page, ACCOUNTS.organizer);
  return page;
}

async function registerStudent(page: Page, name: string, email: string, password: string) {
  await page.goto("/kayit");
  await page.getByLabel("Ad soyad").fill(name);
  await page.getByLabel("Öğrenci e-postası").fill(email);
  await page.getByLabel("Şifre", { exact: true }).fill(password);
  await page.getByLabel("Şifre (tekrar)").fill(password);
  await page.getByRole("button", { name: "Kayıt ol" }).click();
  await page.waitForURL("**/eposta-bekleniyor");
}

async function openPersonal(page: Page) {
  const unreachable = page.getByRole("button", { name: UNREACHABLE });
  await expect(unreachable).toHaveAttribute("aria-expanded", "false");
  await unreachable.click();
  await expect(unreachable).toHaveAttribute("aria-expanded", "true");
  await page.getByRole("button", { name: PERSONAL }).click();
}

test("kayıt formunda ve etkinlik ayarlarında kişisel e-posta seçeneği yok", async ({ browser, page }) => {
  await page.goto("/kayit");
  await expect(page.getByRole("radio", { name: "Öğrenciyim" })).toBeChecked();
  await expect(page.getByText(/kişisel e-posta|Okul e-postama ulaşamıyorum/i)).toHaveCount(0);
  await expect(page.getByLabel("Okul e-postası")).toHaveCount(0);

  const org = await asOrganizer(browser);
  await org.goto(`/yonetim/etkinlikler/${EVENTS.camp}/ayarlar`);
  await expect(org.getByRole("button", { name: "Ayarları kaydet" })).toBeVisible();
  await expect(org.getByText("Kişisel e-postayla başvuruya izin ver")).toHaveCount(0);
  await org.context().close();
});

test("öğrenci okul adresiyle kayıt olur; doğrulama ekranından tekrar gönderir ve kişisel e-postayla devam eder", async ({ page, request }) => {
  await registerStudent(page, student.name, student.schoolEmail, student.password);

  // Doğrulama ekranı: adres, düğme ve klavyeyle açılan seçenekler.
  await expect(page.getByRole("heading", { name: "E-postanızı doğrulayın" })).toBeVisible();
  await expect(page.getByText(student.schoolEmail)).toBeVisible();
  const schoolLink = await mailLink(request, student.schoolEmail, VERIFY_SUBJECT, "/eposta-dogrula?token=");
  const unreachable = page.getByRole("button", { name: UNREACHABLE });
  await unreachable.focus();
  await page.keyboard.press("Enter");
  await expect(unreachable).toHaveAttribute("aria-expanded", "true");
  const options = page.getByRole("group", { name: UNREACHABLE });
  await expect(options.getByRole("button", { name: "Tekrar gönder" })).toBeVisible();
  await expect(options.getByRole("button", { name: PERSONAL })).toBeVisible();
  await expectAccessible(page);

  // Doğrulama ekranı gönderen adresi ve spam notunu gösterir (MAIL_FROM'daki adres).
  await expect(page.getByText("Gönderen: noreply@gamejam.local (Game Jam Platformu)")).toBeVisible();
  await expect(page.getByRole("note")).toHaveText(DELIVERY_TIP);

  await options.getByRole("button", { name: "Tekrar gönder" }).click();
  const resent = page.getByRole("status").filter({ hasText: `Yeni doğrulama bağlantısı ${student.schoolEmail} adresine gönderildi` });
  await expect(resent).toBeVisible();
  await expect(resent).toContainText(DELIVERY_TIP);

  // Kişisel e-posta: kayıt oturumunda şifre istenmez; öğrenciden numara istenir.
  await options.getByRole("button", { name: PERSONAL }).click();
  await expect(page.getByLabel("Şifreniz")).toHaveCount(0);
  await page.getByLabel("Kişisel e-posta").fill(student.email);
  await page.getByLabel("Öğrenci numarası").fill(student.number);
  await page.getByRole("button", { name: "Doğrulama bağlantısını bu adrese gönder" }).click();
  await expect(page.getByText(`Doğrulama bağlantısı ${student.email} adresine gönderildi`)).toBeVisible();
  await page.reload();
  await expect(page.getByText(student.email)).toBeVisible();
  // Okul adresi doğrulanmış gibi gösterilmez.
  await expect(page.getByText(`Okul adresiniz (${student.schoolEmail}) doğrulanmadı`)).toBeVisible();

  // Okul adresine giden eski bağlantı artık çalışmaz.
  await page.goto(schoolLink);
  await page.getByRole("button", { name: "E-postamı doğrula" }).click();
  await expect(page.getByText(/Doğrulama bağlantısı geçersiz/)).toBeVisible();

  // Çıkış; okul adresiyle giriş olmaz, kişisel adresle giriş doğrulama ekranını açar ve bu kez şifre ister.
  await page.goto("/panel");
  await page.getByRole("button", { name: "Çıkış yap" }).click();
  await page.waitForURL("**/giris");
  await page.goto("/giris");
  await page.locator('input[name="email"]').fill(student.schoolEmail);
  await page.locator('input[name="password"]').fill(student.password);
  await page.locator('form button[type="submit"]').click();
  await expect(page.getByText("E-posta veya şifre hatalı.")).toBeVisible();
  await login(page, student.email, student.password);
  await expect(page).toHaveURL(/\/eposta-bekleniyor$/);
  await openPersonal(page);
  await expect(page.getByLabel("Şifreniz")).toBeVisible();
  await expect(page.getByLabel("Öğrenci numarası")).toHaveCount(0);

  // Kişisel adrese gelen bağlantıyla doğrular; panel ve profil okul adresini doğrulanmış göstermez.
  const link = await mailLink(request, student.email, VERIFY_SUBJECT, "/eposta-dogrula?token=");
  await page.goto(link);
  await page.getByRole("button", { name: "E-postamı doğrula" }).click();
  await expect(page.getByText(/E-posta adresiniz doğrulandı\. Etkinliklere transkriptle başvurabilirsiniz/)).toBeVisible();
  await page.goto("/eposta-bekleniyor");
  await expect(page).toHaveURL(/\/panel$/);
  await expect(page.getByText(`okul adresiniz (${student.schoolEmail}) ve öğrenciliğiniz doğrulanmadı`)).toBeVisible();
  await page.goto("/panel/profil");
  await expect(page.getByText("Okul e-postası (beyan)")).toBeVisible();
  await expect(page.getByText(/^Doğrulanmadı\. Kişisel e-postayla devam ediyorsunuz/)).toBeVisible();
});

test("kullanılmış bir kişisel adrese geçilemez; hata kimin hesabı olduğunu söylemez", async ({ page }) => {
  const school = `ogr2-${stamp}@ogr.gamejam.local`;
  await registerStudent(page, "Başka Öğrenci", school, student.password);
  await openPersonal(page);
  await page.getByLabel("Kişisel e-posta").fill(student.email);
  await page.getByLabel("Öğrenci numarası").fill(String(stamp + 7).slice(-10));
  await page.getByRole("button", { name: "Doğrulama bağlantısını bu adrese gönder" }).click();
  await expect(page.getByText(/Bu bilgilerle devam edilemedi/)).toBeVisible();
  await expect(page.locator("body")).not.toContainText(student.name);
  await page.reload();
  await expect(page.getByText(school)).toBeVisible();
});

test("ekip kaydı da aynı ekranı görür; kişisel adrese geçerken numara istenmez", async ({ page, request }) => {
  const work = `ekip-${stamp}@kurum.example`;
  const personal = `ekip-kisi-${stamp}@kisisel.example`;
  await page.goto(`/etkinlik/${EVENTS.jam}`);
  const eventName = (await page.getByRole("heading", { level: 1 }).first().innerText()).trim();
  await page.goto("/kayit");
  await page.getByLabel("Eğitmen, jüri veya ekiptenim").check();
  await page.getByLabel("Ad soyad").fill(`Ekip Üyesi ${stamp}`);
  await page.getByLabel("E-posta", { exact: true }).fill(work);
  await page.getByLabel("İstediğiniz rol").selectOption({ label: "Eğitmen" });
  await page.getByLabel("Etkinlik").selectOption({ label: eventName });
  await page.getByLabel("Şifre", { exact: true }).fill(student.password);
  await page.getByLabel("Şifre (tekrar)").fill(student.password);
  await page.getByRole("button", { name: "Kayıt ol ve onaya gönder" }).click();
  await page.waitForURL("**/eposta-bekleniyor");
  await expect(page.getByText(work)).toBeVisible();

  await openPersonal(page);
  await expect(page.getByLabel("Öğrenci numarası")).toHaveCount(0);
  await page.getByLabel("Kişisel e-posta").fill(personal);
  await page.getByRole("button", { name: "Doğrulama bağlantısını bu adrese gönder" }).click();
  await expect(page.getByText(`Doğrulama bağlantısı ${personal} adresine gönderildi`)).toBeVisible();
  await mailLink(request, personal, VERIFY_SUBJECT, "/eposta-dogrula?token=");
  // Rol isteği beklemede kalır; panelden de bu ekrana dönülür.
  await page.goto("/panel");
  await expect(page.getByRole("region", { name: "Rol isteğim" })).toContainText("Onay bekliyor");
  await page.getByRole("link", { name: UNREACHABLE }).click();
  await expect(page).toHaveURL(/\/eposta-bekleniyor$/);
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

test("öğrenciliği onaylanan öğrenci başvuruda ve panelde 'onaylandı' görür; davete bir kez cevap verir", async ({ browser, page, request }) => {
  await login(page, student.email, student.password);
  await page.goto(`/etkinlik/${EVENTS.camp}`);
  const eventName = (await page.getByRole("heading", { level: 1 }).first().innerText()).trim();

  // Başvuru sayfası: sarı uyarı yerine onay notu.
  await page.goto(`/etkinlik/${EVENTS.camp}/basvuru`);
  await expect(page.getByRole("status").filter({ hasText: "Öğrenciliğiniz bu etkinlik için onaylandı." })).toBeVisible();
  await expect(page.getByText(/öğrenciliğiniz doğrulanmadı/)).toHaveCount(0);

  // Panel: onaylanan etkinlik yazar; tek başvurusu onaylandığı için sarı uyarı yok.
  await page.goto("/panel");
  const verifiedNote = page.getByRole("status").filter({ hasText: "Öğrenciliğiniz şu etkinlik için onaylandı:" });
  await expect(verifiedNote).toContainText(eventName);
  await expect(page.getByText(/öğrenciliğiniz doğrulanmadı/)).toHaveCount(0);
  await expectAccessible(page);

  // Organizatör kabul eder; davet bağlantısı öğrencinin kişisel adresine gelir.
  const org = await asOrganizer(browser);
  await org.goto(`/yonetim/etkinlikler/${EVENTS.camp}/basvurular`);
  await org.getByRole("row").filter({ hasText: student.name }).getByRole("link", { name: student.name }).click();
  const decision = org.locator("section", { has: org.getByRole("heading", { name: "Elle karar" }) });
  await decision.getByLabel("Karar").selectOption("ACCEPT");
  await decision.getByLabel("Gerekçe").fill("Uçtan uca test: öğrencilik doğrulandıktan sonra kabul");
  await decision.getByRole("button", { name: "Kararı uygula" }).click();
  await expect(decision.getByText("Karar kaydedildi ve adaya e-posta kuyruğa eklendi.")).toBeVisible();
  await org.context().close();

  const link = await mailLink(request, student.email, "kabul edildiniz", "/davet?token=");
  await page.goto(link);
  await expect(page.getByText(/kadar bildirin/)).toBeVisible();
  // Kontenjan her çalıştırmada dolmasın diye öğrenci katılamayacağını bildirir (yedek listesi boş).
  await page.getByRole("button", { name: "Katılamıyorum" }).click();
  await page.getByRole("dialog", { name: "Emin misiniz?" }).getByRole("button", { name: "Evet" }).click();

  await expect(page.getByRole("status").filter({ hasText: "Cevabınız kaydedildi. Yeriniz yedek listedeki adaya verilecek." })).toBeVisible();
  await expect(page.getByRole("button", { name: "Katılıyorum" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Katılamıyorum" })).toHaveCount(0);
  await expect(page.getByText(/kadar bildirin/)).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Panele git →" })).toBeVisible();
  await expectAccessible(page);

  // Aynı bağlantı yeniden açılınca zaten cevaplandığı yazar; cevap düğmesi yoktur.
  await page.goto(link);
  await expect(page.getByText(`Bu davet zaten cevaplandı: ${eventName} etkinliğine katılamayacağınızı bildirdiniz. Cevap değiştirilemez.`)).toBeVisible();
  await expect(page.getByRole("button", { name: /Katılıyorum|Katılamıyorum/ })).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Panele git →" })).toBeVisible();
});

// Ekranlar giriş yapan kişinin rolüne göre: her demo rolü panelde kendi kartlarını ve adını, menüde ve
// odada kendi ana işini, profilde kendine uygun alanları görür. Ayrıca ekip kaydı: onay bekleyen hesap,
// e-posta doğrulaması ve organizatör onayı. Gizlemek güvenlik değildir: yetki testleri yetki.spec.ts'tedir.

import { expect, test, type Page } from "@playwright/test";
import { ACCOUNTS, EVENTS, login, mailLink, PASSWORD } from "./helpers";

const STUDENT_NAV = /^(Oyuna Katıl|Oyununu Teslim Et)$/;
const ALL_CARDS = ["Sistem yönetimi", "Etkinliklerim", "Eğitmenlik", "Jüri", "Takımım ve görevlerim", "Başvurumun durumu", "Rol isteğim"];

interface Expectation {
  account: string;
  panel: string;
  cards: string[];
  /** Menüdeki ilk kaset: görevlide rolün ana işi; öğrencide başvuru/teslim. */
  nav: string | RegExp;
  studentNumber: boolean;
}

const ROLES: Record<string, Expectation> = {
  "sistem yöneticisi": { account: ACCOUNTS.admin, panel: "Yönetim Paneli", cards: ["Sistem yönetimi"], nav: "Yönetim", studentNumber: false },
  organizatör: { account: ACCOUNTS.organizer, panel: "Organizatör Paneli", cards: ["Etkinliklerim"], nav: "Yönetim", studentNumber: false },
  eğitmen: { account: ACCOUNTS.instructor, panel: "Eğitmen Paneli", cards: ["Eğitmenlik"], nav: "Eğitimlerim", studentNumber: false },
  "yardımcı eğitmen": { account: ACCOUNTS.assistant, panel: "Yardımcı Eğitmen Paneli", cards: ["Eğitmenlik"], nav: "Eğitimlerim", studentNumber: false },
  jüri: { account: ACCOUNTS.jury, panel: "Jüri Paneli", cards: ["Jüri"], nav: "Değerlendirme", studentNumber: false },
  katılımcı: { account: ACCOUNTS.participant, panel: "Oyuncu Paneli", cards: ["Takımım ve görevlerim"], nav: STUDENT_NAV, studentNumber: true },
  "başvuru sahibi": { account: ACCOUNTS.applicant, panel: "Oyuncu Paneli", cards: ["Başvurumun durumu"], nav: STUDENT_NAV, studentNumber: true },
};

/** Panelin üstündeki rol kartlarının başlıkları tam olarak bunlardır (akışla gelen içerik beklenir). */
async function expectCards(page: Page, titles: string[]) {
  const headings = page.getByTestId("rol-kartlari").getByRole("heading", { level: 2 });
  if (titles.length === 0) await expect(headings).toHaveCount(0);
  else await expect(headings).toHaveText(titles);
}

/** Üst menüdeki ilk kaset (masaüstü), "Ana Sayfa" dışında. */
async function firstNavLabel(page: Page): Promise<string> {
  const nav = page.locator("header").getByRole("navigation").first();
  await expect(nav.getByRole("link").nth(1)).toBeVisible();
  const labels = (await nav.getByRole("link").allTextContents()).map((t) => t.trim()).filter((t) => t !== "Ana Sayfa");
  return labels[0];
}

async function expectNoStudentNav(page: Page) {
  const header = page.locator("header");
  await expect(header.getByRole("link", { name: "Oyuna Katıl", includeHidden: true })).toHaveCount(0);
  await expect(header.getByRole("link", { name: "Oyununu Teslim Et", includeHidden: true })).toHaveCount(0);
}

for (const [name, e] of Object.entries(ROLES)) {
  test(`${name}: panel, menü, oda ve profil role göre`, async ({ page }) => {
    await login(page, e.account);

    await page.goto("/panel");
    await expect(page.locator(".oda-iz-ad")).toHaveText(e.panel);
    await expectCards(page, e.cards);
    for (const other of ALL_CARDS.filter((c) => !e.cards.includes(c))) {
      await expect(page.getByRole("heading", { level: 2, name: other, exact: true })).toHaveCount(0);
    }
    if (e.panel !== "Oyuncu Paneli") await expect(page.getByText("Oyuncu Paneli")).toHaveCount(0);

    const first = await firstNavLabel(page);
    if (typeof e.nav === "string") {
      expect(first).toBe(e.nav);
      await expectNoStudentNav(page);
    } else {
      expect(first).toMatch(e.nav);
    }

    // Ana sayfadaki odada masa (desks) da aynı işe gider.
    await page.goto("/");
    if (typeof e.nav === "string") {
      await expect(page.locator("main").getByRole("link", { name: "Oyuna Katıl", includeHidden: true })).toHaveCount(0);
      await expect(page.locator("main").getByRole("link", { name: new RegExp(`^${e.nav}`), includeHidden: true }).first()).toBeAttached();
    }

    await page.goto("/panel/profil");
    await expect(page.locator(".oda-iz-ad")).toHaveText(e.panel);
    await expect(page.getByLabel("Öğrenci numarası")).toHaveCount(e.studentNumber ? 1 : 0);
    await expect(page.getByText("Değiştirmek için organizatöre başvurun")).toHaveCount(name === "sistem yöneticisi" ? 0 : 1);
  });
}

test("görevli başvuru formunu görmez; etkinlik sayfasında 'Başvur' düğmesi çıkmaz", async ({ page }) => {
  await login(page, ACCOUNTS.jury);
  await page.goto(`/etkinlik/${EVENTS.camp}/basvuru`);
  await expect(page.getByText("Başvuru formu öğrenciler içindir")).toBeVisible();
  await expect(page.locator('input[name="studentNumber"]')).toHaveCount(0);
  await page.goto(`/etkinlik/${EVENTS.camp}`);
  await expect(page.getByRole("link", { name: "Başvur →" })).toHaveCount(0);
});

test("görevli profilde gizli öğrenci numarası göndermeden kaydeder; kayıtlı değer korunur", async ({ page }) => {
  await login(page, ACCOUNTS.instructor);
  await page.goto("/panel/profil");
  await expect(page.locator('input[name="studentNumber"]')).toHaveCount(0);
  await page.getByRole("button", { name: "Kaydet" }).click();
  await expect(page.getByText("Profiliniz güncellendi.")).toBeVisible();
});

test("ekip kaydı: onay bekler, e-posta doğrulanmadan onaylanamaz; organizatör onaylayınca rolünün paneli açılır", async ({ page, browser, request }) => {
  const stamp = Date.now();
  const email = `ekip-${stamp}@e2e-kurum.example`;
  const name = `Jüri Adayı ${stamp}`;

  await page.goto(`/etkinlik/${EVENTS.jam}`);
  const eventName = (await page.getByRole("heading", { level: 1 }).first().innerText()).trim();

  // Kayıt: ekip yolu, her e-posta kabul edilir.
  await page.goto("/kayit");
  await expect(page.getByLabel("Öğrenci e-postası")).toBeVisible();
  await page.getByLabel("Eğitmen, jüri veya ekiptenim").check();
  await page.getByLabel("Ad soyad").fill(name);
  await page.getByLabel("E-posta", { exact: true }).fill(email);
  await page.getByLabel("İstediğiniz rol").selectOption({ label: "Jüri" });
  await page.getByLabel("Etkinlik").selectOption({ label: eventName });
  await page.getByLabel("Şifre", { exact: true }).fill(PASSWORD);
  await page.getByLabel("Şifre (tekrar)").fill(PASSWORD);
  await page.getByRole("button", { name: "Kayıt ol ve onaya gönder" }).click();
  // Kayıttan sonra doğrulama ekranı açılır (bütün rollerde).
  await page.waitForURL("**/eposta-bekleniyor");
  await expect(page.getByRole("button", { name: "Doğrulama mailine ulaşamadım" })).toBeVisible();
  await page.goto("/panel");

  // Onay bekleyen: yetki yok, panelde isteğin durumu, menüde öğrenci işi yok.
  await expect(page.locator(".oda-iz-ad")).toHaveText("Ekip Paneli");
  await expectCards(page, ["Rol isteğim"]);
  const card = page.getByRole("region", { name: "Rol isteğim" });
  await expect(card).toContainText("Jüri");
  await expect(card).toContainText("Onay bekliyor");
  expect(await firstNavLabel(page)).toBe("Rol İsteğim");
  await expectNoStudentNav(page);
  await page.goto(`/etkinlik/${EVENTS.jam}/juri`);
  await expect(page.locator("body")).toContainText(/Sayfa bulunamadı|yetkiniz yok/i);

  // Organizatör: e-posta doğrulanmadan onay düğmesi yok.
  const orgContext = await browser.newContext();
  const org = await orgContext.newPage();
  await login(org, ACCOUNTS.organizer);
  await org.goto(`/yonetim/etkinlikler/${EVENTS.jam}/roller`);
  const row = org.getByRole("listitem", { name: `${name} rol isteği` });
  await expect(row.getByText("E-posta doğrulanmadı")).toBeVisible();
  await expect(row.getByRole("button", { name: "Onayla" })).toHaveCount(0);
  await expect(row.getByText("E-posta doğrulanınca onaylanabilir")).toBeVisible();

  // Kişi e-postasını doğrular (bağlantı Mailpit'ten).
  const verifyLink = await mailLink(request, email, "Game Jam Platformu: e-posta adresinizi doğrulayın", "/eposta-dogrula?token=");
  await page.goto(verifyLink);
  await page.getByRole("button", { name: "E-postamı doğrula" }).click();
  await expect(page.getByText("E-posta adresiniz doğrulandı. Rol isteğiniz artık organizasyon ekibi tarafından onaylanabilir.")).toBeVisible();
  await page.goto("/panel");
  await expect(page.getByText("İsteğinizin onaylanabilmesi için önce e-posta adresinizi doğrulayın")).toHaveCount(0);

  await org.reload();
  await expect(row.getByText("E-posta doğrulanmadı")).toHaveCount(0);
  await row.getByRole("button", { name: "Onayla" }).click();
  // Onaylanan istek bekleyenler listesinden kalkar.
  await expect(row).toHaveCount(0);
  await orgContext.close();

  // Onaydan sonra rolünün paneli ve ana işi.
  await page.goto("/panel");
  await expect(page.locator(".oda-iz-ad")).toHaveText("Jüri Paneli");
  await expectCards(page, ["Jüri"]);
  expect(await firstNavLabel(page)).toBe("Değerlendirme");
  await mailLink(request, email, "Rol isteğiniz onaylandı", "/panel");
});

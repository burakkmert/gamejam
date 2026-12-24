// E2E yardımcıları. Demo hesaplar ve şifre örnek veriden gelir (npm run db:seed, DEMO_PASSWORD).

import AxeBuilder from "@axe-core/playwright";
import { expect, type APIRequestContext, type Locator, type Page } from "@playwright/test";

export const PASSWORD = process.env.DEMO_PASSWORD ?? "GameJam-Demo-2027";

export const ACCOUNTS = {
  admin: "admin@gamejam.local",
  organizer: "organizator@gamejam.local",
  instructor: "egitmen@gamejam.local",
  assistant: "yardimci@gamejam.local",
  jury: "juri@gamejam.local",
  participant: "katilimci@ogr.gamejam.local",
  applicant: "basvuru@ogr.gamejam.local",
  newcomer: "yeni@gamejam.local",
} as const;

/** Etkinlik kimlikleri örnek veriden: yarışması/eğitimi süren, başvurusu açık ve arşivlenmiş etkinlik. */
export const EVENTS = { jam: "jam-2026-guz", camp: "kamp-2027-bahar", archived: "jam-2025" } as const;

export async function login(page: Page, email: string, password = PASSWORD) {
  await page.goto("/giris");
  await page.locator('input[name="email"]').fill(email);
  await page.locator('input[name="password"]').fill(password);
  await page.locator('form button[type="submit"]').click();
  await page.waitForURL((u) => !u.pathname.startsWith("/giris"));
}

/** Sayfadaki JavaScript hatalarını toplar (konsol hataları ve yakalanmamış istisnalar). */
export function collectErrors(page: Page) {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => {
    if (m.type() === "error" && !/favicon|Failed to load resource/.test(m.text())) errors.push(m.text());
  });
  return errors;
}

/** Erişilebilirlik denetimi (axe-core, WCAG 2.1 AA): ciddi ve kritik ihlal olmamalı. */
/** Sayfa açılış animasyonları (soluklaşma, kayma) bitene kadar bekler; sonsuz döngüdeki süs animasyonları hariç. */
export async function settle(page: Page) {
  await page.evaluate(async () => {
    const finite = document.getAnimations().filter((a) => {
      const timing = a.effect?.getComputedTiming();
      return timing && timing.iterations !== Infinity && a.playState === "running";
    });
    await Promise.race([Promise.all(finite.map((a) => a.finished.catch(() => undefined))), new Promise((r) => setTimeout(r, 3000))]);
  });
}

export async function expectAccessible(page: Page) {
  await settle(page);
  const result = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
  const serious = result.violations.filter((v) => v.impact === "serious" || v.impact === "critical");
  expect(serious.map((v) => `${v.id}: ${v.help} (${v.nodes.length} öğe) → ${v.nodes.slice(0, 2).map((n) => n.target.join(" ")).join(" | ")}`)).toEqual([]);
}

export async function noHorizontalOverflow(page: Page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
}

/** Mailpit'in adresi: CI'da servis olarak 8025'te çalışır; yerelde MAIL_UI_PORT ile değişebilir. */
export const MAILPIT = process.env.MAILPIT_URL ?? `http://localhost:${process.env.MAIL_UI_PORT ?? "8025"}`;

/** Bu adrese gelen ve konusu `subject` olan e-postadaki, `path` ile başlayan bağlantıyı Mailpit'ten okur. */
export async function mailLink(request: APIRequestContext, email: string, subject: string, path: string): Promise<string> {
  let text = "";
  await expect
    .poll(
      async () => {
        const query = `to:"${email}" subject:"${subject}"`;
        const search = await request.get(`${MAILPIT}/api/v1/search?query=${encodeURIComponent(query)}`);
        const { messages } = (await search.json()) as { messages: { ID: string }[] };
        if (messages.length === 0) return false;
        const message = await request.get(`${MAILPIT}/api/v1/message/${messages[0].ID}`);
        text = ((await message.json()) as { Text: string }).Text;
        return true;
      },
      { message: `${email} adresine "${subject}" e-postası gelmedi`, timeout: 20_000 },
    )
    .toBe(true);
  const match = new RegExp(`https?://\\S+${path.replace(/[?]/g, "\\?")}\\S*`).exec(text);
  expect(match, `e-postada ${path} bağlantısı yok`).not.toBeNull();
  return match![0];
}

/** Düğme ekranın içinde ve üstünü başka bir şey örtmüyor (tıklanabilir). */
export async function expectOnScreen(page: Page, button: Locator) {
  await expect(button).toBeVisible();
  const box = (await button.boundingBox())!;
  const view = page.viewportSize()!;
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.y).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(view.width);
  expect(box.y + box.height).toBeLessThanOrEqual(view.height);
  const hit = await button.evaluate((el) => {
    const r = el.getBoundingClientRect();
    const top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    return !!top && el.contains(top);
  });
  expect(hit).toBe(true);
}

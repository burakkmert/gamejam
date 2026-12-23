// E2E yardımcıları. Demo hesaplar ve şifre örnek veriden gelir (npm run db:seed, DEMO_PASSWORD).

import AxeBuilder from "@axe-core/playwright";
import { expect, type Page } from "@playwright/test";

export const PASSWORD = process.env.DEMO_PASSWORD ?? "GameJam-Demo-2027";

export const ACCOUNTS = {
  admin: "admin@gamejam.local",
  organizer: "organizator@gamejam.local",
  instructor: "egitmen@gamejam.local",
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

// 10 MB'tan büyük yükleme. proxy.ts olduğu için Next.js istek gövdesini proxy için tamponlar ve varsayılan
// olarak 10 MB'ta keser (experimental.proxyClientMaxBodySize). Sınır 30 MB'a çıkarıldı; bu test 12 MB'lık
// bir eğitim materyalinin bozulmadan saklandığını, indirilen dosyanın boyutuyla gösterir.

import { randomBytes } from "node:crypto";
import { expect, test } from "@playwright/test";
import { ACCOUNTS, EVENTS, login } from "./helpers";

const SIZE = 12 * 1024 * 1024;

/** İmzası geçerli, 12 MB'lık PDF (içerik rastgele; yalnızca başı ve sonu PDF). */
function bigPdf(): Buffer {
  const head = Buffer.from("%PDF-1.4\n%büyük dosya denemesi\n", "utf8");
  const tail = Buffer.from("\n%%EOF\n", "ascii");
  return Buffer.concat([head, randomBytes(SIZE - head.length - tail.length), tail]);
}

test("12 MB'lık materyal yüklenir ve aynı boyutta indirilir", async ({ page, isMobile }) => {
  test.skip(isMobile, "aynı yükleme masaüstünde denenir");
  test.setTimeout(120_000);
  await login(page, ACCOUNTS.instructor);
  await page.goto(`/etkinlik/${EVENTS.jam}/program`);
  // Oturum sayfası bağlantısı (takvim dosyası bağlantıları değil).
  const hrefs = await page.locator(`a[href^="/etkinlik/${EVENTS.jam}/program/"]`).evaluateAll((as) => as.map((a) => a.getAttribute("href") ?? ""));
  const sessionHref = hrefs.find((h) => /\/program\/[a-z0-9]+$/i.test(h));
  expect(sessionHref, hrefs.join(", ")).toBeTruthy();
  await page.goto(sessionHref!);

  const title = `Büyük materyal ${Date.now()}`;
  const pdf = bigPdf();
  expect(pdf.length).toBe(SIZE);
  await page.getByLabel("Başlık").fill(title);
  await page.getByLabel("ya da dosya").setInputFiles({ name: "buyuk.pdf", mimeType: "application/pdf", buffer: pdf });
  await page.getByRole("button", { name: "Materyal ekle" }).click();

  const link = page.getByRole("link", { name: new RegExp(title) });
  await expect(link).toBeVisible({ timeout: 90_000 });
  await expect(link).toContainText("buyuk.pdf");

  const href = await link.getAttribute("href");
  expect(href).toBeTruthy();
  const download = await page.request.get(href!);
  expect(download.ok()).toBe(true);
  const body = await download.body();
  expect(body.length).toBe(SIZE);
  expect(body.subarray(0, 5).toString("ascii")).toBe("%PDF-");
});

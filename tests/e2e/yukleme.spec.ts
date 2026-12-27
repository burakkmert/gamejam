// Yükleme ilerlemesi: dosya yüklenen formda yüzde, tarayıcının gerçek yükleme olayından gelir.
// Ağ yavaşlatılır (Chrome DevTools protokolü) ki ara yüzdeler görülebilsin. Başka kökenden gelen
// yükleme isteği reddedilir.

import { deflateSync, crc32 } from "node:zlib";
import { randomBytes } from "node:crypto";
import { expect, test } from "@playwright/test";
import { ACCOUNTS, EVENTS, login } from "./helpers";

/** Rastgele pikselli, sıkıştırılmamış geçerli bir PNG (yaklaşık width*height*3 bayt). */
function noisePng(width: number, height: number): Buffer {
  const chunk = (type: string, data: Buffer) => {
    const body = Buffer.concat([Buffer.from(type, "ascii"), data]);
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length);
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(crc32(body));
    return Buffer.concat([len, body, crc]);
  };
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header[8] = 8; // bit derinliği
  header[9] = 2; // RGB
  const rows = Buffer.concat(Array.from({ length: height }, () => Buffer.concat([Buffer.from([0]), randomBytes(width * 3)])));
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", header),
    chunk("IDAT", deflateSync(rows, { level: 0 })),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

test("galeri yüklemesinde gerçek yükleme yüzdesi", async ({ page, context, browserName }) => {
  test.skip(browserName !== "chromium", "ağ yavaşlatma Chrome DevTools protokolüyle yapılır");
  await login(page, ACCOUNTS.participant);
  await page.goto(`/etkinlik/${EVENTS.jam}/galeri`);
  await page.getByText("Fotoğraf ya da video paylaş").click();

  const caption = `İlerleme denemesi ${Date.now()}`;
  const png = noisePng(1000, 800); // ~2,4 MB, görsel sınırı 5 MB
  await page.getByLabel("Dosya").setInputFiles({ name: "ilerleme.png", mimeType: "image/png", buffer: png });
  await page.getByLabel("Açıklama").fill(caption);

  // Yükleme ~1 MB/sn: yüzde birkaç saniye boyunca artarak görünür.
  const cdp = await context.newCDPSession(page);
  await cdp.send("Network.enable");
  await cdp.send("Network.emulateNetworkConditions", { offline: false, latency: 20, downloadThroughput: -1, uploadThroughput: 1024 * 1024 });

  const seen = new Set<number>();
  await page.exposeFunction("yuzdeKaydet", (v: number) => seen.add(v));
  await page.evaluate(() => {
    new MutationObserver(() => {
      const bar = document.querySelector<HTMLProgressElement>("[data-yukleme-ilerlemesi] progress");
      if (bar) (window as unknown as { yuzdeKaydet: (v: number) => void }).yuzdeKaydet(bar.value);
    }).observe(document.body, { subtree: true, childList: true, attributes: true });
  });

  await page.getByRole("button", { name: "Paylaş" }).click();
  const bar = page.locator("[data-yukleme-ilerlemesi] progress");
  await expect(bar).toBeVisible();
  await expect(page.getByRole("button", { name: "Yükleniyor…" })).toBeDisabled();
  await expect(page.locator("[data-yukleme-ilerlemesi]")).toContainText(/Yükleniyor: %\d+|işleniyor/);

  await expect(page.getByText("Paylaşıldı.")).toBeVisible({ timeout: 30_000 });
  await expect(bar).toHaveCount(0);
  await cdp.send("Network.emulateNetworkConditions", { offline: false, latency: 0, downloadThroughput: -1, uploadThroughput: -1 });

  // Ara değerler görüldü: yüzde tek seferde 0'dan 100'e atlamadı, sondan önce artarak ilerledi.
  const middle = [...seen].filter((v) => v > 0 && v < 100);
  expect(middle.length, `görülen yüzdeler: ${[...seen].sort((a, b) => a - b).join(", ")}`).toBeGreaterThanOrEqual(3);

  // Gönderi listeye geldi (sayfa yenilendi).
  await expect(page.getByText(caption)).toBeVisible();
});

test("başka kökenden yükleme isteği reddedilir", async ({ page, baseURL }) => {
  await login(page, ACCOUNTS.participant);
  const response = await page.request.post(`${baseURL}/api/yukleme?islem=galeri&a=x`, {
    headers: { origin: "https://evil.example.com" },
    multipart: { caption: "x", visibility: "EVENT" },
  });
  expect(response.status()).toBe(403);
});

test("4,5 MB'tan büyük dosya uygulama sunucusundan geçmez, depoya doğrudan yüklenir", async ({ page }) => {
  await login(page, ACCOUNTS.participant);
  await page.goto(`/etkinlik/${EVENTS.jam}/galeri`);
  await page.getByText("Fotoğraf ya da video paylaş").click();

  // ~6 MB kısa MP4 (içerik imzası: 4. bayttan itibaren "ftyp").
  const mp4 = Buffer.concat([Buffer.from([0, 0, 0, 0x18]), Buffer.from("ftypisom", "ascii"), randomBytes(6 * 1024 * 1024)]);
  const caption = `Büyük dosya ${Date.now()}`;
  await page.getByLabel("Dosya").setInputFiles({ name: "buyuk.mp4", mimeType: "video/mp4", buffer: mp4 });
  await page.getByLabel("Açıklama").fill(caption);

  const appBodies: number[] = [];
  const storagePuts: string[] = [];
  page.on("request", (req) => {
    const url = new URL(req.url());
    if (req.method() === "PUT" && url.origin !== new URL(page.url()).origin) storagePuts.push(url.pathname);
    if (req.method() === "POST" && url.pathname.startsWith("/api/yukleme")) appBodies.push(req.postDataBuffer()?.length ?? 0);
  });

  await page.getByRole("button", { name: "Paylaş" }).click();
  await expect(page.getByText("Paylaşıldı.")).toBeVisible({ timeout: 60_000 });
  await expect(page.getByText(caption)).toBeVisible();

  expect(storagePuts, "dosya depoya PUT ile gitmeli").toHaveLength(1);
  expect(storagePuts[0]).toContain("/tmp/");
  expect(appBodies.length).toBeGreaterThanOrEqual(2); // hazırlık + form
  for (const size of appBodies) expect(size, "uygulamaya giden istek küçük kalmalı").toBeLessThan(64 * 1024);
});

// Uçtan uca (E2E) testler: gerçek tarayıcı, çalışan uygulama ve örnek veriyle (npm run db:seed) yüklenmiş veritabanı.
//
//   npm run build && npm run db:seed
//   npm run test:e2e            # uygulamayı kendisi başlatır (npm run start) ve testleri çalıştırır
//   E2E_BASE_URL=http://localhost:3100 npm run test:e2e   # çalışan yerel bir sunucuya karşı (sunucu başlatılmaz)
//
// Testler yalnızca yerel adreslere bağlanır: test edilen adres ya da `next start`'ın kullanacağı veritabanı,
// depo ve e-posta adresi yerel değilse testler başlamadan durur (tests/guard/local-only.ts).
//
// Tarayıcı: CI'da `npx playwright install chromium`; yerelde PLAYWRIGHT_CHROME_PATH ile kurulu Chrome kullanılabilir.

import { defineConfig, devices } from "@playwright/test";

const baseURL = process.env.E2E_BASE_URL ?? "http://localhost:3000";
const executablePath = process.env.PLAYWRIGHT_CHROME_PATH;

export default defineConfig({
  testDir: "tests/e2e",
  globalSetup: "./tests/guard/playwright-global-setup.ts",
  fullyParallel: false,
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  timeout: 45_000,
  expect: { timeout: 10_000 },
  reporter: [["list"], ["json", { outputFile: "reports/e2e.json" }], ["html", { outputFolder: "reports/e2e-html", open: "never" }]],
  use: {
    baseURL,
    locale: "tr-TR",
    timezoneId: "Europe/Istanbul",
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
    ...(executablePath ? { launchOptions: { executablePath } } : {}),
  },
  projects: [
    { name: "masaustu", use: { ...devices["Desktop Chrome"], viewport: { width: 1366, height: 860 } }, testIgnore: /mobil\.spec\.ts/ },
    { name: "telefon", use: { ...devices["Pixel 7"] }, testMatch: /mobil\.spec\.ts/ },
  ],
  webServer: process.env.E2E_BASE_URL
    ? undefined
    : { command: "npm run start -- -p 3000", url: `${baseURL}/`, reuseExistingServer: !process.env.CI, timeout: 120_000 },
});

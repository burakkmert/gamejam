// Basit yük testi: çalışan bir sunucuya eş zamanlı sanal kullanıcılarla istek atar, sayfa başına gecikme
// yüzdeliklerini (p50/p95/p99), saniyedeki istek sayısını ve hata oranını ölçer.
//
// Kullanım:
//   node tests/perf/load.mjs                      # http://localhost:3000, 10 kullanıcı, 20 sn
//   PERF_BASE_URL=https://ornek.app PERF_USERS=50 PERF_SECONDS=30 node tests/perf/load.mjs
//
// Her sanal kullanıcı ayrı bir X-Forwarded-For adresiyle gelir; böylece IP başına hız sınırı tek bir
// test makinesini engellemez (canlı ortamda bu başlık güvenilir vekil sunucu tarafından yazılır).
// Sonuç reports/perf.json dosyasına yazılır; eşik aşılırsa çıkış kodu 1 olur.

import { mkdirSync, writeFileSync } from "node:fs";

const BASE = (process.env.PERF_BASE_URL ?? "http://localhost:3000").replace(/\/$/, "");
const USERS = Number(process.env.PERF_USERS ?? 10);
const SECONDS = Number(process.env.PERF_SECONDS ?? 20);
// Kabul eşikleri: herkese açık sayfalarda p95 en fazla bu kadar ms, hata oranı en fazla bu kadar.
const P95_LIMIT_MS = Number(process.env.PERF_P95_MS ?? 1500);
const ERROR_LIMIT = Number(process.env.PERF_ERROR_RATE ?? 0.01);

const PAGES = [
  { name: "Oyun odası (ana sayfa)", path: "/" },
  { name: "Etkinlik sayfası", path: "/etkinlik/jam-2026-guz" },
  // Eğitim programı oturum ister; oturumsuz yük testinde giriş sayfasına yönlendiği için ölçülmez.
  { name: "Oyun salonu", path: "/oyunlar" },
  { name: "Galeri", path: "/etkinlik/jam-2026-guz/galeri" },
  { name: "Arşiv", path: "/arsiv" },
  { name: "Arşiv detayı", path: "/arsiv/jam-2025" },
  { name: "Giriş", path: "/giris" },
  { name: "Sağlık kontrolü", path: "/api/health" },
];

function percentile(sorted, p) {
  if (sorted.length === 0) return 0;
  const i = Math.min(sorted.length - 1, Math.ceil((p / 100) * sorted.length) - 1);
  return sorted[Math.max(0, i)];
}

const stats = new Map(PAGES.map((p) => [p.path, { ...p, times: [], errors: 0, statuses: {} }]));

async function hit(page, ip) {
  const started = performance.now();
  try {
    const res = await fetch(BASE + page.path, {
      headers: { "x-forwarded-for": ip, "sec-fetch-mode": "navigate", "user-agent": "gamejam-perf/1.0" },
      redirect: "manual",
    });
    await res.arrayBuffer();
    const ms = performance.now() - started;
    const s = stats.get(page.path);
    s.times.push(ms);
    s.statuses[res.status] = (s.statuses[res.status] ?? 0) + 1;
    if (res.status >= 400) s.errors += 1;
  } catch {
    const s = stats.get(page.path);
    s.times.push(performance.now() - started);
    s.errors += 1;
    s.statuses.network = (s.statuses.network ?? 0) + 1;
  }
}

async function virtualUser(index, deadline) {
  const ip = `10.77.${Math.floor(index / 250)}.${(index % 250) + 1}`;
  let n = index;
  while (performance.now() < deadline) {
    await hit(PAGES[n % PAGES.length], ip);
    n += 1;
  }
}

async function main() {
  // Isınma: her sayfa bir kez (önbellek ve derleme etkisini ölçümden ayırır).
  for (const p of PAGES) await fetch(BASE + p.path, { headers: { "x-forwarded-for": "10.77.255.1" } }).catch(() => {});

  const start = performance.now();
  const deadline = start + SECONDS * 1000;
  await Promise.all(Array.from({ length: USERS }, (_, i) => virtualUser(i, deadline)));
  const elapsed = (performance.now() - start) / 1000;

  const rows = [...stats.values()].map((s) => {
    const sorted = [...s.times].sort((a, b) => a - b);
    return {
      name: s.name,
      path: s.path,
      requests: sorted.length,
      errors: s.errors,
      statuses: s.statuses,
      p50: Math.round(percentile(sorted, 50)),
      p95: Math.round(percentile(sorted, 95)),
      p99: Math.round(percentile(sorted, 99)),
      max: Math.round(sorted.at(-1) ?? 0),
    };
  });
  const total = rows.reduce((a, r) => a + r.requests, 0);
  const errors = rows.reduce((a, r) => a + r.errors, 0);
  const all = [...stats.values()].flatMap((s) => s.times).sort((a, b) => a - b);
  const summary = {
    baseUrl: BASE,
    users: USERS,
    seconds: Math.round(elapsed * 10) / 10,
    requests: total,
    rps: Math.round((total / elapsed) * 10) / 10,
    errorRate: total ? errors / total : 0,
    p50: Math.round(percentile(all, 50)),
    p95: Math.round(percentile(all, 95)),
    p99: Math.round(percentile(all, 99)),
    limits: { p95Ms: P95_LIMIT_MS, errorRate: ERROR_LIMIT },
  };
  const failures = rows.filter((r) => r.p95 > P95_LIMIT_MS).map((r) => `${r.path} p95 ${r.p95} ms > ${P95_LIMIT_MS} ms`);
  if (summary.errorRate > ERROR_LIMIT) failures.push(`hata oranı %${(summary.errorRate * 100).toFixed(2)} > %${ERROR_LIMIT * 100}`);
  const result = { date: new Date().toISOString(), summary, pages: rows, passed: failures.length === 0, failures };

  mkdirSync("reports", { recursive: true });
  writeFileSync("reports/perf.json", JSON.stringify(result, null, 2));

  console.log(`\n${USERS} kullanıcı, ${summary.seconds} sn, ${total} istek, ${summary.rps} istek/sn, hata %${(summary.errorRate * 100).toFixed(2)}`);
  console.table(rows.map((r) => ({ sayfa: r.name, istek: r.requests, hata: r.errors, p50: r.p50, p95: r.p95, p99: r.p99 })));
  if (failures.length) {
    console.error("Eşik aşıldı:\n  " + failures.join("\n  "));
    process.exitCode = 1;
  } else {
    console.log("Tüm eşikler sağlandı.");
  }
}

main();

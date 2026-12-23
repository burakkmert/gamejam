// Test raporu üretir: birim/entegrasyon (Vitest), uçtan uca (Playwright) ve performans ölçümlerini
// tek bir Markdown dosyasında toplar (docs/test-report.md). Kritik kabul testleri KT-01…KT-24 tek tek listelenir.
//
// Girdi dosyaları (npm run test:report öncesinde üretilir):
//   reports/vitest.json        npx vitest run --reporter=json --outputFile=reports/vitest.json
//   reports/e2e.json           npm run test:e2e
//   reports/perf.json          npm run test:perf            (isteğe bağlı)
//   reports/perf-service.json  entegrasyon testleri yazar   (isteğe bağlı)
// Eksik dosya raporda "çalıştırılmadı" olarak görünür. Bir test başarısızsa çıkış kodu 1 olur.

import { execSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";

const ROOT = process.cwd();
const OUT = process.env.TEST_REPORT_OUT ?? "docs/test-report.md";

const KT = {
  "01": "Mükerrer başvuru engellenir",
  "02": "Son kontenjan için iki eş zamanlı kabul kotayı aşmaz",
  "03": "Önceki ret tanınır",
  "04": "E-posta hatasında kabul kaydı korunur ve tekrar gönderilir",
  "05": "Geçici kimlik bilgisi yeniden kullanılamaz",
  "06": "Başkasının transkriptine erişim engellenir",
  "07": "Yetkisiz etkinliğe erişim engellenir",
  "08": "Süresi dolmuş QR reddedilir",
  "09": "Mükerrer yoklama reddedilir",
  "10": "Yetersiz tasarımcıda tutarsız takım üretilmez",
  "11": "Yarışma teması erken okunamaz",
  "12": "Ayrılan üyenin yetkileri güncellenir",
  "13": "Süre sonrası teslim engellenir",
  "14": "Başka jürinin puanı değiştirilemez",
  "15": "Hatalı ağırlıklar reddedilir",
  "16": "Onaylı hakediş korunur",
  "17": "Süre düzeltmesi denetlenir",
  "18": "Başka kişinin ücreti okunamaz",
  "19": "Zararlı/izinsiz dosya reddedilir",
  "20": "Yeni görsel tema eskiyi etkilemez",
  "21": "GitHub kesintisinde sistem çalışır",
  "22": "İptal edilen belge geçersizdir",
  "23": "HTML5 oyun izoledir",
  "24": "Eş zamanlı oylar tutarlı kalır",
};

const readJson = (file) => {
  const p = path.join(ROOT, file);
  if (!existsSync(p)) return null;
  try {
    return JSON.parse(readFileSync(p, "utf8"));
  } catch {
    return null;
  }
};
const rel = (file) => path.relative(ROOT, file).split(path.sep).join("/");
const sec = (ms) => `${(ms / 1000).toFixed(1)} sn`;
const git = (cmd) => {
  try {
    return execSync(`git ${cmd}`, { stdio: ["ignore", "pipe", "ignore"] }).toString().trim();
  } catch {
    return "?";
  }
};

/** Tüm testleri tek biçime getirir: { layer, file, title, status, duration, project? } */
function collect() {
  const tests = [];
  const vitest = readJson("reports/vitest.json");
  if (vitest) {
    for (const file of vitest.testResults ?? []) {
      const f = rel(file.name);
      const layer = f.includes("tests/integration/perf/") ? "Performans (servis)" : f.includes("tests/integration/") ? "Entegrasyon" : "Birim";
      for (const a of file.assertionResults ?? []) {
        tests.push({ layer, file: f, title: [...(a.ancestorTitles ?? []), a.title].join(" › "), status: a.status, duration: a.duration ?? 0 });
      }
    }
  }
  const e2e = readJson("reports/e2e.json");
  if (e2e) {
    const walk = (suite, file) => {
      for (const s of suite.suites ?? []) walk(s, s.file ?? file);
      for (const spec of suite.specs ?? []) {
        for (const t of spec.tests ?? []) {
          const last = t.results?.at(-1);
          const status = !last ? "skipped" : last.status === "passed" ? "passed" : last.status === "skipped" ? "skipped" : "failed";
          // İlk denemede düşüp yeniden denemede geçen test "kararsız" sayılır ve raporda ayrıca listelenir.
          const flaky = status === "passed" && (t.results?.length ?? 0) > 1;
          tests.push({ layer: "Uçtan uca", file: `tests/e2e/${spec.file ?? file}`, title: spec.title, project: t.projectName, status, flaky, duration: last?.duration ?? 0 });
        }
      }
    };
    for (const s of e2e.suites ?? []) walk(s, s.file);
  }
  return { tests, vitest, e2e };
}

function main() {
  const { tests, vitest, e2e } = collect();
  const perf = readJson("reports/perf.json");
  const perfService = readJson("reports/perf-service.json");
  const lines = [];
  const push = (...l) => lines.push(...l);

  const failed = tests.filter((t) => t.status === "failed");
  const commit = git("rev-parse --short HEAD");
  const branch = git("rev-parse --abbrev-ref HEAD");

  push(
    "# Test raporu",
    "",
    "Bu dosya `npm run test:report` ile otomatik üretilir; elle düzenlenmez. Testler her çalıştırmada temiz bir test",
    "veritabanı üzerinde aynı sonucu verecek şekilde yazılmıştır (tekrarlanabilir rapor).",
    "",
    `- Tarih: ${new Date().toLocaleString("tr-TR", { timeZone: "Europe/Istanbul" })}`,
    `- Commit: \`${commit}\` (${branch})`,
    `- Ortam: Node ${process.version}, ${os.cpus().length} çekirdek, ${Math.round(os.totalmem() / 1024 ** 3)} GB bellek (${os.platform()}); uygulama ve veritabanı aynı makinede`,
    `- Sonuç: ${failed.length === 0 && tests.length ? "**tüm testler geçti**" : `**${failed.length} test başarısız**`}`,
    "",
    "## Katmanlara göre özet",
    "",
    "| Katman | Test | Geçti | Başarısız | Atlandı | Süre |",
    "|---|---:|---:|---:|---:|---:|",
  );
  for (const layer of ["Birim", "Entegrasyon", "Performans (servis)", "Uçtan uca"]) {
    const ts = tests.filter((t) => t.layer === layer);
    if (!ts.length) {
      push(`| ${layer} | – | – | – | – | çalıştırılmadı |`);
      continue;
    }
    const n = (s) => ts.filter((t) => t.status === s).length;
    push(`| ${layer} | ${ts.length} | ${n("passed")} | ${n("failed")} | ${ts.length - n("passed") - n("failed")} | ${sec(ts.reduce((a, t) => a + t.duration, 0))} |`);
  }
  if (!vitest) push("", "> Vitest sonucu bulunamadı (reports/vitest.json).");
  if (!e2e) push("", "> Playwright sonucu bulunamadı (reports/e2e.json).");

  // Kritik kabul testleri
  push("", "## Kritik kabul testleri (KT-01 … KT-24)", "", "| No | Beklenen davranış | Durum | Test |", "|---|---|---|---|");
  let ktMissing = 0;
  for (const [no, label] of Object.entries(KT).sort(([a], [b]) => a.localeCompare(b))) {
    const re = new RegExp(`KT-${no}(?!\\d)`);
    const ts = tests.filter((t) => re.test(t.title));
    let status;
    if (!ts.length) {
      status = "⚠️ test yok";
      ktMissing += 1;
    } else if (ts.some((t) => t.status === "failed")) status = "❌ başarısız";
    else if (ts.every((t) => t.status === "passed")) status = "✅ geçti";
    else status = "⏭️ atlandı";
    const where = [...new Set(ts.map((t) => `${t.layer.toLowerCase()}: \`${path.basename(t.file)}\``))].join("<br>");
    push(`| KT-${no} | ${label} | ${status} | ${where || "–"} |`);
  }

  // Performans
  push("", "## Performans", "");
  if (perfService) {
    push("Servis katmanında eş zamanlı işlemler (gerçek PostgreSQL, tek işlem süreleri):", "", "| Senaryo | İşlem | Toplam süre | İşlem/sn | p50 | p95 | En uzun | Eşik (p95) |", "|---|---:|---:|---:|---:|---:|---:|---:|");
    const row = (name, m) => m && push(`| ${name} | ${m.count} | ${m.wallMs} ms | ${m.perSecond} | ${m.p50} ms | ${m.p95} ms | ${m.max} ms | ${m.limitP95Ms} ms |`);
    row("Aynı anda başvuru", perfService.applications);
    row(`Aynı anda sürüm yükleme (${perfService.gameVersions?.teams ?? "?"} takım)`, perfService.gameVersions);
    push("");
  }
  if (perf) {
    const s = perf.summary;
    push(
      `HTTP yük testi: ${s.users} eş zamanlı kullanıcı, ${s.seconds} sn, ${s.requests} istek, ${s.rps} istek/sn, hata oranı %${(s.errorRate * 100).toFixed(2)} (${s.baseUrl}).`,
      "",
      "| Sayfa | İstek | Hata | p50 | p95 | p99 |",
      "|---|---:|---:|---:|---:|---:|",
      ...perf.pages.map((r) => `| ${r.name} (\`${r.path}\`) | ${r.requests} | ${r.errors} | ${r.p50} ms | ${r.p95} ms | ${r.p99} ms |`),
      "",
      perf.passed ? `Eşikler sağlandı (p95 ≤ ${s.limits.p95Ms} ms, hata ≤ %${s.limits.errorRate * 100}).` : `Eşik aşıldı: ${perf.failures.join("; ")}.`,
      "",
    );
  }
  if (!perf && !perfService) push("Performans ölçümü çalıştırılmadı.", "");

  const flaky = tests.filter((t) => t.flaky);
  if (flaky.length) {
    push("## Kararsız testler (yeniden denemede geçti)", "");
    for (const t of flaky) push(`- [${t.project}] \`${t.file}\` — ${t.title}`);
    push("");
  }

  if (failed.length) {
    push("## Başarısız testler", "");
    for (const t of failed) push(`- [${t.layer}${t.project ? `, ${t.project}` : ""}] \`${t.file}\` — ${t.title}`);
    push("");
  }

  push(
    "## Nasıl tekrar üretilir",
    "",
    "```bash",
    "# Test veritabanı (geliştirme verisinden ayrı) ve uygulama verisi",
    "export TEST_DATABASE_URL=postgresql://gamejam:gamejam_dev@localhost:5432/gamejam_test",
    "DATABASE_URL=$TEST_DATABASE_URL npx prisma migrate deploy",
    "npx vitest run --reporter=default --reporter=json --outputFile=reports/vitest.json",
    "npm run build && npm run test:e2e          # örnek veriyle (npm run db:seed) çalışan sunucuya karşı",
    "npm run test:perf                           # sunucu açıkken",
    "npm run test:report",
    "```",
    "",
  );

  mkdirSync(path.dirname(OUT), { recursive: true });
  writeFileSync(OUT, lines.join("\n"));
  console.log(`${OUT} yazıldı: ${tests.length} test, ${failed.length} başarısız, ${24 - ktMissing}/24 kabul testi kapsandı.`);
  if (failed.length) process.exitCode = 1;
}

main();

// Yedekten geri yükler ve doğrular.
//   npm run restore -- backups/2026-12-20T18-30-00Z --confirm
//   npm run restore -- <klasör> --verify-only      # yalnızca dosya özetlerini ve dökümü denetler, hiçbir şey yazmaz
//   npm run restore -- <klasör> --confirm --skip-storage
//
// Hedef: DATABASE_URL ve S3_* ortam değişkenleri. Var olan tablolar silinip yedektekiyle değiştirilir
// (pg_restore --clean), bu yüzden --confirm olmadan çalışmaz. Geri yüklemeden sonra tablo satır sayıları
// yedek anındaki sayılarla karşılaştırılır; fark varsa çıkış kodu 1 olur.

import "dotenv/config";
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { PutObjectCommand } from "@aws-sdk/client-s3";
import { pgUrl, s3Client, tableCounts } from "./backup-common";

interface Manifest {
  createdAt: string;
  storage: boolean;
  tables: Record<string, number>;
  files: { path: string; bytes: number; sha256: string }[];
}

async function main() {
  const dir = process.argv[2] && !process.argv[2].startsWith("--") ? path.resolve(process.argv[2]) : null;
  if (!dir || !existsSync(path.join(dir, "manifest.json"))) throw new Error("Yedek klasörü verin (içinde manifest.json olmalı).");
  const verifyOnly = process.argv.includes("--verify-only");
  const skipStorage = process.argv.includes("--skip-storage");
  if (!verifyOnly && !process.argv.includes("--confirm")) {
    throw new Error("Geri yükleme hedef veritabanındaki veriyi siler. Emin iseniz --confirm ekleyin (yalnızca denetim için --verify-only).");
  }
  const manifest: Manifest = JSON.parse(readFileSync(path.join(dir, "manifest.json"), "utf8"));

  // 1) Bütünlük: her dosyanın özeti manifest ile aynı mı, döküm okunabiliyor mu?
  for (const f of manifest.files) {
    const body = readFileSync(path.join(dir, f.path));
    const sha = createHash("sha256").update(body).digest("hex");
    if (sha !== f.sha256 || body.length !== f.bytes) throw new Error(`Bozuk ya da değişmiş dosya: ${f.path}`);
  }
  execFileSync("pg_restore", ["--list", path.join(dir, "database.dump")], { stdio: ["ignore", "ignore", "inherit"] });
  console.log(`Yedek sağlam: ${manifest.files.length} dosya, ${manifest.createdAt}`);
  if (verifyOnly) return;

  // 2) Veritabanı.
  const url = pgUrl(process.env.DATABASE_URL);
  console.log("Veritabanı geri yükleniyor…");
  execFileSync(
    "pg_restore",
    ["--clean", "--if-exists", "--no-owner", "--no-acl", "--single-transaction", "--exit-on-error", "--dbname", url, path.join(dir, "database.dump")],
    { stdio: ["ignore", "inherit", "inherit"] },
  );

  // 3) Dosya deposu (aynı anahtarlarla; var olan dosyanın üzerine yazılır).
  if (manifest.storage && !skipStorage) {
    const s3 = s3Client();
    let n = 0;
    for (const f of manifest.files.filter((x) => x.path.startsWith("storage/"))) {
      const [, bucket, ...rest] = f.path.split("/");
      await s3.send(new PutObjectCommand({ Bucket: bucket, Key: rest.join("/"), Body: readFileSync(path.join(dir, f.path)) }));
      n += 1;
    }
    console.log(`Depoya ${n} dosya yüklendi.`);
  }

  // 4) Doğrulama: satır sayıları.
  const now = await tableCounts(url);
  const diff = Object.entries(manifest.tables).filter(([t, n]) => now[t] !== n);
  if (diff.length) {
    console.error("Satır sayıları tutmuyor:", diff.map(([t, n]) => `${t}: yedek ${n}, şimdi ${now[t] ?? "yok"}`).join("; "));
    process.exitCode = 1;
    return;
  }
  console.log(`Geri yükleme doğrulandı: ${Object.keys(now).length} tablo, satır sayıları yedekle aynı.`);
}

main().catch((err) => {
  console.error("Geri yükleme başarısız:", err instanceof Error ? err.message : err);
  process.exit(1);
});

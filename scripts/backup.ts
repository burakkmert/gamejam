// Yedek alır: veritabanı (pg_dump, sıkıştırılmış özel biçim) ve dosya deposundaki üç kova.
//   npm run backup                      # backups/<zaman>/ klasörüne
//   npm run backup -- --out /yol        # başka klasöre
//   npm run backup -- --skip-storage    # yalnızca veritabanı
//
// Çıktı:
//   backups/2026-12-20T18-30-00Z/
//     database.dump        pg_restore ile geri yüklenir
//     storage/<kova>/<anahtar>
//     manifest.json        her dosyanın boyutu ve SHA-256 özeti, tablo satır sayıları (doğrulama için)
//
// Yedek kişisel veri içerir (transkript, öğrenci numarası): şifreli bir diske ya da erişimi kısıtlı bir
// kovaya konmalıdır; depoya (git) asla eklenmez (.gitignore: /backups/). Ayrıntı: docs/backup.md.

import "dotenv/config";
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { GetObjectCommand, ListObjectsV2Command } from "@aws-sdk/client-s3";
import { backupBuckets, pgUrl, s3Client, tableCounts } from "./backup-common";

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(name);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

async function main() {
  const stamp = new Date().toISOString().replace(/[:.]/g, "-").replace(/-\d{3}Z$/, "Z");
  const out = path.resolve(arg("--out") ?? path.join("backups", stamp));
  const skipStorage = process.argv.includes("--skip-storage");
  mkdirSync(out, { recursive: true });

  const files: { path: string; bytes: number; sha256: string }[] = [];
  const record = (rel: string, body: Uint8Array) => {
    files.push({ path: rel, bytes: body.length, sha256: createHash("sha256").update(body).digest("hex") });
  };

  // 1) Veritabanı. --no-owner/--no-acl: farklı kullanıcı adıyla kurulan sunucuya da geri yüklenebilir.
  const url = pgUrl(process.env.DATABASE_URL);
  console.log("Veritabanı yedekleniyor…");
  execFileSync("pg_dump", ["--format=custom", "--compress=6", "--no-owner", "--no-acl", "--file", path.join(out, "database.dump"), url], {
    stdio: ["ignore", "inherit", "inherit"],
  });
  record("database.dump", readFileSync(path.join(out, "database.dump")));
  const counts = await tableCounts(url);

  // 2) Dosya deposu.
  if (!skipStorage) {
    const s3 = s3Client();
    for (const bucket of backupBuckets()) {
      let token: string | undefined;
      let n = 0;
      do {
        const page = await s3.send(new ListObjectsV2Command({ Bucket: bucket, ContinuationToken: token }));
        for (const obj of page.Contents ?? []) {
          if (!obj.Key) continue;
          const res = await s3.send(new GetObjectCommand({ Bucket: bucket, Key: obj.Key }));
          const body = await res.Body!.transformToByteArray();
          const rel = path.posix.join("storage", bucket, obj.Key);
          const target = path.join(out, rel);
          // Anahtarlar uygulamanın ürettiği rastgele adlardır; yine de klasör dışına yazılmasını engelle.
          if (!target.startsWith(path.join(out, "storage") + path.sep)) throw new Error(`Geçersiz anahtar: ${obj.Key}`);
          mkdirSync(path.dirname(target), { recursive: true });
          writeFileSync(target, body);
          record(rel, body);
          n += 1;
        }
        token = page.IsTruncated ? page.NextContinuationToken : undefined;
      } while (token);
      console.log(`Kova ${bucket}: ${n} dosya`);
    }
  }

  const manifest = { createdAt: new Date().toISOString(), storage: !skipStorage, tables: counts, files };
  writeFileSync(path.join(out, "manifest.json"), JSON.stringify(manifest, null, 2));
  const total = files.reduce((a, f) => a + f.bytes, 0);
  console.log(`Yedek hazır: ${out} (${files.length} dosya, ${(total / 1024 / 1024).toFixed(1)} MB)`);
}

main().catch((err) => {
  console.error("Yedek alınamadı:", err instanceof Error ? err.message : err);
  process.exit(1);
});

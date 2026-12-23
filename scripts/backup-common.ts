// Yedekleme ve geri yükleme betiklerinin ortak parçaları.

import { execFileSync } from "node:child_process";
import { S3Client } from "@aws-sdk/client-s3";

/** Prisma bağlantı adresindeki uygulamaya özel parametreleri atar (pg_dump yalnızca libpq parametrelerini tanır). */
export function pgUrl(raw: string | undefined): string {
  if (!raw) throw new Error("DATABASE_URL tanımlı değil.");
  const url = new URL(raw);
  const keep = new URLSearchParams();
  for (const [k, v] of url.searchParams) if (["sslmode", "sslrootcert", "connect_timeout", "application_name"].includes(k)) keep.set(k, v);
  url.search = keep.toString();
  return url.toString();
}

export function s3Client(): S3Client {
  const need = (n: string) => {
    const v = process.env[n];
    if (!v) throw new Error(`${n} ortam değişkeni tanımlı değil.`);
    return v;
  };
  return new S3Client({
    endpoint: need("S3_ENDPOINT"),
    region: need("S3_REGION"),
    credentials: { accessKeyId: need("S3_ACCESS_KEY"), secretAccessKey: need("S3_SECRET_KEY") },
    forcePathStyle: true,
  });
}

export function backupBuckets(): string[] {
  return [process.env.S3_BUCKET_PUBLIC, process.env.S3_BUCKET_PRIVATE, process.env.S3_BUCKET_GAMES || "gamejam-games"].filter(
    (b): b is string => Boolean(b),
  );
}

/** Tablo başına satır sayısı (yedek ile geri yüklenen veritabanını karşılaştırmak için). */
export async function tableCounts(url: string): Promise<Record<string, number>> {
  const sql = `SELECT json_object_agg(t, n) FROM (
    SELECT c.relname AS t, (xpath('/row/n/text()', query_to_xml(format('SELECT count(*) AS n FROM public.%I', c.relname), false, true, '')))[1]::text::bigint AS n
    FROM pg_class c JOIN pg_namespace s ON s.oid = c.relnamespace
    WHERE s.nspname = 'public' AND c.relkind = 'r' ORDER BY 1) x`;
  const out = execFileSync("psql", ["--no-psqlrc", "--tuples-only", "--no-align", "--command", sql, url], { encoding: "utf8" });
  return JSON.parse(out.trim() || "{}");
}

// S3 istemcisinin ortak ayarları: uygulama (lib/storage/s3.ts) ve yedekleme betikleri (scripts/backup-common.ts)
// aynı ayarı kullanır.
//
// - S3_ENDPOINT yol içerebilir: Supabase Storage'ın S3 adresi https://PROJE.storage.supabase.co/storage/v1/s3
//   biçimindedir. Adres "endpoint/kova/anahtar" biçiminde kurulur (forcePathStyle); yol korunur.
// - AWS SDK yeni sürümlerde her yüklemeye CRC32 sağlama toplamı ekler ve yanıtta doğrular. RustFS, MinIO ve
//   Supabase gibi S3 uyumlu servislerin bir kısmı bunu desteklemez; sağlama toplamı yalnızca işlem
//   gerektirdiğinde hesaplanır ("WHEN_REQUIRED").

import type { S3ClientConfig } from "@aws-sdk/client-s3";

export function s3ClientConfig(env: Record<string, string | undefined> = process.env): S3ClientConfig {
  const need = (name: string) => {
    const value = env[name];
    if (!value) throw new Error(`${name} ortam değişkeni tanımlı değil.`);
    return value;
  };
  return {
    endpoint: need("S3_ENDPOINT").replace(/\/+$/, ""),
    region: need("S3_REGION"),
    credentials: { accessKeyId: need("S3_ACCESS_KEY"), secretAccessKey: need("S3_SECRET_KEY") },
    forcePathStyle: true,
    requestChecksumCalculation: "WHEN_REQUIRED",
    responseChecksumValidation: "WHEN_REQUIRED",
  };
}

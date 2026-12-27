// S3 uyumlu depolama (yerelde RustFS, canlıda herhangi bir S3 servisi).

import {
  CreateBucketCommand,
  DeleteObjectCommand,
  GetObjectCommand,
  HeadBucketCommand,
  HeadObjectCommand,
  ListObjectsV2Command,
  PutBucketCorsCommand,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import type { FileBucket } from "@/generated/prisma/client";
import { s3ClientConfig } from "./s3-config";

/** Özel dosyalar için verilen bağlantının geçerlilik süresi (saniye). */
export const SIGNED_URL_TTL_SECONDS = 5 * 60;

function config() {
  const required = (name: string) => {
    const value = process.env[name];
    if (!value) throw new Error(`${name} ortam değişkeni tanımlı değil.`);
    return value;
  };
  return {
    buckets: { PUBLIC: required("S3_BUCKET_PUBLIC"), PRIVATE: required("S3_BUCKET_PRIVATE") },
    /** HTML5 oyunların açıldığı ayrı kova; uygulamanın dosyalarıyla karışmaz. */
    games: process.env.S3_BUCKET_GAMES || "gamejam-games",
  };
}

let client: S3Client | null = null;

function s3() {
  if (!client) {
    // Uç nokta, kimlik bilgileri, yol biçimi ve sağlama toplamı ayarı: lib/storage/s3-config.ts.
    client = new S3Client(s3ClientConfig());
  }
  return client;
}

export function bucketName(bucket: FileBucket): string {
  return config().buckets[bucket];
}

export async function putObject(bucket: FileBucket, key: string, body: Uint8Array, contentType: string) {
  await s3().send(
    new PutObjectCommand({ Bucket: bucketName(bucket), Key: key, Body: body, ContentType: contentType }),
  );
}

/** Kovadan dosya siler. Dosya zaten yoksa hata vermez (S3 silmesi idempotenttir). */
export async function deleteObject(bucket: FileBucket, key: string): Promise<void> {
  await s3().send(new DeleteObjectCommand({ Bucket: bucketName(bucket), Key: key }));
}

/** Kovadan dosya okur (ör. sertifika arka planı); yoksa null. */
export async function getObject(bucket: FileBucket, key: string): Promise<Uint8Array | null> {
  try {
    const result = await s3().send(new GetObjectCommand({ Bucket: bucketName(bucket), Key: key }));
    return result.Body ? await result.Body.transformToByteArray() : null;
  } catch (err) {
    const name = (err as { name?: string } | null)?.name;
    if (name === "NoSuchKey" || name === "NotFound") return null;
    throw err;
  }
}

/** Oyun kovasına dosya yazar (HTML5 oyunun açılmış dosyaları). */
export async function putGameObject(key: string, body: Uint8Array, contentType: string) {
  await s3().send(new PutObjectCommand({ Bucket: config().games, Key: key, Body: body, ContentType: contentType }));
}

/**
 * Oyun kovasındaki dosyayı akış olarak verir; yoksa null. Yanıt akış olarak döndüğü için Vercel'in 4,5 MB
 * yanıt sınırına takılmaz (büyük .wasm ya da ses dosyaları).
 */
export async function getGameObjectStream(key: string): Promise<{ body: ReadableStream; size: number | null } | null> {
  try {
    const result = await s3().send(new GetObjectCommand({ Bucket: config().games, Key: key }));
    if (!result.Body) return null;
    return { body: result.Body.transformToWebStream(), size: result.ContentLength ?? null };
  } catch (err) {
    const name = (err as { name?: string } | null)?.name;
    if (name === "NoSuchKey" || name === "NotFound") return null;
    throw err;
  }
}

/** Dosyanın boyutu; yoksa null. */
export async function headObjectSize(bucket: FileBucket, key: string): Promise<number | null> {
  try {
    const result = await s3().send(new HeadObjectCommand({ Bucket: bucketName(bucket), Key: key }));
    return result.ContentLength ?? 0;
  } catch (err) {
    const e = err as { name?: string; $metadata?: { httpStatusCode?: number } } | null;
    if (e?.name === "NoSuchKey" || e?.name === "NotFound" || e?.$metadata?.httpStatusCode === 404) return null;
    throw err;
  }
}

/** Önekteki dosyalar (en çok `limit` tane): anahtar ve son değişiklik zamanı. */
export async function listObjects(bucket: FileBucket, prefix: string, limit = 1000): Promise<{ key: string; lastModified: Date | null }[]> {
  const out: { key: string; lastModified: Date | null }[] = [];
  let token: string | undefined;
  do {
    const page = await s3().send(
      new ListObjectsV2Command({ Bucket: bucketName(bucket), Prefix: prefix, ContinuationToken: token, MaxKeys: Math.min(1000, limit - out.length) }),
    );
    for (const item of page.Contents ?? []) if (item.Key) out.push({ key: item.Key, lastModified: item.LastModified ?? null });
    token = page.IsTruncated ? page.NextContinuationToken : undefined;
  } while (token && out.length < limit);
  return out;
}

/** Tarayıcının dosyayı doğrudan yükleyeceği süreli S3 adresi (PUT). İçerik türü imzaya dahildir. */
export async function presignedPutUrl(bucket: FileBucket, key: string, contentType: string, expiresIn: number): Promise<string> {
  return getSignedUrl(s3(), new PutObjectCommand({ Bucket: bucketName(bucket), Key: key, ContentType: contentType }), { expiresIn });
}

/** Oyun kovasından dosya okur; yoksa null. */
export async function getGameObject(key: string): Promise<Uint8Array | null> {
  try {
    const result = await s3().send(new GetObjectCommand({ Bucket: config().games, Key: key }));
    return result.Body ? await result.Body.transformToByteArray() : null;
  } catch (err) {
    const name = (err as { name?: string } | null)?.name;
    if (name === "NoSuchKey" || name === "NotFound") return null;
    throw err;
  }
}

/** Süreli indirme bağlantısı. Bağlantı süresi dolunca dosya açılmaz. */
export async function signedDownloadUrl(
  bucket: FileBucket,
  key: string,
  options: { fileName: string; inline: boolean },
): Promise<string> {
  const disposition = `${options.inline ? "inline" : "attachment"}; filename*=UTF-8''${encodeURIComponent(options.fileName)}`;
  return getSignedUrl(
    s3(),
    new GetObjectCommand({ Bucket: bucketName(bucket), Key: key, ResponseContentDisposition: disposition }),
    { expiresIn: SIGNED_URL_TTL_SECONDS },
  );
}

/** Kovalar yoksa oluşturur (npm run storage:init). */
export async function ensureBuckets(): Promise<string[]> {
  const created: string[] = [];
  for (const name of [bucketName("PUBLIC"), bucketName("PRIVATE"), config().games]) {
    try {
      await s3().send(new HeadBucketCommand({ Bucket: name }));
    } catch {
      await s3().send(new CreateBucketCommand({ Bucket: name }));
      created.push(name);
    }
  }
  return created;
}

/**
 * Tarayıcıdan doğrudan yükleme için özel kovaya CORS kuralı: yalnızca uygulamanın kökeninden, yalnızca PUT ve
 * Content-Type başlığı (npm run storage:init; yerelde RustFS). Supabase'in S3 arayüzü kova CORS'unu desteklemez;
 * orada Supabase'in imzalı yükleme adresi kullanılır (direct-upload.ts).
 */
export async function ensureUploadCors(appOrigin: string): Promise<void> {
  await s3().send(
    new PutBucketCorsCommand({
      Bucket: bucketName("PRIVATE"),
      CORSConfiguration: {
        CORSRules: [{ AllowedOrigins: [appOrigin], AllowedMethods: ["PUT"], AllowedHeaders: ["content-type"], MaxAgeSeconds: 600 }],
      },
    }),
  );
}

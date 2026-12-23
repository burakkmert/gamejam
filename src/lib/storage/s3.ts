// S3 uyumlu depolama (yerelde RustFS, canlıda herhangi bir S3 servisi).

import {
  CreateBucketCommand,
  DeleteObjectCommand,
  GetObjectCommand,
  HeadBucketCommand,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import type { FileBucket } from "@/generated/prisma/client";

/** Özel dosyalar için verilen bağlantının geçerlilik süresi (saniye). */
export const SIGNED_URL_TTL_SECONDS = 5 * 60;

function config() {
  const required = (name: string) => {
    const value = process.env[name];
    if (!value) throw new Error(`${name} ortam değişkeni tanımlı değil.`);
    return value;
  };
  return {
    endpoint: required("S3_ENDPOINT"),
    region: required("S3_REGION"),
    accessKeyId: required("S3_ACCESS_KEY"),
    secretAccessKey: required("S3_SECRET_KEY"),
    buckets: { PUBLIC: required("S3_BUCKET_PUBLIC"), PRIVATE: required("S3_BUCKET_PRIVATE") },
    /** HTML5 oyunların açıldığı ayrı kova; uygulamanın dosyalarıyla karışmaz. */
    games: process.env.S3_BUCKET_GAMES || "gamejam-games",
  };
}

let client: S3Client | null = null;

function s3() {
  if (!client) {
    const c = config();
    client = new S3Client({
      endpoint: c.endpoint,
      region: c.region,
      credentials: { accessKeyId: c.accessKeyId, secretAccessKey: c.secretAccessKey },
      // RustFS ve MinIO gibi servisler adresi "endpoint/bucket/anahtar" biçiminde ister.
      forcePathStyle: true,
    });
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

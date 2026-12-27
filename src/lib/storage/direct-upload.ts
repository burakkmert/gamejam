// Tarayıcıdan depoya doğrudan yükleme (kurallar ve akış: direct-upload-rules.ts).
//
// İmzalı yükleme adresi iki yoldan üretilir:
// - SUPABASE_URL ve SUPABASE_SECRET_KEY verilmişse Supabase Storage'ın imzalı yükleme adresi
//   (POST /storage/v1/object/upload/sign/...; tarayıcı PUT ile yükler, adres 2 saat geçerlidir ama geçici kayıt
//   DIRECT_UPLOAD_TTL_MS sonra silinir). Supabase'in S3 arayüzü CORS ayarı kabul etmediği için canlıda bu yol.
// - Yoksa S3 imzalı PUT adresi (yerelde RustFS; DIRECT_UPLOAD_URL_TTL_SECONDS geçerli).
// Her iki yolda da dosya özel kovanın "tmp/" önekine gider ve denetimden geçmeden kullanılmaz.

import { randomUUID } from "node:crypto";
import { prisma } from "@/lib/db";
import { ValidationError } from "@/lib/errors";
import { consumeRateLimit } from "@/lib/rate-limit";
import { uploadOriginFrom } from "@/lib/security-headers";
import type { PreparedUpload, UploadTarget } from "@/lib/upload-progress";
import { USER_STORAGE_QUOTA_BYTES, usedStorageBytes } from "./files";
import {
  argsKey,
  checkPrepareRequest,
  DIRECT_UPLOAD_PREFIX,
  DIRECT_UPLOAD_TTL_MS,
  DIRECT_UPLOAD_URL_TTL_SECONDS,
  MAX_PENDING_UPLOADS_PER_USER,
  maxBytesFor,
  PREPARE_RATE_LIMIT,
  safeContentType,
  TEMP_PREFIX,
  type PrepareRequest,
} from "./direct-upload-rules";
import { bucketName, deleteObject, getObject, headObjectSize, listObjects, presignedPutUrl } from "./s3";

interface SupabaseConfig {
  url: string;
  key: string;
}

function supabaseConfig(env: Record<string, string | undefined> = process.env): SupabaseConfig | null {
  const url = env.SUPABASE_URL?.trim().replace(/\/+$/, "");
  const key = env.SUPABASE_SECRET_KEY?.trim();
  return url && key ? { url, key } : null;
}

/** Tarayıcının yükleme için bağlanacağı köken (CSP connect-src); yoksa null. */
export function directUploadOrigin(env: Record<string, string | undefined> = process.env): string | null {
  return uploadOriginFrom(env);
}

async function supabaseSignedUpload(config: SupabaseConfig, bucket: string, key: string): Promise<string> {
  const path = `${encodeURIComponent(bucket)}/${key.split("/").map(encodeURIComponent).join("/")}`;
  const res = await fetch(`${config.url}/storage/v1/object/upload/sign/${path}`, {
    method: "POST",
    headers: { apikey: config.key, "Content-Type": "application/json" },
    body: "{}",
    cache: "no-store",
  });
  if (!res.ok) throw new Error(`Supabase imzalı yükleme adresi alınamadı (HTTP ${res.status}).`);
  const body = (await res.json()) as { url?: string };
  if (!body.url || !body.url.startsWith("/")) throw new Error("Supabase imzalı yükleme adresi beklenmedik biçimde.");
  return `${config.url}/storage/v1${body.url}`;
}

async function uploadUrlFor(key: string, contentType: string): Promise<string> {
  const supabase = supabaseConfig();
  if (supabase) return supabaseSignedUpload(supabase, bucketName("PRIVATE"), key);
  return presignedPutUrl("PRIVATE", key, contentType, DIRECT_UPLOAD_URL_TTL_SECONDS);
}

/**
 * Yükleme adresi verir. Çağıran oturumu, Origin'i ve (başvuru dışında) etkinlikteki rolü denetlemiş olmalıdır.
 * Burada hız sınırı, bekleyen yükleme sayısı, beyan edilen boyut ve kota denetlenir.
 */
export async function prepareDirectUpload(userId: string, target: UploadTarget, input: PrepareRequest): Promise<PreparedUpload> {
  const problem = checkPrepareRequest(target.islem, input);
  if (problem) throw new ValidationError(problem, { [input.field]: [problem] });

  await consumeRateLimit(`upload:prepare:${userId}`, PREPARE_RATE_LIMIT);
  const now = new Date();
  const pending = await prisma.pendingUpload.findMany({
    where: { userId, expiresAt: { gt: now } },
    select: { declaredSize: true },
  });
  if (pending.length >= MAX_PENDING_UPLOADS_PER_USER) {
    throw new ValidationError("Bekleyen çok fazla yükleme var. Birkaç dakika sonra tekrar deneyin.", { [input.field]: ["Çok fazla yükleme."] });
  }
  const reserved = pending.reduce((sum, p) => sum + p.declaredSize, 0);
  if ((await usedStorageBytes(userId)) + reserved + input.size > USER_STORAGE_QUOTA_BYTES) {
    throw new ValidationError("Depolama kotanız doldu (500 MB). Eski dosyalarınızı silin ya da organizatöre başvurun.", {
      [input.field]: ["Kota doldu."],
    });
  }

  const contentType = safeContentType(input.type);
  const key = `${TEMP_PREFIX}${now.getUTCFullYear()}/${randomUUID()}`;
  const row = await prisma.pendingUpload.create({
    data: {
      userId,
      operation: target.islem,
      args: argsKey(target.args),
      field: input.field,
      storageKey: key,
      originalName: input.name.slice(0, 255),
      contentType,
      declaredSize: input.size,
      expiresAt: new Date(now.getTime() + DIRECT_UPLOAD_TTL_MS),
    },
  });
  try {
    return { id: row.id, url: await uploadUrlFor(key, contentType), headers: { "Content-Type": contentType } };
  } catch (err) {
    await prisma.pendingUpload.delete({ where: { id: row.id } }).catch(() => undefined);
    throw err;
  }
}

/**
 * Formdaki yükleme kimliklerini (DIRECT_UPLOAD_PREFIX) gerçek dosyalara çevirir: kayıt bu kişiye, bu işleme ve bu
 * alana ait olmalı, süresi dolmamış olmalı. Kayıt tek kullanımlıktır (silinerek sahiplenilir). Geçici dosya
 * okunur ve formdaki alana File olarak konur; formun işlemi dosyayı her zamanki gibi denetler ve kalıcı yerine yazar.
 * Dönen `cleanup` geçici dosyaları siler; işlem başarılı da olsa başarısız da olsa çağrılmalıdır.
 */
export async function materializeDirectUploads(
  formData: FormData,
  userId: string,
  target: UploadTarget,
): Promise<{ cleanup: () => Promise<void> }> {
  const refs: { field: string; id: string }[] = [];
  for (const [name, value] of formData.entries()) {
    if (name.startsWith(DIRECT_UPLOAD_PREFIX) && typeof value === "string") refs.push({ field: name.slice(DIRECT_UPLOAD_PREFIX.length), id: value });
  }
  for (const name of new Set(refs.map((r) => DIRECT_UPLOAD_PREFIX + r.field))) formData.delete(name);

  const keys: string[] = [];
  const cleanup = async () => {
    for (const key of keys) await deleteObject("PRIVATE", key).catch((err) => console.error("Geçici dosya silinemedi:", err));
  };
  if (refs.length === 0) return { cleanup };

  const fail = (field: string, message: string): never => {
    throw new ValidationError(message, { [field]: [message] });
  };
  try {
    const now = new Date();
    for (const ref of refs) {
      const row = await prisma.pendingUpload.findUnique({ where: { id: ref.id } });
      if (!row || row.userId !== userId || row.operation !== target.islem || row.args !== argsKey(target.args) || row.field !== ref.field) {
        fail(ref.field, "Yüklenen dosya bulunamadı; lütfen dosyayı yeniden seçin.");
      }
      const claimed = await prisma.pendingUpload.deleteMany({ where: { id: row!.id } });
      if (claimed.count !== 1) fail(ref.field, "Bu yükleme zaten kullanıldı; lütfen dosyayı yeniden seçin.");
      keys.push(row!.storageKey);
      if (row!.expiresAt <= now) fail(ref.field, "Yüklemenin süresi doldu; lütfen dosyayı yeniden seçin.");

      const max = maxBytesFor(target.islem, ref.field) ?? 0;
      const size = await headObjectSize("PRIVATE", row!.storageKey);
      if (size === null || size === 0) fail(ref.field, "Dosya depoya ulaşmadı; lütfen tekrar deneyin.");
      if (size! > max) fail(ref.field, `Dosya en fazla ${Math.round(max / 1024 / 1024)} MB olabilir.`);
      const bytes = await getObject("PRIVATE", row!.storageKey);
      if (!bytes) fail(ref.field, "Dosya depoya ulaşmadı; lütfen tekrar deneyin.");
      const copy = new Uint8Array(bytes!.length);
      copy.set(bytes!);
      formData.append(ref.field, new File([copy], row!.originalName, { type: row!.contentType }));
    }
  } catch (err) {
    await cleanup();
    throw err;
  }
  return { cleanup };
}

/** Geçici dosyalar bu kadar eskiyse ve kaydı yoksa sahipsiz sayılıp silinir. */
const ORPHAN_AGE_MS = 6 * 60 * 60 * 1000;

/**
 * Zamanlanmış iş: süresi dolmuş geçici yüklemeleri (kayıt ve dosya) ve kaydı olmayan eski geçici dosyaları siler.
 */
export async function sweepPendingUploads(now: Date = new Date()): Promise<{ expired: number; orphans: number }> {
  const expired = await prisma.pendingUpload.findMany({ where: { expiresAt: { lte: now } }, take: 200 });
  let removed = 0;
  for (const row of expired) {
    try {
      await deleteObject("PRIVATE", row.storageKey);
      await prisma.pendingUpload.deleteMany({ where: { id: row.id } });
      removed++;
    } catch (err) {
      console.error("Süresi dolan geçici yükleme silinemedi:", err);
    }
  }

  let orphans = 0;
  try {
    const objects = await listObjects("PRIVATE", TEMP_PREFIX, 500);
    const old = objects.filter((o) => !o.lastModified || now.getTime() - o.lastModified.getTime() > ORPHAN_AGE_MS);
    if (old.length > 0) {
      const known = new Set(
        (await prisma.pendingUpload.findMany({ where: { storageKey: { in: old.map((o) => o.key) } }, select: { storageKey: true } })).map(
          (r) => r.storageKey,
        ),
      );
      for (const o of old) {
        if (known.has(o.key)) continue;
        await deleteObject("PRIVATE", o.key);
        orphans++;
      }
    }
  } catch (err) {
    console.error("Sahipsiz geçici dosyalar listelenemedi:", err);
  }
  return { expired: removed, orphans };
}

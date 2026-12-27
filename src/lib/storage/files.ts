// Dosya yükleme: kontrol → depolamaya yaz → FileObject kaydı.

import type { FileBucket } from "@/generated/prisma/client";
import { prisma } from "@/lib/db";
import { ValidationError } from "@/lib/errors";
import { putObject } from "./s3";
import { assertClean } from "./virus-scan";
import { storageKey, validateUpload, type UploadKind } from "./validate";

/** Formdan gelen değer gerçekten seçilmiş bir dosya mı? */
export function isFilled(value: FormDataEntryValue | null): value is File {
  return typeof value === "object" && value !== null && "size" in value && value.size > 0;
}

export async function storeUpload(input: {
  file: File;
  kind: UploadKind;
  bucket: FileBucket;
  field: string;
  uploadedById: string;
  eventId?: string | null;
  /** Aynı baytlar bu istekte zaten tarandıysa true (ör. HTML5 oyun zip'i). */
  alreadyScanned?: boolean;
}) {
  const bytes = new Uint8Array(await input.file.arrayBuffer());
  const checked = validateUpload(input.kind, { name: input.file.name, size: input.file.size, bytes }, input.field);
  await assertQuota(input.uploadedById, checked.sizeBytes, input.field);
  // Depolamaya yazmadan önce zararlı içerik taraması (kabul testi 19). Daha önce taranmışsa atlanır.
  if (!input.alreadyScanned) await assertClean(bytes, input.field);
  const key = storageKey(input.kind, checked.ext);

  try {
    await putObject(input.bucket, key, bytes, checked.mime);
  } catch (err) {
    console.error(err);
    throw new ValidationError("Dosya şu an yüklenemedi. Lütfen biraz sonra tekrar deneyin.", {
      [input.field]: ["Dosya şu an yüklenemedi."],
    });
  }

  return prisma.fileObject.create({
    data: {
      bucket: input.bucket,
      storageKey: key,
      originalName: checked.originalName,
      mimeType: checked.mime,
      sizeBytes: checked.sizeBytes,
      sha256: checked.sha256,
      uploadedById: input.uploadedById,
      eventId: input.eventId ?? null,
    },
  });
}

/** Kişi başına toplam depolama kotası. */
export const USER_STORAGE_QUOTA_BYTES = 500 * 1024 * 1024;

/** Kişinin silinmemiş dosyalarının toplam boyutu. */
export async function usedStorageBytes(userId: string): Promise<number> {
  const used = await prisma.fileObject.aggregate({ where: { uploadedById: userId, deletedAt: null }, _sum: { sizeBytes: true } });
  return used._sum.sizeBytes ?? 0;
}

async function assertQuota(userId: string, incoming: number, field: string) {
  if ((await usedStorageBytes(userId)) + incoming > USER_STORAGE_QUOTA_BYTES) {
    throw new ValidationError("Depolama kotanız doldu (500 MB). Eski dosyalarınızı silin ya da organizatöre başvurun.", {
      [field]: ["Kota doldu."],
    });
  }
}

/** Dosyanın uygulama içindeki adresi; erişim kontrolü bu adreste yapılır. */
export function fileUrl(fileId: string): string {
  return `/api/dosyalar/${fileId}`;
}

// Galeri arka plan işleri ve herkese açık sorgular. Oturum/çerez koduna bağımlı değildir;
// zamanlanmış iş betiğinden (npm run jobs:run) de çağrılır.

import { createHash, randomUUID } from "node:crypto";
import { prisma } from "@/lib/db";
import { getObject, putObject } from "@/lib/storage/s3";

/**
 * Görsel optimizasyonu kuyruğu: küçük boyutlu WebP kopya üretir (sharp).
 * Yeniden kodlama, fotoğraftaki EXIF bilgilerini (ör. konum) da temizler.
 */
export async function processThumbnails(limit = 20): Promise<number> {
  const posts = await prisma.mediaPost.findMany({
    where: { kind: "IMAGE", thumbFileId: null },
    include: { file: true },
    orderBy: { createdAt: "asc" },
    take: limit,
  });
  if (posts.length === 0) return 0;
  const sharp = (await import("sharp")).default;
  let done = 0;
  for (const post of posts) {
    try {
      const original = await getObject(post.file.bucket, post.file.storageKey);
      if (!original) continue;
      const webp = await sharp(original).rotate().resize({ width: 640, height: 640, fit: "inside", withoutEnlargement: true }).webp({ quality: 75 }).toBuffer();
      const key = `media-thumb/${new Date().getUTCFullYear()}/${randomUUID()}.webp`;
      await putObject("PRIVATE", key, webp, "image/webp");
      const thumb = await prisma.fileObject.create({
        data: {
          bucket: "PRIVATE",
          storageKey: key,
          originalName: "kucuk.webp",
          mimeType: "image/webp",
          sizeBytes: webp.length,
          sha256: createHash("sha256").update(webp).digest("hex"),
          uploadedById: post.authorId,
          eventId: post.eventId,
        },
      });
      await prisma.mediaPost.updateMany({ where: { id: post.id, thumbFileId: null }, data: { thumbFileId: thumb.id } });
      done++;
    } catch (err) {
      console.error("Küçük görsel üretilemedi", post.id, err);
    }
  }
  return done;
}

/** Herkese açık, görünür fotoğraflar (arşiv sayfası için). */
export function publicPhotos(eventId: string, take = 12) {
  return prisma.mediaPost.findMany({
    where: { eventId, status: "VISIBLE", visibility: "PUBLIC", kind: "IMAGE" },
    select: { id: true, caption: true },
    orderBy: { createdAt: "desc" },
    take,
  });
}

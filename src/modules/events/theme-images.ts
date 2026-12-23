// Tema görselleri (logo, kapak, arka plan). Yükleme yeni bir taslak tema sürümü oluşturur;
// yayına almak için Tema sekmesindeki sürüm geçmişi kullanılır.

import type { Prisma } from "@/generated/prisma/client";
import { auditData } from "@/lib/audit";
import type { EventActor } from "@/lib/authz/permissions";
import { prisma } from "@/lib/db";
import { ValidationError } from "@/lib/errors";
import { isFilled, storeUpload } from "@/lib/storage/files";

export const THEME_IMAGE_FIELDS = [
  { name: "logo", label: "Logo", column: "logoFileId" },
  { name: "cover", label: "Kapak görseli", column: "coverFileId" },
  { name: "background", label: "Arka plan görseli", column: "backgroundFileId" },
] as const;

export async function saveThemeImages(actor: EventActor, formData: FormData): Promise<{ version: number }> {
  const uploads: Partial<Record<(typeof THEME_IMAGE_FIELDS)[number]["column"], string>> = {};
  for (const field of THEME_IMAGE_FIELDS) {
    const value = formData.get(field.name);
    if (!isFilled(value)) continue;
    const file = await storeUpload({
      file: value,
      kind: "image",
      bucket: "PUBLIC",
      field: field.name,
      uploadedById: actor.userId,
      eventId: actor.eventId,
    });
    uploads[field.column] = file.id;
  }
  if (Object.keys(uploads).length === 0) throw new ValidationError("En az bir görsel seçin.");

  return prisma.$transaction(async (tx) => {
    const latest = await tx.eventTheme.findFirst({ where: { eventId: actor.eventId }, orderBy: { version: "desc" } });
    if (!latest) throw new ValidationError("Önce bir tema kaydedin.");
    const version = latest.version + 1;
    const theme = await tx.eventTheme.create({
      data: {
        eventId: actor.eventId,
        version,
        primaryColor: latest.primaryColor,
        secondaryColor: latest.secondaryColor,
        fontFamily: latest.fontFamily,
        homeLayout: (latest.homeLayout ?? []) as Prisma.InputJsonValue,
        logoFileId: uploads.logoFileId ?? latest.logoFileId,
        coverFileId: uploads.coverFileId ?? latest.coverFileId,
        backgroundFileId: uploads.backgroundFileId ?? latest.backgroundFileId,
        createdById: actor.userId,
        publishedAt: null,
      },
    });
    await tx.auditLog.create({
      data: auditData({
        actorId: actor.userId,
        eventId: actor.eventId,
        action: "event.theme_images_saved",
        entityType: "EventTheme",
        entityId: theme.id,
        after: { version, ...uploads },
      }),
    });
    return { version };
  });
}

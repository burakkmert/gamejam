// Galeri kuralları (saf fonksiyonlar, birim testli).

import { z } from "zod";
import type { MediaStatus, MediaVisibility } from "@/generated/prisma/client";

export interface MediaViewer {
  userId: string | null;
  /** Etkinlikte herhangi bir rolü var mı? */
  isMember: boolean;
  /** gallery.moderate izni (organizatör). */
  canModerate: boolean;
}

/**
 * Gönderiyi kim görebilir?
 * - Gizlenmiş gönderi: yalnızca organizatör ve paylaşan.
 * - Herkese açık: herkes (giriş yapmamış ziyaretçi dahil).
 * - Etkinliğe özel: yalnızca etkinlik üyeleri.
 */
export function canViewPost(post: { status: MediaStatus; visibility: MediaVisibility; authorId: string }, viewer: MediaViewer): boolean {
  if (viewer.canModerate) return true;
  if (post.status === "HIDDEN") return viewer.userId === post.authorId;
  if (post.visibility === "PUBLIC") return true;
  return viewer.isMember;
}

/** Etiketi kaldırabilen: etiketlenen kişinin kendisi, etiketi koyan, gönderinin sahibi ya da organizatör. */
export function canRemoveTag(tag: { userId: string | null; createdById: string }, postAuthorId: string, viewer: MediaViewer): boolean {
  if (!viewer.userId) return false;
  return viewer.canModerate || viewer.userId === tag.userId || viewer.userId === tag.createdById || viewer.userId === postAuthorId;
}

export const uploadSchema = z.object({
  caption: z.string().trim().max(500, "Açıklama en fazla 500 karakter olabilir.").default(""),
  visibility: z.enum(["PUBLIC", "EVENT"], { error: "Görünürlük seçin." }),
  albumId: z.string().trim().default(""),
});

export const commentSchema = z.object({
  body: z.string().trim().min(1, "Yorum boş olamaz.").max(1000, "Yorum en fazla 1000 karakter olabilir."),
});

export const reportSchema = z.object({
  reason: z.string().trim().min(5, "Nedeni kısaca yazın.").max(500, "En fazla 500 karakter olabilir."),
});

export const albumSchema = z.object({
  name: z.string().trim().min(2, "Albüm adı en az 2 karakter olmalı.").max(60, "En fazla 60 karakter olabilir."),
});

/** "2026-12-18" biçimindeki gün filtresini Türkiye saatine göre [başlangıç, bitiş) aralığına çevirir. */
export function dayRange(value: string | undefined): { gte: Date; lt: Date } | null {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const start = new Date(`${value}T00:00:00+03:00`);
  if (Number.isNaN(start.getTime())) return null;
  return { gte: start, lt: new Date(start.getTime() + 24 * 60 * 60 * 1000) };
}

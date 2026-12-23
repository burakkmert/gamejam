// Oyun teslimi kuralları (saf fonksiyonlar, birim testli).
// Kabul testi 13: son tarihten sonra yeni sürüm ya da değişiklik sunucuda reddedilir.

import { z } from "zod";
import type { GameStatus } from "@/generated/prisma/client";

export const GAME_STATUS_LABELS: Record<GameStatus, string> = {
  DRAFT: "Taslak",
  FINALIZED: "Kesinleşti",
  PUBLISHED: "Yayında",
};

export type SubmissionWindow =
  | { open: true }
  | { open: false; reason: "not_started" | "deadline_passed" | "no_schedule"; message: string };

/**
 * Teslim penceresi: yarışma başladıktan sonra, son tarihe (uzatma dahil) kadar açık.
 * `now` her zaman sunucu saatidir.
 */
export function submissionWindow(startsAt: Date | null, deadline: Date | null, now: Date): SubmissionWindow {
  if (!startsAt || !deadline) return { open: false, reason: "no_schedule", message: "Yarışma takvimi henüz belirlenmedi." };
  if (now < startsAt) return { open: false, reason: "not_started", message: "Yarışma henüz başlamadı." };
  if (now > deadline) return { open: false, reason: "deadline_passed", message: "Teslim süresi doldu; yeni sürüm ya da değişiklik kabul edilmiyor." };
  return { open: true };
}

/** Oyun ve sürümleri yalnızca taslakken değişebilir; kesinleşen sürüm kilitlidir. */
export function isLocked(status: GameStatus): boolean {
  return status !== "DRAFT";
}

/**
 * Jüriye gidecek sürüm: takım kesinleştirdiyse o; kesinleştirmeden süre dolduysa
 * son tarihten önce yüklenen en son sürüm.
 */
export function effectiveFinalVersion<T extends { id: string; number: number }>(
  finalVersionId: string | null,
  versions: readonly T[],
): T | null {
  if (finalVersionId) return versions.find((v) => v.id === finalVersionId) ?? null;
  return versions.reduce<T | null>((latest, v) => (!latest || v.number > latest.number ? v : latest), null);
}

const optionalUrl = (label: string, pattern?: RegExp, patternMessage?: string) =>
  z
    .string()
    .trim()
    .default("")
    .refine((v) => v === "" || /^https:\/\/[^\s]+$/.test(v), `${label} https:// ile başlayan bir adres olmalı.`)
    .refine((v) => v === "" || !pattern || pattern.test(v), patternMessage ?? `${label} geçersiz.`);

const text = (label: string, max: number) => z.string().trim().max(max, `${label} en fazla ${max} karakter olabilir.`).default("");

export const gameSchema = z.object({
  title: z.string().trim().min(2, "Oyun adı en az 2 karakter olmalı.").max(80, "Oyun adı en fazla 80 karakter olabilir."),
  description: z.string().trim().min(20, "Açıklamayı en az 20 karakterle yazın.").max(3000, "Açıklama en fazla 3000 karakter olabilir."),
  genre: text("Tür", 60),
  engine: text("Motor", 60),
  technologies: text("Teknolojiler", 300),
  howToPlay: text("Oynanış talimatları", 2000),
  videoUrl: optionalUrl("Tanıtım videosu"),
  githubUrl: optionalUrl("GitHub", /^https:\/\/github\.com\/[\w.-]+\/[\w.-]+\/?$/, "GitHub deposu https://github.com/kullanici/depo biçiminde olmalı."),
  downloadUrl: optionalUrl("İndirme bağlantısı"),
});

export const linkVersionSchema = z.object({
  linkUrl: z
    .string()
    .trim()
    .min(1, "Bağlantıyı girin.")
    .refine((v) => /^https:\/\/[^\s]+$/.test(v), "Bağlantı https:// ile başlamalı."),
  note: text("Not", 500),
});

export const versionNoteSchema = z.object({ note: text("Not", 500) });

export const finalizeSchema = z.object({ versionId: z.string().min(1, "Sürüm seçin.") });

/** Formdaki "role_<userId>" alanlarından üye görevlerini okur; yalnızca takım üyeleri kabul edilir. */
export function parseCredits(read: (name: string) => string | null, memberIds: readonly string[]) {
  const credits: { userId: string; role: string }[] = [];
  for (const userId of memberIds) {
    const role = (read(`role_${userId}`) ?? "").trim().slice(0, 80);
    if (role) credits.push({ userId, role });
  }
  return credits;
}

// Game Jam süreci kuralları (saf fonksiyonlar, birim testli).
// Zamana bağlı kararlar her zaman sunucu saatiyle verilir; istemciden gelen saat kullanılmaz.

import { z } from "zod";
import type { TaskStatus, TicketStatus } from "@/generated/prisma/client";
import { fromLocalInput } from "@/lib/datetime";

export const TASK_STATUS_LABELS: Record<TaskStatus, string> = {
  TODO: "Yapılacak",
  DOING: "Yapılıyor",
  DONE: "Bitti",
};

export const TICKET_STATUS_LABELS: Record<TicketStatus, string> = {
  OPEN: "Açık",
  CLAIMED: "Üstlenildi",
  RESOLVED: "Çözüldü",
};

export interface ThemeRecord {
  title: string;
  description: string;
  revealAt: Date;
}

export function isThemeRevealed(theme: { revealAt: Date }, now: Date): boolean {
  return now.getTime() >= theme.revealAt.getTime();
}

/**
 * Kabul testi 11: tema açıklanma zamanından önce hiçbir şekilde dönmez.
 * Yalnızca temayı yöneten organizatör önceden görebilir.
 * Dönen nesnede açıklanmamış temanın başlığı ve açıklaması hiç bulunmaz.
 */
export function themeForViewer(
  theme: ThemeRecord | null,
  now: Date,
  canManage: boolean,
): { revealed: boolean; revealAt: Date; title: string | null; description: string | null } | null {
  if (!theme) return null;
  const revealed = isThemeRevealed(theme, now);
  if (!revealed && !canManage) return { revealed: false, revealAt: theme.revealAt, title: null, description: null };
  return { revealed, revealAt: theme.revealAt, title: theme.title, description: theme.description };
}

/** Teslim son tarihi: organizatör uzattıysa uzatılmış tarih, yoksa yarışma aşamasının bitişi. */
export function effectiveDeadline(competitionEnd: Date | null, extended: Date | null): Date | null {
  if (!competitionEnd) return extended;
  if (!extended) return competitionEnd;
  return extended > competitionEnd ? extended : competitionEnd;
}

const localDate = (message: string) =>
  z
    .string()
    .trim()
    .transform((v, ctx) => {
      const d = fromLocalInput(v);
      if (!d) {
        ctx.addIssue({ code: "custom", message });
        return z.NEVER;
      }
      return d;
    });

export const jamThemeSchema = z.object({
  title: z.string().trim().min(2, "Tema en az 2 karakter olmalı.").max(120, "Tema en fazla 120 karakter olabilir."),
  description: z.string().trim().max(2000, "Açıklama en fazla 2000 karakter olabilir.").default(""),
  revealAt: localDate("Açıklanma zamanını girin."),
});

export const extendDeadlineSchema = z.object({
  deadline: localDate("Yeni son tarihi girin."),
  reason: z.string().trim().min(10, "Gerekçeyi en az 10 karakterle yazın.").max(500, "En fazla 500 karakter olabilir."),
});

export const taskSchema = z.object({
  title: z.string().trim().min(2, "Görev en az 2 karakter olmalı.").max(140, "Görev en fazla 140 karakter olabilir."),
  assigneeId: z.string().trim().default(""),
});

export const taskStatusSchema = z.object({
  status: z.enum(["TODO", "DOING", "DONE"], { error: "Geçersiz durum." }),
});

export const assignSchema = z.object({ assigneeId: z.string().trim().default("") });

export const devlogSchema = z.object({
  title: z.string().trim().min(3, "Başlık en az 3 karakter olmalı.").max(120, "Başlık en fazla 120 karakter olabilir."),
  body: z.string().trim().min(10, "En az 10 karakter yazın.").max(5000, "En fazla 5000 karakter olabilir."),
});

export const ticketSchema = z.object({
  title: z.string().trim().min(3, "Başlık en az 3 karakter olmalı.").max(120, "Başlık en fazla 120 karakter olabilir."),
  body: z.string().trim().min(10, "Sorunu en az 10 karakterle anlatın.").max(2000, "En fazla 2000 karakter olabilir."),
});

export const resolveSchema = z.object({
  resolution: z.string().trim().min(5, "Çözümü kısaca yazın.").max(2000, "En fazla 2000 karakter olabilir."),
});

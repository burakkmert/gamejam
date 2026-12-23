// Eğitim ve yoklamanın saf kuralları (birim testli).

import { z } from "zod";
import type { AttendanceStatus } from "@/generated/prisma/client";
import { fromLocalInput } from "@/lib/datetime";

export const ATTENDANCE_LABELS: Record<AttendanceStatus, string> = {
  PRESENT: "Var",
  LATE: "Geç",
  EXCUSED: "Mazeretli",
  ABSENT: "Mazeretsiz yok",
};

/** Yoklama süreleri (dakika). Etkinlik ayarlarından okunur; organizatör panelden değiştirir. */
export interface CheckInSettings {
  lateAfterMinutes: number;
  checkInBeforeMinutes: number;
  checkInAfterMinutes: number;
}

/** Etkinliğin ayar kaydı yoksa kullanılır; şemadaki varsayılanlarla aynıdır. */
export const DEFAULT_CHECK_IN: CheckInSettings = { lateAfterMinutes: 10, checkInBeforeMinutes: 15, checkInAfterMinutes: 15 };

const MINUTE_MS = 60 * 1000;

/** QR ile yoklama açık mı? Oturumdan biraz önce açılır, bittikten biraz sonra kapanır. */
export function isCheckInOpen(session: { startsAt: Date; endsAt: Date }, settings: CheckInSettings, now: Date): boolean {
  return (
    now.getTime() >= session.startsAt.getTime() - settings.checkInBeforeMinutes * MINUTE_MS &&
    now.getTime() <= session.endsAt.getTime() + settings.checkInAfterMinutes * MINUTE_MS
  );
}

/** Oturum başladıktan sonra izin verilen süreyi aşan kişi "geç" sayılır. */
export function isLate(session: { startsAt: Date }, settings: CheckInSettings, now: Date): boolean {
  return now.getTime() > session.startsAt.getTime() + settings.lateAfterMinutes * MINUTE_MS;
}

export interface AttendanceSummary {
  /** Bitmiş oturum sayısı. */
  held: number;
  attended: number;
  excused: number;
  /** 0–1 arası. Mazeretli oturumlar paydadan düşülür. */
  rate: number;
  meetsThreshold: boolean;
  /** Eşiğin üstünde ama 10 puandan az farkla. */
  nearThreshold: boolean;
}

/**
 * Devam oranı: "var" ve "geç" katılım sayılır; mazeretli oturumlar hesaba katılmaz;
 * kaydı olmayan bitmiş oturum "yok" sayılır. Henüz bitmemiş oturumlar dahil edilmez.
 */
export function summarizeAttendance(
  sessions: readonly { id: string; endsAt: Date }[],
  records: readonly { sessionId: string; status: AttendanceStatus }[],
  threshold: number,
  now: Date,
): AttendanceSummary {
  const held = sessions.filter((s) => s.endsAt <= now);
  const statusOf = new Map(records.map((r) => [r.sessionId, r.status]));
  let attended = 0;
  let excused = 0;
  for (const s of held) {
    const status = statusOf.get(s.id);
    if (status === "PRESENT" || status === "LATE") attended++;
    else if (status === "EXCUSED") excused++;
  }
  const counted = held.length - excused;
  const rate = counted > 0 ? attended / counted : 1;
  return {
    held: held.length,
    attended,
    excused,
    rate,
    meetsThreshold: rate >= threshold,
    nearThreshold: rate >= threshold && rate < threshold + 0.1,
  };
}

/** Devamsızlık riski: bugünkü oran ve kalan oturumlar birlikte değerlendirilir. */
export type AttendanceRiskLevel = "ok" | "near" | "below" | "lost";

export interface AttendanceRisk {
  level: AttendanceRiskLevel;
  /** Henüz bitmemiş oturum sayısı. */
  upcoming: number;
  /** Eşiğe ulaşmak için kalan oturumlardan en az kaçına katılmalı; ulaşılamıyorsa null. */
  minNeeded: number | null;
}

/**
 * Kalan oturumların hepsi mazeretsiz sayılır (en kötü durum). Seviyeler:
 * - lost: kalan oturumların hepsine katılsa bile eşiğe ulaşamaz.
 * - below: şu an eşiğin altında ama kalan oturumlarla yetişebilir.
 * - near: eşikte ya da üstünde ama payı yok (eşiğe 10 puandan yakın ya da kalan oturumların hepsine katılması gerekiyor).
 * - ok: rahat.
 */
export function attendanceRisk(summary: AttendanceSummary, upcoming: number, threshold: number): AttendanceRisk {
  const counted = summary.held - summary.excused;
  const total = counted + upcoming;
  if (total === 0) return { level: "ok", upcoming, minNeeded: 0 };
  // Kayan nokta hatasına karşı küçük pay: 0.7 × 10 = 7.000000000000001 gibi.
  const needed = Math.max(0, Math.ceil(threshold * total - summary.attended - 1e-9));
  if (needed > upcoming) return { level: "lost", upcoming, minNeeded: null };
  if (!summary.meetsThreshold) return { level: "below", upcoming, minNeeded: needed };
  if (summary.nearThreshold || (upcoming > 0 && needed === upcoming)) return { level: "near", upcoming, minNeeded: needed };
  return { level: "ok", upcoming, minNeeded: needed };
}

export const ATTENDANCE_RISK_LABELS: Record<AttendanceRiskLevel, string> = {
  ok: "Yeterli",
  near: "Sınırda",
  below: "Eşiğin altında",
  lost: "Eşiğe ulaşamaz",
};

/** Katılımcıya gösterilen ve uyarı e-postasına yazılan açıklama. */
export function attendanceRiskMessage(risk: AttendanceRisk, summary: AttendanceSummary, threshold: number): string {
  const rate = `%${Math.round(summary.rate * 100)}`;
  const limit = `%${Math.round(threshold * 100)}`;
  switch (risk.level) {
    case "lost":
      return risk.upcoming === 0
        ? `Eğitimler tamamlandı. Devam oranınız ${rate}; gereken ${limit}. Katılım belgesi için devam koşulu sağlanamadı. Mazeretiniz varsa organizasyon ekibine bildirin.`
        : `Devam oranınız ${rate}; gereken ${limit}. Kalan ${risk.upcoming} oturumun hepsine katılsanız da eşiğe ulaşılamıyor, bu yüzden katılım belgesi koşulu sağlanamayacak. Mazeretiniz varsa organizasyon ekibine bildirin.`;
    case "below":
      return `Devam oranınız ${rate}; gereken ${limit}. Belge alabilmek için kalan ${risk.upcoming} oturumun en az ${risk.minNeeded} tanesine katılmalısınız.`;
    case "near":
      return risk.upcoming > 0 && risk.minNeeded === risk.upcoming
        ? `Devam oranınız ${rate}; gereken ${limit}. Kalan ${risk.upcoming} oturumun hepsine katılmanız gerekiyor.`
        : `Devam oranınız ${rate}; gereken ${limit}. Eşiğe yakınsınız, bir devamsızlık daha oranı düşürebilir.`;
    case "ok":
      return `Devam oranınız ${rate}; gereken ${limit}.`;
  }
}

export const sessionSchema = z
  .object({
    title: z.string().trim().min(3, "Başlık en az 3 karakter olmalı.").max(150, "En fazla 150 karakter olabilir."),
    description: z.string().trim().max(3000, "En fazla 3000 karakter olabilir.").default(""),
    location: z.string().trim().max(200, "En fazla 200 karakter olabilir.").default(""),
    startsAt: z.string().transform((v, ctx) => {
      const d = fromLocalInput(v);
      if (!d) {
        ctx.addIssue({ code: "custom", message: "Başlangıç tarih ve saatini girin." });
        return z.NEVER;
      }
      return d;
    }),
    endsAt: z.string().transform((v, ctx) => {
      const d = fromLocalInput(v);
      if (!d) {
        ctx.addIssue({ code: "custom", message: "Bitiş tarih ve saatini girin." });
        return z.NEVER;
      }
      return d;
    }),
  })
  .superRefine((s, ctx) => {
    if (s.endsAt <= s.startsAt) {
      ctx.addIssue({ code: "custom", path: ["endsAt"], message: "Bitiş, başlangıçtan sonra olmalı." });
    }
    if (s.endsAt.getTime() - s.startsAt.getTime() > 12 * 60 * 60 * 1000) {
      ctx.addIssue({ code: "custom", path: ["endsAt"], message: "Bir oturum en fazla 12 saat sürebilir." });
    }
  })
  .transform((s) => ({ ...s, plannedMinutes: Math.round((s.endsAt.getTime() - s.startsAt.getTime()) / 60000) }));

export type SessionInput = z.infer<typeof sessionSchema>;

export const ratingSchema = z.object({
  score: z.coerce.number().int().min(1, "1–5 arası puan verin.").max(5, "1–5 arası puan verin."),
  comment: z.string().trim().max(1000, "En fazla 1000 karakter olabilir.").default(""),
});

export const questionSchema = z.object({
  body: z.string().trim().min(5, "Sorunuzu yazın.").max(1000, "En fazla 1000 karakter olabilir."),
});

export const answerSchema = z.object({
  answer: z.string().trim().min(2, "Cevabı yazın.").max(3000, "En fazla 3000 karakter olabilir."),
});

export const materialLinkSchema = z.object({
  title: z.string().trim().min(2, "Başlık girin.").max(150, "En fazla 150 karakter olabilir."),
  url: z
    .string()
    .trim()
    .default("")
    .refine((v) => v === "" || /^https?:\/\/[^\s]+\.[^\s]+/.test(v), "Adres http:// ya da https:// ile başlamalı."),
});

/** Gün başlığı için anahtar (Türkiye saatine göre). */
export function dayKey(date: Date): string {
  return new Date(date.getTime() + 3 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

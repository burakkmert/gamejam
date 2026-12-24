// Aday değerlendirme ve seçimin saf kuralları (veritabanından bağımsız, birim testli).
//
// Puan hesabı scoring/application-score.ts içindedir; burada:
// - etkinlik ayarlarından puanlama yapılandırması üretilir,
// - "önceki yıl reddedildi" bilgisi bulunur,
// - mevcut kararlar dikkate alınarak asil/yedek/ret planı çıkarılır,
// - elle verilen kararın sıralamadan sapıp sapmadığı belirlenir.

import { z } from "zod";
import type { ApplicationStatus } from "@/generated/prisma/client";
import { compareApplicants, validateWeights, type ApplicantScore } from "./scoring/application-score";
import { DEFAULT_GAME_DICTIONARY, type KeywordDictionary } from "./scoring/game-keywords";
import { CRITERIA, DEFAULT_SCORING_CONFIG, type Category, type ScoringConfig } from "./scoring/types";

const weightsSchema = z.object(
  Object.fromEntries(CRITERIA.map((k) => [k, z.number().min(0)])) as Record<(typeof CRITERIA)[number], z.ZodNumber>,
);
const storedWeightsSchema = z.object({ PROGRAMMER: weightsSchema, DESIGNER: weightsSchema });

/** Etkinlik ayarlarından puanlama yapılandırması. Kayıtlı ağırlıklar bozuksa varsayılanlar kullanılır. */
export function scoringConfigFromSettings(settings: {
  scoringWeights: unknown;
  priorityGrades: number[];
  gradeBonus: number;
  previouslyRejectedBonus: number;
  disagreementThreshold: number;
}): ScoringConfig {
  const parsed = storedWeightsSchema.safeParse(settings.scoringWeights);
  const weights =
    parsed.success && validateWeights(parsed.data.PROGRAMMER).length === 0 && validateWeights(parsed.data.DESIGNER).length === 0
      ? parsed.data
      : DEFAULT_SCORING_CONFIG.weights;
  return {
    weights,
    gpaMax: DEFAULT_SCORING_CONFIG.gpaMax,
    bonuses: {
      priorityGrades: settings.priorityGrades,
      gradeBonus: settings.gradeBonus,
      previouslyRejectedBonus: settings.previouslyRejectedBonus,
    },
    disagreementThreshold: settings.disagreementThreshold,
  };
}

/** Kayıtlı oyun sözlüğü; yoksa ya da bozuksa varsayılan. */
export function dictionaryFromSettings(value: unknown): KeywordDictionary {
  const parsed = z.object({ strong: z.array(z.string()), weak: z.array(z.string()) }).safeParse(value);
  return parsed.success ? { ...DEFAULT_GAME_DICTIONARY, ...parsed.data } : DEFAULT_GAME_DICTIONARY;
}

/**
 * Önceki yıllarda reddedilmiş mi? Öğrenci numarasıyla geçmiş etkinliklerdeki başvurular aranır
 * (kabul testi 03). Yalnızca bu etkinlikten önceki yıllara bakılır.
 */
export function wasPreviouslyRejected(
  studentNumber: string,
  currentYear: number,
  history: readonly { studentNumber: string; year: number; status: ApplicationStatus }[],
): boolean {
  return history.some((h) => h.studentNumber === studentNumber && h.year < currentYear && h.status === "REJECTED");
}

export type PlannedDecision = "ACCEPT" | "RESERVE" | "REJECT";

export interface PlanInput extends ApplicantScore {
  status: ApplicationStatus;
  /** Kişisel e-postayla gelen başvuruda öğrencilik henüz doğrulanmadı: plana girmez (kabul/yedek yapılamaz). */
  studentCheckPending?: boolean;
}

export interface PlanItem {
  applicationId: string;
  category: Category;
  decision: PlannedDecision;
  /** Yedek listedeki sırası. */
  reserveRank: number | null;
}

/**
 * "Sonuçları uygula" planı. Her kategoride puan sırasıyla:
 * - zaten kabul edilmiş/onaylamış adaylar kontenjandan düşülür,
 * - boş kontenjan kadar aday kabul, sonraki "yedek sayısı" kadarı yedek, kalanlar ret.
 * Yalnızca karar bekleyen (SUBMITTED) ve yedekteki (RESERVE) başvurular plana girer;
 * değerlendirilmemiş (puanı olmayan) ve öğrenciliği doğrulanmayı bekleyen başvurulara dokunulmaz.
 */
export function planSelection(
  candidates: readonly PlanInput[],
  quotas: Record<Category, { main: number; reserve: number }>,
): PlanItem[] {
  const plan: PlanItem[] = [];
  for (const category of ["PROGRAMMER", "DESIGNER"] as const) {
    const inCategory = candidates.filter((c) => c.category === category);
    const occupied = inCategory.filter((c) => c.status === "ACCEPTED" || c.status === "CONFIRMED").length;
    let seats = Math.max(quotas[category].main - occupied, 0);
    let reserveSlots = quotas[category].reserve;
    let reserveRank = 0;

    const open = inCategory
      .filter((c) => (c.status === "SUBMITTED" || c.status === "RESERVE") && c.reviewCount > 0 && !c.studentCheckPending)
      .sort(compareApplicants);

    for (const c of open) {
      if (seats > 0) {
        plan.push({ applicationId: c.applicationId, category, decision: "ACCEPT", reserveRank: null });
        seats--;
      } else if (reserveSlots > 0) {
        reserveRank++;
        plan.push({ applicationId: c.applicationId, category, decision: "RESERVE", reserveRank });
        reserveSlots--;
      } else {
        plan.push({ applicationId: c.applicationId, category, decision: "REJECT", reserveRank: null });
      }
    }
  }
  return plan;
}

/** Elle verilen karar planla aynı değilse gerekçe zorunludur ve işlem kaydına yazılır. */
export function requiresReason(manual: PlannedDecision, planned: PlannedDecision | undefined): boolean {
  return planned === undefined || manual !== planned;
}

/** Katılım daveti için son tarih (ayarlardaki gün sayısı kadar). */
export function inviteDeadline(from: Date, days: number): Date {
  return new Date(from.getTime() + Math.max(days, 1) * 24 * 60 * 60 * 1000);
}

/** Organizatörün 1–5 rubrik formu. */
export const reviewSchema = z
  .object({
    portfolio: z.coerce.number().int().min(1, "1–5 arası puan verin.").max(5, "1–5 arası puan verin."),
    experience: z.coerce.number().int().min(1, "1–5 arası puan verin.").max(5, "1–5 arası puan verin."),
    tech: z.coerce.number().int().min(1, "1–5 arası puan verin.").max(5, "1–5 arası puan verin."),
    motivation: z.coerce.number().int().min(1, "1–5 arası puan verin.").max(5, "1–5 arası puan verin."),
    githubOverride: z
      .string()
      .trim()
      .default("")
      .transform((v) => (v === "" ? null : Number(v)))
      .refine((v) => v === null || (Number.isInteger(v) && v >= 0 && v <= 100), "0–100 arası tam sayı girin."),
    githubOverrideReason: z.string().trim().max(500, "En fazla 500 karakter olabilir.").default(""),
    privateNote: z.string().trim().max(2000, "En fazla 2000 karakter olabilir.").default(""),
  })
  .superRefine((v, ctx) => {
    if (v.githubOverride !== null && v.githubOverrideReason.length < 5) {
      ctx.addIssue({
        code: "custom",
        path: ["githubOverrideReason"],
        message: "GitHub puanını değiştirdiyseniz gerekçesini yazın.",
      });
    }
  });

export type ReviewInput = z.infer<typeof reviewSchema>;

/** Ağırlık formu: her kategori için altı kriter; toplam 100 olmalı. */
export function parseWeightsForm(read: (name: string) => string | null): {
  weights: ScoringConfig["weights"];
  errors: Record<string, string[]>;
} {
  const errors: Record<string, string[]> = {};
  const weights = { PROGRAMMER: {}, DESIGNER: {} } as ScoringConfig["weights"];
  for (const category of ["PROGRAMMER", "DESIGNER"] as const) {
    for (const key of CRITERIA) {
      const name = `${category}_${key}`;
      const value = Number((read(name) ?? "").replace(",", "."));
      if (!Number.isFinite(value) || value < 0) errors[name] = ["0 ya da pozitif bir sayı girin."];
      weights[category][key] = Number.isFinite(value) ? value : 0;
    }
    const sumErrors = validateWeights(weights[category]).filter((e) => e.includes("toplam"));
    if (sumErrors.length > 0) errors[`${category}_total`] = sumErrors;
  }
  return { weights, errors };
}

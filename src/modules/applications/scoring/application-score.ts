// Aday puanı, bonuslar ve asil/yedek sıralaması.
// Saf fonksiyonlar: veritabanı servis katmanında okunur, buraya düz veri gelir.

import {
  CRITERIA,
  DEFAULT_SCORING_CONFIG,
  type Category,
  type CriterionWeights,
  type RubricKey,
  type ScoringConfig,
} from './types.ts';

// ---------- Ayar doğrulama ----------

export function validateWeights(weights: CriterionWeights): string[] {
  const errors: string[] = [];
  for (const key of CRITERIA) {
    const w = weights[key];
    if (typeof w !== 'number' || !Number.isFinite(w) || w < 0) {
      errors.push(`"${key}" ağırlığı 0 veya pozitif bir sayı olmalı.`);
    }
  }
  const sum = CRITERIA.reduce((s, k) => s + (weights[k] ?? 0), 0);
  if (Math.abs(sum - 100) > 1e-9) {
    errors.push(`Ağırlıkların toplamı 100 olmalı (şu an ${sum}).`);
  }
  return errors;
}

export function validateConfig(cfg: ScoringConfig): string[] {
  return (Object.keys(cfg.weights) as Category[]).flatMap((cat) =>
    validateWeights(cfg.weights[cat]).map((e) => `${cat}: ${e}`),
  );
}

// ---------- Girdi tipleri ----------

export type RubricScores = Record<RubricKey, number>;

export interface OrganizerReview {
  reviewerId: string;
  rubric: RubricScores;
  /** Organizatör otomatik GitHub puanını değiştirdiyse (0–100). Gerekçe servis katmanında zorunlu. */
  githubOverride?: number | null;
}

export type GithubStatus =
  | { status: 'none' } // GitHub hesabı verilmemiş: 0 puan
  | { status: 'pending' } // API'den henüz alınamadı: 0 sayılır ama işaretlenir
  | { status: 'scored'; score: number }; // 0–100 otomatik ön puan

export interface ApplicantInput {
  applicationId: string;
  category: Category;
  gpa: number;
  grade: number;
  previouslyRejected: boolean;
  submittedAt: Date;
  github: GithubStatus;
  reviews: OrganizerReview[];
}

export interface ApplicantScore {
  applicationId: string;
  category: Category;
  reviewCount: number;
  /** Organizatör başına 0–100 ağırlıklı puan. */
  perReviewer: { reviewerId: string; score: number }[];
  baseScore: number;
  bonus: number;
  total: number;
  motivationAvg: number;
  needsDiscussion: boolean;
  githubPending: boolean;
  submittedAt: Date;
}

// ---------- Hesaplama ----------

export function normalizeRubric(value: number): number {
  if (!Number.isInteger(value) || value < 1 || value > 5) {
    throw new RangeError(`Rubrik puanı 1–5 arası tam sayı olmalı (gelen: ${value}).`);
  }
  return (value - 1) / 4;
}

const clamp01 = (n: number) => Math.min(Math.max(n, 0), 1);
const round2 = (n: number) => Math.round(n * 100) / 100;

function reviewerScore(
  input: ApplicantInput,
  review: OrganizerReview,
  weights: CriterionWeights,
  cfg: ScoringConfig,
): number {
  const autoGithub = input.github.status === 'scored' ? input.github.score : 0;
  const githubRaw = review.githubOverride ?? autoGithub;
  if (githubRaw < 0 || githubRaw > 100) {
    throw new RangeError('GitHub puanı 0–100 arası olmalı.');
  }

  const normalized: Record<keyof CriterionWeights, number> = {
    gpa: clamp01(input.gpa / cfg.gpaMax),
    github: githubRaw / 100,
    portfolio: normalizeRubric(review.rubric.portfolio),
    experience: normalizeRubric(review.rubric.experience),
    tech: normalizeRubric(review.rubric.tech),
    motivation: normalizeRubric(review.rubric.motivation),
  };

  return CRITERIA.reduce((sum, key) => sum + normalized[key] * weights[key], 0);
}

export function computeBonus(input: ApplicantInput, cfg: ScoringConfig): number {
  let bonus = 0;
  if (cfg.bonuses.priorityGrades.includes(input.grade)) bonus += cfg.bonuses.gradeBonus;
  if (input.previouslyRejected) bonus += cfg.bonuses.previouslyRejectedBonus;
  return bonus;
}

export function computeApplicantScore(
  input: ApplicantInput,
  cfg: ScoringConfig = DEFAULT_SCORING_CONFIG,
): ApplicantScore {
  const weights = cfg.weights[input.category];
  const errors = validateWeights(weights);
  if (errors.length) throw new Error(errors.join(' '));

  const perReviewer = input.reviews.map((r) => ({
    reviewerId: r.reviewerId,
    score: round2(reviewerScore(input, r, weights, cfg)),
  }));

  const scores = perReviewer.map((p) => p.score);
  const baseScore = scores.length ? round2(scores.reduce((a, b) => a + b, 0) / scores.length) : 0;
  const spread = scores.length > 1 ? Math.max(...scores) - Math.min(...scores) : 0;

  const motivationAvg = input.reviews.length
    ? input.reviews.reduce((s, r) => s + r.rubric.motivation, 0) / input.reviews.length
    : 0;

  const bonus = computeBonus(input, cfg);

  return {
    applicationId: input.applicationId,
    category: input.category,
    reviewCount: scores.length,
    perReviewer,
    baseScore,
    bonus,
    total: round2(baseScore + bonus),
    motivationAvg,
    needsDiscussion: spread > cfg.disagreementThreshold,
    githubPending: input.github.status === 'pending',
    submittedAt: input.submittedAt,
  };
}

// ---------- Sıralama ----------

export type SelectionStatus = 'ASIL' | 'YEDEK' | 'LISTE_DISI' | 'DEGERLENDIRILMEDI';

export interface RankedApplicant extends ApplicantScore {
  rank: number | null;
  selection: SelectionStatus;
}

export interface Quota {
  main: number;
  reserve: number;
}

/** Eşitlikte: önce toplam, sonra motivasyon ortalaması, sonra erken başvuru. */
export function compareApplicants(a: ApplicantScore, b: ApplicantScore): number {
  if (b.total !== a.total) return b.total - a.total;
  if (b.motivationAvg !== a.motivationAvg) return b.motivationAvg - a.motivationAvg;
  return a.submittedAt.getTime() - b.submittedAt.getTime();
}

export function rankApplicants(
  scores: ApplicantScore[],
  quotas: Record<Category, Quota>,
): Record<Category, RankedApplicant[]> {
  const result = { PROGRAMMER: [], DESIGNER: [] } as Record<Category, RankedApplicant[]>;

  for (const category of Object.keys(result) as Category[]) {
    const inCategory = scores.filter((s) => s.category === category);
    const reviewed = inCategory.filter((s) => s.reviewCount > 0).sort(compareApplicants);
    const unreviewed = inCategory.filter((s) => s.reviewCount === 0);
    const { main, reserve } = quotas[category];

    result[category] = [
      ...reviewed.map((s, i) => ({
        ...s,
        rank: i + 1,
        selection: (i < main ? 'ASIL' : i < main + reserve ? 'YEDEK' : 'LISTE_DISI') as SelectionStatus,
      })),
      ...unreviewed.map((s) => ({ ...s, rank: null, selection: 'DEGERLENDIRILMEDI' as const })),
    ];
  }
  return result;
}

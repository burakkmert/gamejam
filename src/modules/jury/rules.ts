// Jüri değerlendirmesi ve sonuç kuralları (saf fonksiyonlar, birim testli).
//
// Kabul testi 14: onaylanan puan değişmez; bir jüri başka jürinin puanını değiştiremez.
// Kabul testi 15: ağırlık toplamı 100 değilse ya da puan aralık dışındaysa kayıt reddedilir.

import type { EvaluationStatus } from "@/generated/prisma/client";

export interface CriterionInput {
  name: string;
  description: string;
  minScore: number;
  maxScore: number;
  weight: number;
}

export interface Criterion extends CriterionInput {
  id: string;
}

export const CRITERIA_SLOTS = 8;

/** Formdaki satırları okur; tamamen boş satırlar atlanır. Sayı olmayan değerler NaN olarak kalır ve doğrulamada yakalanır. */
export function readCriteriaForm(read: (name: string) => string | null): { index: number; input: CriterionInput }[] {
  const rows: { index: number; input: CriterionInput }[] = [];
  for (let i = 0; i < CRITERIA_SLOTS; i++) {
    const get = (f: string) => (read(`${f}_${i}`) ?? "").trim();
    if (!get("name") && !get("weight") && !get("min") && !get("max")) continue;
    const num = (v: string) => (v === "" ? Number.NaN : Number(v.replace(",", ".")));
    rows.push({
      index: i,
      input: {
        name: get("name"),
        description: get("description"),
        minScore: num(get("min")),
        maxScore: num(get("max")),
        weight: num(get("weight")),
      },
    });
  }
  return rows;
}

/** Kriter kümesini doğrular. Hata yoksa boş nesne döner; alan adları formdakiyle aynıdır. */
export function validateCriteria(rows: readonly { index: number; input: CriterionInput }[]): {
  errors: Record<string, string[]>;
  formError: string | null;
} {
  const errors: Record<string, string[]> = {};
  const add = (field: string, message: string) => (errors[field] = [...(errors[field] ?? []), message]);
  if (rows.length === 0) return { errors, formError: "En az bir kriter girin." };

  for (const { index: i, input: c } of rows) {
    if (c.name.length < 2 || c.name.length > 60) add(`name_${i}`, "Kriter adı 2–60 karakter olmalı.");
    if (!Number.isInteger(c.minScore) || c.minScore < 0 || c.minScore > 100) add(`min_${i}`, "En düşük puan 0–100 arası tam sayı olmalı.");
    if (!Number.isInteger(c.maxScore) || c.maxScore < 1 || c.maxScore > 100) add(`max_${i}`, "En yüksek puan 1–100 arası tam sayı olmalı.");
    if (Number.isInteger(c.minScore) && Number.isInteger(c.maxScore) && c.minScore >= c.maxScore) {
      add(`max_${i}`, "En yüksek puan en düşük puandan büyük olmalı.");
    }
    if (!Number.isInteger(c.weight) || c.weight < 1 || c.weight > 100) add(`weight_${i}`, "Ağırlık 1–100 arası tam sayı olmalı.");
  }
  const names = rows.map((r) => r.input.name.toLocaleLowerCase("tr-TR"));
  rows.forEach((r, k) => {
    if (r.input.name && names.indexOf(names[k]) !== k) add(`name_${r.index}`, "Aynı adla iki kriter olamaz.");
  });

  const total = rows.reduce((s, r) => s + (Number.isFinite(r.input.weight) ? r.input.weight : 0), 0);
  const formError = total !== 100 ? `Ağırlıkların toplamı 100 olmalı; şu an ${total}.` : null;
  return { errors, formError };
}

/**
 * Puanları doğrular. Taslakta boş bırakılan kriter olabilir; onayda hepsi zorunludur.
 * Aralık dışı ya da tam sayı olmayan puan her durumda reddedilir.
 */
export function validateScores(
  criteria: readonly Criterion[],
  read: (criterionId: string) => string | null,
  mode: "draft" | "submit",
): { scores: { criterionId: string; score: number }[]; errors: Record<string, string[]> } {
  const scores: { criterionId: string; score: number }[] = [];
  const errors: Record<string, string[]> = {};
  for (const c of criteria) {
    const field = `score_${c.id}`;
    const raw = (read(c.id) ?? "").trim();
    if (raw === "") {
      if (mode === "submit") errors[field] = ["Onaylamak için bu kriteri puanlayın."];
      continue;
    }
    const value = Number(raw.replace(",", "."));
    if (!Number.isInteger(value)) errors[field] = ["Puan tam sayı olmalı."];
    else if (value < c.minScore || value > c.maxScore) errors[field] = [`Puan ${c.minScore}–${c.maxScore} arasında olmalı.`];
    else scores.push({ criterionId: c.id, score: value });
  }
  return { scores, errors };
}

/** Taslak değerlendirme değiştirilebilir; onaylanan değişmez. */
export function canModifyEvaluation(status: EvaluationStatus | null): boolean {
  return status === null || status === "DRAFT";
}

/** Bir jürinin oyuna verdiği puan: kriter puanları 0–100'e ölçeklenir ve ağırlıklı ortalaması alınır. */
export function weightedScore(criteria: readonly Criterion[], scores: readonly { criterionId: string; score: number }[]): number {
  let total = 0;
  for (const c of criteria) {
    const s = scores.find((x) => x.criterionId === c.id);
    if (!s) continue;
    const normalized = ((s.score - c.minScore) / (c.maxScore - c.minScore)) * 100;
    total += (normalized * c.weight) / 100;
  }
  return Math.round(total * 100) / 100;
}

export interface GameResultInput {
  gameId: string;
  title: string;
  teamName: string;
  /** Jüriye giden sürümün teslim zamanı (eşitlikte erken teslim eden öne geçer). */
  submittedAt: Date | null;
  evaluations: { scores: { criterionId: string; score: number }[] }[];
}

export interface GameResult {
  gameId: string;
  title: string;
  teamName: string;
  submittedAt: Date | null;
  evaluationCount: number;
  /** Jüriler arasında ortalama (0–100). */
  score: number;
  /** Kriter bazında ortalama ham puan. */
  criterionAverages: Record<string, number>;
  rank: number;
}

const avg = (values: number[]) => (values.length ? values.reduce((a, b) => a + b, 0) / values.length : 0);

/**
 * Nihai puan: her jürinin ağırlıklı puanı, jüriler arasında ortalama.
 * Sıralama: puan; eşitse ayarda seçilen kriterin ortalaması; o da eşitse daha erken teslim.
 * Onaylanmış değerlendirmesi olmayan oyun sıralamaya girmez.
 */
export function rankGames(criteria: readonly Criterion[], games: readonly GameResultInput[], tieBreakCriterionId: string | null): GameResult[] {
  const results = games
    .filter((g) => g.evaluations.length > 0)
    .map((g) => {
      const criterionAverages: Record<string, number> = {};
      for (const c of criteria) {
        const values = g.evaluations.flatMap((e) => e.scores.filter((s) => s.criterionId === c.id).map((s) => s.score));
        criterionAverages[c.id] = Math.round(avg(values) * 100) / 100;
      }
      return {
        gameId: g.gameId,
        title: g.title,
        teamName: g.teamName,
        submittedAt: g.submittedAt,
        evaluationCount: g.evaluations.length,
        score: Math.round(avg(g.evaluations.map((e) => weightedScore(criteria, e.scores))) * 100) / 100,
        criterionAverages,
        rank: 0,
      };
    });

  const tie = tieBreakCriterionId && criteria.some((c) => c.id === tieBreakCriterionId) ? tieBreakCriterionId : null;
  results.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    if (tie) {
      const diff = (b.criterionAverages[tie] ?? 0) - (a.criterionAverages[tie] ?? 0);
      if (diff !== 0) return diff;
    }
    const at = a.submittedAt?.getTime() ?? Number.MAX_SAFE_INTEGER;
    const bt = b.submittedAt?.getTime() ?? Number.MAX_SAFE_INTEGER;
    return at - bt;
  });
  results.forEach((r, i) => (r.rank = i + 1));
  return results;
}

/** Sonuçlar planlanan zamanda açıklanır; öncesinde yalnızca jüriyi yöneten organizatör görür. */
export function areResultsVisible(resultsAt: Date | null, now: Date, canManage: boolean): boolean {
  if (canManage) return true;
  return resultsAt !== null && now >= resultsAt;
}

/**
 * Halkın favorisi oyu (kabul testi 24). Birden fazla oy, veritabanındaki tekil kısıtla engellenir;
 * bu fonksiyon yalnızca oy verilip verilemeyeceğine karar verir.
 */
export function voteEligibility(input: {
  loggedIn: boolean;
  gamePublished: boolean;
  voterTeamId: string | null;
  gameTeamId: string;
  alreadyVoted: boolean;
  resultsAt: Date | null;
  now: Date;
}): { ok: true } | { ok: false; message: string } {
  if (!input.loggedIn) return { ok: false, message: "Oy vermek için giriş yapın." };
  if (!input.gamePublished) return { ok: false, message: "Bu oyun oylamaya açık değil." };
  if (input.resultsAt && input.now >= input.resultsAt) return { ok: false, message: "Oylama sona erdi." };
  if (input.voterTeamId && input.voterTeamId === input.gameTeamId) return { ok: false, message: "Kendi takımınızın oyununa oy veremezsiniz." };
  if (input.alreadyVoted) return { ok: false, message: "Bu etkinlikte oyunuzu zaten kullandınız." };
  return { ok: true };
}

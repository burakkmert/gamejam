// Etkinlik aşamaları (Başvuru, Eğitim, Yarışma, Sonuç) ile ilgili saf kurallar.
// Başvuru, teslim, oylama gibi işlemler "o aşama şu an açık mı?" kontrolünden geçer.

import type { EventPhaseType } from "@/generated/prisma/client";

export const PHASE_ORDER = ["APPLICATION", "TRAINING", "COMPETITION", "RESULTS"] as const satisfies readonly EventPhaseType[];

export const PHASE_LABELS: Record<EventPhaseType, string> = {
  APPLICATION: "Başvuru",
  TRAINING: "Eğitim",
  COMPETITION: "Yarışma (Game Jam)",
  RESULTS: "Sonuçlar",
};

export interface PhaseRange {
  type: EventPhaseType;
  startsAt: Date;
  endsAt: Date;
}

export function isPhaseOpenAt(phases: readonly PhaseRange[], type: EventPhaseType, now: Date): boolean {
  const phase = phases.find((p) => p.type === type);
  return Boolean(phase && phase.startsAt <= now && now <= phase.endsAt);
}

export function currentPhase(phases: readonly PhaseRange[], now: Date): EventPhaseType | null {
  return PHASE_ORDER.find((type) => isPhaseOpenAt(phases, type, now)) ?? null;
}

/** Geri sayım için: henüz başlamamış en yakın aşama. */
export function nextPhaseStart(phases: readonly PhaseRange[], now: Date): { type: EventPhaseType; at: Date } | null {
  const upcoming = phases
    .filter((p) => p.startsAt > now)
    .sort((a, b) => a.startsAt.getTime() - b.startsAt.getTime());
  return upcoming[0] ? { type: upcoming[0].type, at: upcoming[0].startsAt } : null;
}

/**
 * Takvim kuralları: her aşama bittiği tarihten önce başlamalı ve aşamalar sırayla
 * gelmeli (bir aşama, öncekinin bitişinden önce başlayamaz). Hata anahtarları
 * formdaki alan adlarıyla aynıdır: APPLICATION_endsAt gibi.
 */
export function validatePhases(phases: readonly PhaseRange[]): Record<string, string[]> {
  const errors: Record<string, string[]> = {};
  const ordered = PHASE_ORDER.map((type) => phases.find((p) => p.type === type)).filter(
    (p): p is PhaseRange => Boolean(p),
  );
  for (const phase of ordered) {
    if (phase.endsAt < phase.startsAt) {
      errors[`${phase.type}_endsAt`] = ["Bitiş, başlangıçtan önce olamaz."];
    }
  }
  for (let i = 1; i < ordered.length; i++) {
    const previous = ordered[i - 1];
    const phase = ordered[i];
    if (phase.startsAt < previous.endsAt) {
      errors[`${phase.type}_startsAt`] = [`${PHASE_LABELS[previous.type]} aşaması bitmeden başlayamaz.`];
    }
  }
  return errors;
}

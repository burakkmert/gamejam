// Ana sayfada ve üst menüde öne çıkarılacak etkinliğin ve geri sayım hedefinin seçimi.
// Saf fonksiyonlardır; veritabanı okuması queries.ts içindeki getFeaturedEvent'tedir.

import type { EventPhaseType } from "@/generated/prisma/client";
import { currentPhase, PHASE_LABELS, type PhaseRange } from "./phases";

export interface FeaturedCandidate {
  slug: string;
  createdAt: Date;
  phases: readonly PhaseRange[];
}

/**
 * Öncelik sırası:
 * 1. Başvurusu şu an açık olan etkinlik (ziyaretçinin ilk işi başvurmaktır).
 * 2. Başka bir aşaması açık olan etkinlik (birden fazlaysa aşaması en erken biten).
 * 3. Bir sonraki aşaması en yakın tarihte başlayan etkinlik.
 * 4. Hiçbiri yoksa en son oluşturulan yayındaki etkinlik.
 * Aynı öncelikte birden fazla etkinlik varsa açık aşaması önce biten seçilir.
 */
export function pickFeatured<T extends FeaturedCandidate>(events: readonly T[], now: Date): T | null {
  if (events.length === 0) return null;

  const active = events
    .map((event) => {
      const type = currentPhase(event.phases, now);
      const phase = type ? event.phases.find((p) => p.type === type) : undefined;
      return phase ? { event, applying: type === "APPLICATION", endsAt: phase.endsAt.getTime() } : null;
    })
    .filter((x): x is { event: T; applying: boolean; endsAt: number } => x !== null)
    .sort((a, b) => Number(b.applying) - Number(a.applying) || a.endsAt - b.endsAt);
  if (active[0]) return active[0].event;

  const upcoming = events
    .map((event) => {
      const starts = event.phases.map((p) => p.startsAt.getTime()).filter((t) => t > now.getTime());
      return starts.length > 0 ? { event, startsAt: Math.min(...starts) } : null;
    })
    .filter((x): x is { event: T; startsAt: number } => x !== null)
    .sort((a, b) => a.startsAt - b.startsAt);
  if (upcoming[0]) return upcoming[0].event;

  return [...events].sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())[0];
}

const ENDING_LABELS: Record<EventPhaseType, string> = {
  APPLICATION: "Başvurular kapanıyor",
  TRAINING: "Eğitim kampı bitiyor",
  COMPETITION: "Jam bitiyor",
  RESULTS: "Sonuç aşaması bitiyor",
};

const STARTING_LABELS: Record<EventPhaseType, string> = {
  APPLICATION: "Başvurular açılıyor",
  TRAINING: "Eğitim kampı başlıyor",
  COMPETITION: "Jam başlıyor",
  RESULTS: "Sonuçlar açıklanıyor",
};

export interface CountdownTarget {
  label: string;
  at: Date;
  phase: EventPhaseType;
}

/**
 * Geri sayımın hedefi: açık bir aşama varsa onun bitişi, yoksa sıradaki aşamanın başlangıcı.
 * Takvim tamamen geçmişte kaldıysa null.
 */
export function countdownTarget(phases: readonly PhaseRange[], now: Date): CountdownTarget | null {
  const open = currentPhase(phases, now);
  if (open) {
    const phase = phases.find((p) => p.type === open)!;
    return { label: ENDING_LABELS[open], at: phase.endsAt, phase: open };
  }
  const next = [...phases]
    .filter((p) => p.startsAt > now)
    .sort((a, b) => a.startsAt.getTime() - b.startsAt.getTime())[0];
  return next ? { label: STARTING_LABELS[next.type], at: next.startsAt, phase: next.type } : null;
}

/** "Şu an: Başvuru" gibi kısa durum metni. */
export function phaseStatusText(phases: readonly PhaseRange[], now: Date): string {
  const open = currentPhase(phases, now);
  if (open) return `Şu an: ${PHASE_LABELS[open]}`;
  const next = countdownTarget(phases, now);
  return next ? `Sıradaki: ${PHASE_LABELS[next.phase]}` : "Etkinlik tamamlandı";
}

// Etkinlik durumu ve geçiş kuralları: Taslak → Yayında → Arşiv.

import type { EventPhaseType, EventStatus } from "@/generated/prisma/client";
import { ConflictError } from "@/lib/errors";
import { PHASE_ORDER, PHASE_LABELS } from "./phases";

export const STATUS_LABELS: Record<EventStatus, string> = {
  DRAFT: "Taslak",
  PUBLISHED: "Yayında",
  ARCHIVED: "Arşivlendi",
};

const TRANSITIONS: Record<EventStatus, readonly EventStatus[]> = {
  DRAFT: ["PUBLISHED"],
  PUBLISHED: ["DRAFT", "ARCHIVED"],
  // Arşivden çıkarmayı yalnızca sistem yöneticisi yapabilir.
  ARCHIVED: ["PUBLISHED"],
};

export const TRANSITION_LABELS: Partial<Record<`${EventStatus}->${EventStatus}`, string>> = {
  "DRAFT->PUBLISHED": "Yayınla",
  "PUBLISHED->DRAFT": "Yayından kaldır (taslağa al)",
  "PUBLISHED->ARCHIVED": "Arşivle",
  "ARCHIVED->PUBLISHED": "Arşivden çıkar",
};

export function allowedTransitions(from: EventStatus, ctx: { isSystemAdmin: boolean }): EventStatus[] {
  if (from === "ARCHIVED" && !ctx.isSystemAdmin) return [];
  return [...TRANSITIONS[from]];
}

export function assertTransition(from: EventStatus, to: EventStatus, ctx: { isSystemAdmin: boolean }): void {
  if (!allowedTransitions(from, ctx).includes(to)) {
    throw new ConflictError(`"${STATUS_LABELS[from]}" durumundan "${STATUS_LABELS[to]}" durumuna geçilemez.`);
  }
}

/** Etkinliğin yayınlanabilmesi için eksik olanlar. Boş dizi = yayınlanabilir. */
export function publishBlockers(input: {
  hasSettings: boolean;
  phaseTypes: readonly EventPhaseType[];
  hasActiveTheme: boolean;
}): string[] {
  const blockers: string[] = [];
  if (!input.hasSettings) blockers.push("Etkinlik ayarları kaydedilmemiş.");
  const missing = PHASE_ORDER.filter((t) => !input.phaseTypes.includes(t));
  if (missing.length > 0) {
    blockers.push(`Takvimde eksik aşama var: ${missing.map((t) => PHASE_LABELS[t]).join(", ")}.`);
  }
  if (!input.hasActiveTheme) blockers.push("Yayınlanmış bir tema yok.");
  return blockers;
}

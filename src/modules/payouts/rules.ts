// Ücret tarifesi ve hakediş kuralları (saf fonksiyonlar, birim testli).

import { z } from "zod";
import type { PayoutStatus, TrainingStaffRole } from "@/generated/prisma/client";

export const PAYOUT_STATUS_LABELS: Record<PayoutStatus, string> = {
  PENDING: "Onay bekliyor",
  APPROVED: "Onaylandı",
  PAID: "Ödendi",
};

export const STAFF_ROLE_LABELS: Record<TrainingStaffRole, string> = {
  INSTRUCTOR: "Eğitmen",
  ASSISTANT: "Yardımcı eğitmen",
};

export interface RateCardLike {
  role: TrainingStaffRole;
  userId: string | null;
  sessionId: string | null;
  hourlyRate: number;
  createdAt: Date;
}

/**
 * Geçerli tarife. Öncelik: kişi + oturum > oturum > kişi > rolün etkinlik geneli.
 * Aynı düzeyde birden fazla tarife varsa en son eklenen geçerlidir.
 * Eğitmen ve yardımcı eğitmen tarifeleri birbirinden bağımsızdır.
 */
export function resolveRate(
  cards: readonly RateCardLike[],
  target: { role: TrainingStaffRole; userId: string; sessionId: string },
): number | null {
  const sameRole = cards.filter((c) => c.role === target.role);
  const levels = [
    (c: RateCardLike) => c.userId === target.userId && c.sessionId === target.sessionId,
    (c: RateCardLike) => c.userId === null && c.sessionId === target.sessionId,
    (c: RateCardLike) => c.userId === target.userId && c.sessionId === null,
    (c: RateCardLike) => c.userId === null && c.sessionId === null,
  ];
  for (const matches of levels) {
    const found = sameRole.filter(matches).sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
    if (found[0]) return found[0].hourlyRate;
  }
  return null;
}

/** Süre (dakika) × saatlik ücret, kuruşa yuvarlanmış. */
export function payoutAmount(minutes: number, hourlyRate: number): number {
  return Math.round((minutes * Math.round(hourlyRate * 100)) / 60) / 100;
}

/** Hakedişin düzeltmelerle birlikte geçerli tutarı. */
export function effectiveAmount(amount: number | null, adjustments: readonly { amountDelta: number }[]): number {
  const total = (amount ?? 0) + adjustments.reduce((s, a) => s + a.amountDelta, 0);
  return Math.round(total * 100) / 100;
}

const TRANSITIONS: Record<PayoutStatus, readonly PayoutStatus[]> = {
  PENDING: ["APPROVED"],
  APPROVED: ["PAID"],
  PAID: [],
};

export function canTransition(from: PayoutStatus, to: PayoutStatus): boolean {
  return TRANSITIONS[from].includes(to);
}

/** Onay bekleyen hakediş süresi değiştirilebilir; onaylı olan değiştirilemez. */
export function isEditable(status: PayoutStatus): boolean {
  return status === "PENDING";
}

const money = (label: string) =>
  z
    .string()
    .trim()
    .transform((v) => Number(v.replace(",", ".")))
    .pipe(z.number({ error: `${label} sayı olmalı.` }));

export const rateCardSchema = z.object({
  role: z.enum(["INSTRUCTOR", "ASSISTANT"], { error: "Rol seçin." }),
  userId: z.string().trim().default(""),
  sessionId: z.string().trim().default(""),
  hourlyRate: money("Saatlik ücret").pipe(z.number().positive("Saatlik ücret sıfırdan büyük olmalı.").max(100000, "Ücret çok yüksek.")),
  note: z.string().trim().max(200, "En fazla 200 karakter olabilir.").default(""),
});

export const actualMinutesSchema = z.object({
  actualMinutes: z.coerce.number().int("Dakikayı tam sayı girin.").min(1, "Süre en az 1 dakika olmalı.").max(720, "Süre en fazla 12 saat olabilir."),
});

export const adjustmentSchema = z.object({
  amountDelta: money("Tutar").pipe(
    z
      .number()
      .refine((n) => n !== 0, "Sıfırdan farklı bir tutar girin (eksiltmek için eksi değer).")
      .refine((n) => Math.abs(n) <= 100000, "Tutar çok yüksek."),
  ),
  reason: z.string().trim().min(10, "Gerekçeyi en az 10 karakterle yazın.").max(500, "En fazla 500 karakter olabilir."),
});

export const paidSchema = z.object({
  paymentNote: z.string().trim().max(300, "En fazla 300 karakter olabilir.").default(""),
});

const TRY = new Intl.NumberFormat("tr-TR", { style: "currency", currency: "TRY" });

export function formatMoney(value: number | null): string {
  return value === null ? "—" : TRY.format(value);
}

export function formatMinutes(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return h > 0 ? (m > 0 ? `${h} sa ${m} dk` : `${h} sa`) : `${m} dk`;
}

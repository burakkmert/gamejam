// Çalışma alanı (salon) kuralları: saf fonksiyonlar, veritabanına dokunmaz.
// Kapasite kişi sayısıdır; bir takım bölünmez, bütün üyeleriyle aynı salonda çalışır.

import { z } from "zod";

export const workspaceSchema = z.object({
  name: z.string().trim().min(2, "Salon adı en az 2 karakter olmalı.").max(80, "En fazla 80 karakter olabilir."),
  location: z.string().trim().max(120, "En fazla 120 karakter olabilir.").default(""),
  capacity: z.coerce
    .number({ error: "Kapasiteyi sayı olarak girin." })
    .int("Kapasite tam sayı olmalı.")
    .min(1, "Kapasite en az 1 kişi olmalı.")
    .max(500, "Kapasite en fazla 500 kişi olabilir."),
  notes: z.string().trim().max(500, "En fazla 500 karakter olabilir.").default(""),
});

export type WorkspaceInput = z.infer<typeof workspaceSchema>;

export const distributeSchema = z.object({
  /** "on" ise zaten atanmış takımlar yerinde kalır; yalnızca atanmamışlar dağıtılır. */
  keepExisting: z
    .string()
    .optional()
    .transform((v) => v === "on"),
});

export interface TeamSlot {
  id: string;
  /** Üye sayısı. */
  size: number;
  workspaceId: string | null;
}

export interface SpaceSlot {
  id: string;
  capacity: number;
}

/** Salonun doluluğu: kullanılan kişi sayısı, boş yer ve 0–1 arası oran. */
export function occupancy(capacity: number, teamSizes: readonly number[]) {
  const used = teamSizes.reduce((s, n) => s + n, 0);
  return { used, free: capacity - used, ratio: capacity > 0 ? Math.min(1, used / capacity) : 1, over: used > capacity };
}

/** Takım bu salona sığar mı? (Salonda zaten olan takım taşınırken kendi yeri sayılmaz.) */
export function fits(capacity: number, usedWithoutTeam: number, teamSize: number): boolean {
  return usedWithoutTeam + teamSize <= capacity;
}

export interface DistributionResult {
  /** teamId → workspaceId */
  placement: Map<string, string>;
  /** Hiçbir salona sığmayan takımlar. */
  unplaced: string[];
}

/**
 * Otomatik dağıtım. Büyük takımlar önce yerleşir (sığmama riski en yüksek olanlar); her takım o an
 * en çok boş yeri olan ve takımın sığdığı salona gider. Böylece salonlar dengeli dolar.
 * Eşitlikte salon ve takım kimliğine göre sıralanır: aynı girdi her zaman aynı sonucu verir.
 *
 * keepExisting: zaten atanmış takımlar yerinde kalır (sığdıkları sürece) ve yalnızca kalanlar dağıtılır.
 */
export function distributeTeams(teams: readonly TeamSlot[], spaces: readonly SpaceSlot[], keepExisting: boolean): DistributionResult {
  const free = new Map(spaces.map((s) => [s.id, s.capacity]));
  const placement = new Map<string, string>();
  const pending: TeamSlot[] = [];

  for (const t of teams) {
    const current = t.workspaceId ? free.get(t.workspaceId) : undefined;
    if (keepExisting && t.workspaceId && current !== undefined && current >= t.size) {
      placement.set(t.id, t.workspaceId);
      free.set(t.workspaceId, current - t.size);
    } else {
      pending.push(t);
    }
  }

  pending.sort((a, b) => b.size - a.size || a.id.localeCompare(b.id));
  const unplaced: string[] = [];
  for (const t of pending) {
    let best: string | null = null;
    for (const s of spaces) {
      const left = free.get(s.id)!;
      if (left < t.size) continue;
      if (best === null || left > free.get(best)! || (left === free.get(best)! && s.id < best)) best = s.id;
    }
    if (best === null) {
      unplaced.push(t.id);
      continue;
    }
    placement.set(t.id, best);
    free.set(best, free.get(best)! - t.size);
  }
  return { placement, unplaced };
}

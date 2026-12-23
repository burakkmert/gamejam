// Yaratıcı girdilerin saf kuralları (birim testli).

import { z } from "zod";
import type { CreativeKind } from "@/generated/prisma/client";
import { fromLocalInput } from "@/lib/datetime";

export const CREATIVE_KIND_LABELS: Record<CreativeKind, string> = {
  CONCEPT: "Kavram",
  COLOR: "Renk",
  SENTENCE: "Cümle",
};

/** Etkinlik oluşturulurken eklenen varsayılan türler: iki kavram, iki renk, bir cümle. */
export const DEFAULT_CREATIVE_TYPES: { kind: CreativeKind; label: string; count: number; order: number }[] = [
  { kind: "CONCEPT", label: "Kavram", count: 2, order: 0 },
  { kind: "COLOR", label: "Renk", count: 2, order: 1 },
  { kind: "SENTENCE", label: "Cümle", count: 1, order: 2 },
];

export interface CreativeTypeLike {
  id: string;
  kind: CreativeKind;
  label: string;
  count: number;
}

export const inputName = (typeId: string, position: number) => `ci_${typeId}_${position}`;

/**
 * Formdaki girdileri kontrol eder. Boş bırakılan girdi kaydedilmez (sonra tamamlanabilir);
 * dolu olanlar türüne göre doğrulanır.
 */
export function validateCreativeInputs(
  types: readonly CreativeTypeLike[],
  read: (name: string) => string | null,
): { values: { typeId: string; position: number; value: string }[]; errors: Record<string, string[]> } {
  const values: { typeId: string; position: number; value: string }[] = [];
  const errors: Record<string, string[]> = {};
  for (const type of types) {
    for (let position = 1; position <= type.count; position++) {
      const name = inputName(type.id, position);
      const raw = (read(name) ?? "").trim();
      if (!raw) continue;
      if (type.kind === "COLOR") {
        if (!/^#[0-9a-fA-F]{6}$/.test(raw)) {
          errors[name] = ["Renk #RRGGBB biçiminde olmalı."];
          continue;
        }
        values.push({ typeId: type.id, position, value: raw.toUpperCase() });
      } else if (type.kind === "CONCEPT") {
        if (raw.length > 40) errors[name] = ["Kavram en fazla 40 karakter olabilir."];
        else values.push({ typeId: type.id, position, value: raw });
      } else {
        if (raw.length > 200) errors[name] = ["Cümle en fazla 200 karakter olabilir."];
        else values.push({ typeId: type.id, position, value: raw });
      }
    }
  }
  return { values, errors };
}

/** Kişinin tamamlaması gereken girdi sayısı ve eksik sayısı. */
export function completion(
  types: readonly CreativeTypeLike[],
  inputs: readonly { typeId: string; position: number }[],
): { required: number; filled: number; missing: number } {
  const required = types.reduce((s, t) => s + t.count, 0);
  const filled = inputs.filter((i) => types.some((t) => t.id === i.typeId && i.position <= t.count)).length;
  return { required, filled, missing: Math.max(required - filled, 0) };
}

/**
 * Gizlilik kuralı: takımlar kurulana kadar girdiyi yalnızca sahibi görür; takımlar kurulduktan
 * sonra yalnızca aynı takımın üyeleri görür. Organizatör dahil başka kimse içeriği göremez.
 * Bu kural sorguda da uygulanır (creative/service.ts → visibleOwnerIds).
 */
export function canViewInputsOf(viewerId: string, ownerId: string, teammateIds: readonly string[]): boolean {
  return viewerId === ownerId || teammateIds.includes(ownerId);
}

export function isEditableUntil(deadline: Date | null, now: Date): boolean {
  return deadline === null || now <= deadline;
}

const count = (label: string) =>
  z.coerce.number().int(`${label} sayısı tam sayı olmalı.`).min(0, `${label} sayısı negatif olamaz.`).max(5, `${label} en fazla 5 olabilir.`);

export const creativeTypesSchema = z
  .object({
    concept: count("Kavram"),
    color: count("Renk"),
    sentence: count("Cümle"),
    deadline: z
      .string()
      .trim()
      .default("")
      .transform((v, ctx) => {
        if (!v) return null;
        const d = fromLocalInput(v);
        if (!d) {
          ctx.addIssue({ code: "custom", message: "Geçerli bir tarih girin." });
          return z.NEVER;
        }
        return d;
      }),
  })
  .refine((v) => v.concept + v.color + v.sentence > 0, { message: "En az bir girdi istenmeli.", path: ["concept"] });

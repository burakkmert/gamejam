// Etkinlik formlarının doğrulama kuralları.

import { z } from "zod";
import type { EventRole } from "@/generated/prisma/client";
import { SLUG_PATTERN } from "./slug";
import { FONT_IDS, HEX_COLOR, HOME_BLOCK_IDS, layoutFromOrder, type HomeBlock } from "./theme";

const optionalText = (max: number) => z.string().trim().max(max, `En fazla ${max} karakter olabilir.`).default("");

export const eventInfoSchema = z.object({
  name: z.string().trim().min(3, "Etkinlik adı en az 3 karakter olmalı.").max(120, "En fazla 120 karakter olabilir."),
  year: z.coerce.number().int("Yıl tam sayı olmalı.").min(2000, "Geçerli bir yıl girin.").max(2100, "Geçerli bir yıl girin."),
  description: optionalText(5000),
  location: optionalText(200),
  contactEmail: z
    .string()
    .trim()
    .toLowerCase()
    .refine((v) => v === "" || z.email().safeParse(v).success, "Geçerli bir e-posta adresi girin.")
    .default(""),
  rules: optionalText(10000),
});

export type EventInfoInput = z.infer<typeof eventInfoSchema>;

export const createEventSchema = eventInfoSchema.extend({
  slug: z
    .string()
    .trim()
    .toLowerCase()
    .refine((v) => v === "" || (SLUG_PATTERN.test(v) && v.length >= 3 && v.length <= 60), {
      message: "Adres yalnızca küçük harf, rakam ve tire içerebilir (3–60 karakter).",
    })
    .default(""),
  copyFromId: z.string().trim().default(""),
});

export type CreateEventInput = z.infer<typeof createEventSchema>;

const count = (label: string, max = 500) =>
  z.coerce.number().int(`${label} tam sayı olmalı.`).min(0, `${label} negatif olamaz.`).max(max, `${label} en fazla ${max} olabilir.`);

/** Kontenjan ve kurallar. Koddaki hiçbir iş kuralı sayısı sabit değildir; hepsi buradan gelir. */
export const settingsSchema = z
  .object({
    allowedEmailDomain: z
      .string()
      .trim()
      .toLowerCase()
      .regex(/^[a-z0-9-]+(\.[a-z0-9-]+)+$/, "Geçerli bir alan adı girin (ör. ogr.balikesir.edu.tr)."),
    // İşaret kutusu: işaretliyse "on" gelir, değilse alan hiç gelmez (kapalı).
    allowPersonalEmail: z.preprocess((v) => v === "on" || v === "true", z.boolean()),
    programmerQuota: count("Programcı kontenjanı"),
    designerQuota: count("Tasarımcı kontenjanı"),
    reserveCount: count("Yedek sayısı"),
    priorityGrades: z
      .string()
      .trim()
      .transform((v) => (v === "" ? [] : v.split(",").map((x) => Number(x.trim()))))
      .refine((arr) => arr.every((n) => Number.isInteger(n) && n >= 1 && n <= 6), "Sınıfları virgülle ayırın (ör. 2,3).")
      .transform((arr) => [...new Set(arr)].sort((a, b) => a - b)),
    gradeBonus: count("Sınıf öncelik puanı", 100),
    previouslyRejectedBonus: count("Önceki ret puanı", 100),
    disagreementThreshold: count("Puan farkı eşiği", 100),
    inviteResponseDays: count("Davet cevap süresi", 60),
    attendancePercent: z.coerce
      .number()
      .min(0, "0 ile 100 arasında olmalı.")
      .max(100, "0 ile 100 arasında olmalı."),
    lateAfterMinutes: count("Geç sayılma süresi", 240),
    checkInBeforeMinutes: count("Yoklamanın açılma süresi", 240),
    checkInAfterMinutes: count("Yoklamanın kapanma süresi", 240),
    teamCount: count("Takım sayısı", 200),
    programmersPerTeam: count("Takım başına programcı", 20),
    designersPerTeam: count("Takım başına tasarımcı", 20),
  })
  .superRefine((s, ctx) => {
    const programmersNeeded = s.teamCount * s.programmersPerTeam;
    if (programmersNeeded > s.programmerQuota) {
      ctx.addIssue({
        code: "custom",
        path: ["teamCount"],
        message: `${s.teamCount} takım için ${programmersNeeded} programcı gerekiyor; programcı kontenjanı ${s.programmerQuota}.`,
      });
    }
    const designersNeeded = s.teamCount * s.designersPerTeam;
    if (designersNeeded > s.designerQuota) {
      ctx.addIssue({
        code: "custom",
        path: ["designersPerTeam"],
        message: `${s.teamCount} takım için ${designersNeeded} tasarımcı gerekiyor; tasarımcı kontenjanı ${s.designerQuota}.`,
      });
    }
  });

export type SettingsInput = z.infer<typeof settingsSchema>;

export const themeSchema = z.object({
  primaryColor: z
    .string()
    .regex(HEX_COLOR, "Renk #RRGGBB biçiminde olmalı.")
    .transform((v) => v.toUpperCase()),
  secondaryColor: z
    .string()
    .regex(HEX_COLOR, "Renk #RRGGBB biçiminde olmalı.")
    .transform((v) => v.toUpperCase()),
  fontFamily: z.enum(FONT_IDS as [string, ...string[]], { error: "Listeden bir yazı tipi seçin." }),
  intent: z.enum(["draft", "publish"]).default("draft"),
});

/** Formdaki block_hero, block_faq... sıra alanlarından ana sayfa düzenini üretir. */
export function layoutFromForm(formData: FormData): HomeBlock[] {
  const order: Partial<Record<HomeBlock, number>> = {};
  for (const id of HOME_BLOCK_IDS) {
    const value = Number(formData.get(`block_${id}`) ?? 0);
    order[id] = Number.isFinite(value) && value > 0 ? Math.min(Math.floor(value), 99) : 0;
  }
  return layoutFromOrder(order);
}

export type ThemeInput = z.infer<typeof themeSchema>;

/** Yönetim sayfasından elle atanabilen roller. Katılımcı ve başvuru sahibi rolleri başvuru sürecinden gelir. */
export const ASSIGNABLE_ROLES = ["ORGANIZER", "INSTRUCTOR", "ASSISTANT_INSTRUCTOR", "JURY"] as const satisfies readonly EventRole[];

export const assignRoleSchema = z.object({
  email: z.string().trim().toLowerCase().pipe(z.email("Geçerli bir e-posta adresi girin.")),
  role: z.enum(ASSIGNABLE_ROLES, { error: "Listeden bir rol seçin." }),
});

export const sponsorSchema = z.object({
  name: z.string().trim().min(1, "Sponsor adını girin.").max(100, "En fazla 100 karakter olabilir."),
  url: z
    .string()
    .trim()
    .refine((v) => v === "" || /^https?:\/\//.test(v), "Adres http:// ya da https:// ile başlamalı.")
    .refine((v) => v === "" || z.url().safeParse(v).success, "Geçerli bir adres girin.")
    .default(""),
  tier: optionalText(50),
});

export const faqSchema = z.object({
  question: z.string().trim().min(3, "Soruyu girin.").max(300, "En fazla 300 karakter olabilir."),
  answer: z.string().trim().min(1, "Cevabı girin.").max(3000, "En fazla 3000 karakter olabilir."),
});

// Takım oluşturma kuralları (saf fonksiyonlar, birim testli).
//
// Kabul testi 10: tasarımcı ya da programcı sayısı kurala yetmiyorsa tutarsız takım üretilmez.
// Erişim kuralları (kabul testi 12) access.ts dosyasındadır.

import { z } from "zod";
import type { ApplicationCategory } from "@/generated/prisma/client";

export const CATEGORY_SHORT: Record<ApplicationCategory, string> = {
  PROGRAMMER: "Programcı",
  DESIGNER: "Tasarımcı",
};

export interface Candidate {
  userId: string;
  name: string;
  category: ApplicationCategory;
}

export interface TeamSettings {
  teamCount: number;
  programmersPerTeam: number;
  designersPerTeam: number;
  maxTeamSize: number;
}

export interface GeneratedTeam {
  name: string;
  members: Candidate[];
}

export type GenerationResult = { ok: true; teams: GeneratedTeam[] } | { ok: false; error: string };

/** 0 ile 1 arasında sayı üreten fonksiyon. Testlerde tekrarlanabilir olsun diye dışarıdan verilir. */
export type Rng = () => number;

/** Tohumlu, tekrarlanabilir rastgele sayı üreteci (mulberry32). */
export function seededRng(seed: number): Rng {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Fisher–Yates karıştırma. Diziyi değiştirmez, karıştırılmış kopyasını döndürür. */
export function shuffle<T>(items: readonly T[], rng: Rng): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/**
 * Katılımcıları kategoriye göre ayırır, her grubu karıştırır ve takımlara sırayla dağıtır.
 * Önce her takıma istenen sayıda programcı ve tasarımcı verilir; artanlar en az kişisi olan
 * takıma, takım büyüklüğü sınırını aşmadan eklenir.
 * Kural sağlanamıyorsa hiç takım üretilmez, açık bir hata döner.
 */
export function generateTeams(candidates: readonly Candidate[], settings: TeamSettings, rng: Rng): GenerationResult {
  const { teamCount, programmersPerTeam: p, designersPerTeam: d, maxTeamSize } = settings;
  if (teamCount < 1) return { ok: false, error: "Takım sayısı en az 1 olmalı." };
  if (p + d > maxTeamSize) {
    return { ok: false, error: `Takım başına ${p + d} kişi isteniyor ama takım büyüklüğü sınırı ${maxTeamSize}.` };
  }

  const unique = new Map(candidates.map((c) => [c.userId, c]));
  const programmers = shuffle([...unique.values()].filter((c) => c.category === "PROGRAMMER"), rng);
  const designers = shuffle([...unique.values()].filter((c) => c.category === "DESIGNER"), rng);

  const problems: string[] = [];
  if (programmers.length < teamCount * p) {
    problems.push(`${teamCount} takım için ${teamCount * p} programcı gerekiyor, uygun programcı sayısı ${programmers.length}.`);
  }
  if (designers.length < teamCount * d) {
    problems.push(`${teamCount} takım için ${teamCount * d} tasarımcı gerekiyor, uygun tasarımcı sayısı ${designers.length}.`);
  }
  const total = programmers.length + designers.length;
  if (total > teamCount * maxTeamSize) {
    problems.push(
      `${total} uygun katılımcı var ama ${teamCount} takım × en fazla ${maxTeamSize} kişi = ${teamCount * maxTeamSize} kişilik yer var. Takım sayısını ya da büyüklük sınırını artırın.`,
    );
  }
  if (problems.length > 0) return { ok: false, error: problems.join(" ") };

  const teams: GeneratedTeam[] = Array.from({ length: teamCount }, (_, i) => ({ name: `Takım ${i + 1}`, members: [] }));
  // Zorunlu kontenjanlar: sırayla dağıt (1, 2, 3, 1, 2, 3...).
  programmers.slice(0, teamCount * p).forEach((c, i) => teams[i % teamCount].members.push(c));
  designers.slice(0, teamCount * d).forEach((c, i) => teams[i % teamCount].members.push(c));
  // Artanlar: en az kişisi olan takıma (eşitlikte sıradaki ilk takım).
  const extras = [...programmers.slice(teamCount * p), ...designers.slice(teamCount * d)];
  for (const c of extras) {
    const target = teams.reduce((min, t) => (t.members.length < min.members.length ? t : min), teams[0]);
    target.members.push(c);
  }
  return { ok: true, teams };
}

const count = (label: string, max: number) =>
  z.coerce.number().int(`${label} tam sayı olmalı.`).min(0, `${label} negatif olamaz.`).max(max, `${label} en fazla ${max} olabilir.`);

export const teamSettingsSchema = z
  .object({
    teamCount: count("Takım sayısı", 50).pipe(z.number().min(1, "Takım sayısı en az 1 olmalı.")),
    programmersPerTeam: count("Programcı sayısı", 10),
    designersPerTeam: count("Tasarımcı sayısı", 10),
    maxTeamSize: count("Takım büyüklüğü", 20).pipe(z.number().min(1, "Takım büyüklüğü en az 1 olmalı.")),
  })
  .refine((v) => v.programmersPerTeam + v.designersPerTeam >= 1, {
    message: "Takım başına en az bir kişi olmalı.",
    path: ["programmersPerTeam"],
  })
  .refine((v) => v.programmersPerTeam + v.designersPerTeam <= v.maxTeamSize, {
    message: "Programcı + tasarımcı sayısı takım büyüklüğünü aşamaz.",
    path: ["maxTeamSize"],
  });

const reason = z.string().trim().min(10, "Gerekçeyi en az 10 karakterle yazın.").max(500, "En fazla 500 karakter olabilir.");

export const moveMemberSchema = z.object({
  userId: z.string().min(1, "Kişi seçin."),
  toTeamId: z.string().min(1, "Takım seçin."),
  reason,
});

export const removeMemberSchema = z.object({
  userId: z.string().min(1, "Kişi seçin."),
  reason,
});

export const addMemberSchema = moveMemberSchema;

export const teamProfileSchema = z.object({
  name: z.string().trim().min(2, "Takım adı en az 2 karakter olmalı.").max(40, "Takım adı en fazla 40 karakter olabilir."),
  githubUrl: z
    .string()
    .trim()
    .default("")
    .refine((v) => v === "" || /^https:\/\/github\.com\/[\w.-]+\/[\w.-]+\/?$/.test(v), "GitHub deposu https://github.com/kullanici/depo biçiminde olmalı."),
});

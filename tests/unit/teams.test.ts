import { describe, expect, it } from "vitest";
import type { EventActor } from "@/lib/authz/permissions";
import { canAccessTeam, canEditTeam } from "@/modules/teams/access";
import {
  generateTeams,
  moveMemberSchema,
  seededRng,
  shuffle,
  teamProfileSchema,
  teamSettingsSchema,
  type Candidate,
} from "@/modules/teams/rules";

const people = (prefix: string, category: Candidate["category"], n: number): Candidate[] =>
  Array.from({ length: n }, (_, i) => ({ userId: `${prefix}${i + 1}`, name: `${prefix}${i + 1}`, category }));

const settings = { teamCount: 3, programmersPerTeam: 2, designersPerTeam: 1, maxTeamSize: 4 };

describe("Fisher–Yates karıştırma", () => {
  it("elemanları kaybetmez ve tekrarlamaz, aynı tohumla aynı sonucu verir", () => {
    const items = Array.from({ length: 20 }, (_, i) => i);
    const a = shuffle(items, seededRng(1));
    expect([...a].sort((x, y) => x - y)).toEqual(items);
    expect(shuffle(items, seededRng(1))).toEqual(a);
    expect(shuffle(items, seededRng(2))).not.toEqual(a);
    expect(items[0]).toBe(0); // asıl dizi değişmez
  });
});

describe("takım oluşturma", () => {
  it("her takıma istenen sayıda programcı ve tasarımcı verir, herkes bir kez yer alır", () => {
    const result = generateTeams([...people("p", "PROGRAMMER", 7), ...people("d", "DESIGNER", 3)], settings, seededRng(42));
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.teams).toHaveLength(3);
    for (const t of result.teams) {
      expect(t.members.filter((m) => m.category === "PROGRAMMER").length).toBeGreaterThanOrEqual(2);
      expect(t.members.filter((m) => m.category === "DESIGNER").length).toBeGreaterThanOrEqual(1);
      expect(t.members.length).toBeLessThanOrEqual(4);
    }
    const ids = result.teams.flatMap((t) => t.members.map((m) => m.userId));
    expect(ids).toHaveLength(10);
    expect(new Set(ids).size).toBe(10);
  });

  it("artan kişiler takımlar arasında dengeli dağılır", () => {
    const result = generateTeams([...people("p", "PROGRAMMER", 8), ...people("d", "DESIGNER", 4)], settings, seededRng(7));
    expect(result.ok && result.teams.map((t) => t.members.length)).toEqual([4, 4, 4]);
  });

  it("tasarımcı yetmiyorsa hiç takım üretmez ve nedenini söyler (kabul testi 10)", () => {
    const result = generateTeams([...people("p", "PROGRAMMER", 6), ...people("d", "DESIGNER", 2)], settings, seededRng(1));
    expect(result).toEqual({ ok: false, error: expect.stringContaining("3 tasarımcı gerekiyor, uygun tasarımcı sayısı 2") });
  });

  it("programcı yetmiyorsa hiç takım üretmez (kabul testi 10)", () => {
    const result = generateTeams([...people("p", "PROGRAMMER", 5), ...people("d", "DESIGNER", 3)], settings, seededRng(1));
    expect(result.ok).toBe(false);
    expect(!result.ok && result.error).toContain("6 programcı gerekiyor");
  });

  it("büyüklük sınırına sığmayan kişi varsa takım üretmez", () => {
    const result = generateTeams([...people("p", "PROGRAMMER", 10), ...people("d", "DESIGNER", 3)], settings, seededRng(1));
    expect(result.ok).toBe(false);
    expect(!result.ok && result.error).toContain("12 kişilik yer");
  });

  it("aynı kişi iki kez gelse de tek kez yerleştirilir", () => {
    const dup = [...people("p", "PROGRAMMER", 6), ...people("p", "PROGRAMMER", 1), ...people("d", "DESIGNER", 3)];
    const result = generateTeams(dup, settings, seededRng(3));
    expect(result.ok && result.teams.flatMap((t) => t.members).length).toBe(9);
  });
});

describe("ayar ve form doğrulama", () => {
  it("programcı + tasarımcı takım büyüklüğünü aşamaz", () => {
    expect(teamSettingsSchema.safeParse({ teamCount: "3", programmersPerTeam: "2", designersPerTeam: "1", maxTeamSize: "4" }).success).toBe(true);
    expect(teamSettingsSchema.safeParse({ teamCount: "3", programmersPerTeam: "3", designersPerTeam: "2", maxTeamSize: "4" }).success).toBe(false);
    expect(teamSettingsSchema.safeParse({ teamCount: "0", programmersPerTeam: "2", designersPerTeam: "1", maxTeamSize: "4" }).success).toBe(false);
  });

  it("üye taşıma gerekçe ister", () => {
    expect(moveMemberSchema.safeParse({ userId: "u", toTeamId: "t", reason: "kısa" }).success).toBe(false);
    expect(moveMemberSchema.safeParse({ userId: "u", toTeamId: "t", reason: "Katılımcı takım değiştirmek istedi" }).success).toBe(true);
  });

  it("GitHub adresi yalnızca depo biçiminde kabul edilir", () => {
    expect(teamProfileSchema.safeParse({ name: "Takım", githubUrl: "https://github.com/a/b" }).success).toBe(true);
    expect(teamProfileSchema.safeParse({ name: "Takım", githubUrl: "" }).success).toBe(true);
    expect(teamProfileSchema.safeParse({ name: "Takım", githubUrl: "https://example.com/a/b" }).success).toBe(false);
    expect(teamProfileSchema.safeParse({ name: "Takım", githubUrl: "javascript:alert(1)" }).success).toBe(false);
  });
});

describe("takım alanına erişim (kabul testi 12)", () => {
  const actor = (userId: string, roles: EventActor["roles"]): EventActor => ({
    userId,
    isSystemAdmin: false,
    eventId: "e1",
    eventStatus: "PUBLISHED",
    roles,
  });
  const members = ["a", "b", "c"];

  it("takım üyesi girer ve değişiklik yapar", () => {
    expect(canAccessTeam(actor("a", ["PARTICIPANT"]), members)).toBe(true);
    expect(canEditTeam(actor("a", ["PARTICIPANT"]), members)).toBe(true);
  });

  it("takımdan çıkarılan kişi artık giremez", () => {
    const afterRemoval = members.filter((m) => m !== "a");
    expect(canAccessTeam(actor("a", ["PARTICIPANT"]), afterRemoval)).toBe(false);
    expect(canEditTeam(actor("a", ["PARTICIPANT"]), afterRemoval)).toBe(false);
  });

  it("başka takımdaki katılımcı ve jüri giremez", () => {
    expect(canAccessTeam(actor("z", ["PARTICIPANT"]), members)).toBe(false);
    expect(canAccessTeam(actor("j", ["JURY"]), members)).toBe(false);
  });

  it("organizatör ve eğitmen görür ama değişiklik yapamaz", () => {
    expect(canAccessTeam(actor("o", ["ORGANIZER"]), members)).toBe(true);
    expect(canAccessTeam(actor("i", ["INSTRUCTOR"]), members)).toBe(true);
    expect(canEditTeam(actor("o", ["ORGANIZER"]), members)).toBe(false);
    expect(canEditTeam(actor("i", ["INSTRUCTOR"]), members)).toBe(false);
  });

  it("arşivlenmiş etkinlikte üye görür ama değiştiremez", () => {
    const archived = { ...actor("a", ["PARTICIPANT"]), eventStatus: "ARCHIVED" as const };
    expect(canAccessTeam(archived, members)).toBe(true);
    expect(canEditTeam(archived, members)).toBe(false);
  });
});

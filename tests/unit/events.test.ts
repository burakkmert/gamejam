import { describe, expect, it } from "vitest";
import { ConflictError } from "@/lib/errors";
import { addYears, fromLocalInput, toLocalInput } from "@/lib/datetime";
import { layoutFromForm, settingsSchema, createEventSchema } from "@/modules/events/event.schema";
import {
  currentPhase,
  isPhaseOpenAt,
  nextPhaseStart,
  validatePhases,
  type PhaseRange,
} from "@/modules/events/phases";
import { slugify } from "@/modules/events/slug";
import { allowedTransitions, assertTransition, publishBlockers } from "@/modules/events/status";
import {
  contrastRatio,
  fontStack,
  layoutFromOrder,
  parseHomeLayout,
  readableTextOn,
  themeContrastWarnings,
} from "@/modules/events/theme";

const d = (s: string) => new Date(s);

const phases: PhaseRange[] = [
  { type: "APPLICATION", startsAt: d("2027-03-01T09:00:00Z"), endsAt: d("2027-03-15T21:00:00Z") },
  { type: "TRAINING", startsAt: d("2027-03-20T09:00:00Z"), endsAt: d("2027-04-10T21:00:00Z") },
  { type: "COMPETITION", startsAt: d("2027-04-11T09:00:00Z"), endsAt: d("2027-04-13T21:00:00Z") },
  { type: "RESULTS", startsAt: d("2027-04-15T09:00:00Z"), endsAt: d("2027-04-15T21:00:00Z") },
];

describe("etkinlik adresi (slug)", () => {
  it("Türkçe harfleri dönüştürür ve boşlukları tireye çevirir", () => {
    expect(slugify("Oyun Geliştirme Kampı 2027 Bahar")).toBe("oyun-gelistirme-kampi-2027-bahar");
    expect(slugify("  İZMİR Çağış  Şölen!! ")).toBe("izmir-cagis-solen");
  });

  it("en fazla 60 karakter üretir ve tireyle bitmez", () => {
    const slug = slugify("a ".repeat(100));
    expect(slug.length).toBeLessThanOrEqual(60);
    expect(slug.endsWith("-")).toBe(false);
  });

  it("geçersiz elle girilen adresi reddeder", () => {
    const base = { name: "Kamp", year: 2027 };
    expect(createEventSchema.safeParse({ ...base, slug: "Kamp 2027" }).success).toBe(false);
    expect(createEventSchema.safeParse({ ...base, slug: "kamp-2027" }).success).toBe(true);
    expect(createEventSchema.safeParse({ ...base, slug: "" }).success).toBe(true);
  });
});

describe("etkinlik durumu", () => {
  it("izinli geçişlere izin verir", () => {
    expect(allowedTransitions("DRAFT", { isSystemAdmin: false })).toEqual(["PUBLISHED"]);
    expect(allowedTransitions("PUBLISHED", { isSystemAdmin: false })).toEqual(["DRAFT", "ARCHIVED"]);
  });

  it("taslaktan doğrudan arşive geçilemez", () => {
    expect(() => assertTransition("DRAFT", "ARCHIVED", { isSystemAdmin: true })).toThrow(ConflictError);
  });

  it("arşivden yalnızca sistem yöneticisi çıkarabilir", () => {
    expect(allowedTransitions("ARCHIVED", { isSystemAdmin: false })).toEqual([]);
    expect(allowedTransitions("ARCHIVED", { isSystemAdmin: true })).toEqual(["PUBLISHED"]);
  });

  it("ayarlar, dört aşama ve tema yoksa yayınlanamaz", () => {
    expect(publishBlockers({ hasSettings: true, phaseTypes: phases.map((p) => p.type), hasActiveTheme: true })).toEqual([]);
    const blockers = publishBlockers({ hasSettings: false, phaseTypes: ["APPLICATION"], hasActiveTheme: false });
    expect(blockers).toHaveLength(3);
    expect(blockers[1]).toContain("Eğitim");
  });
});

describe("aşamalar", () => {
  it("aşamanın açık olup olmadığını başlangıç ve bitiş dahil hesaplar", () => {
    expect(isPhaseOpenAt(phases, "APPLICATION", d("2027-03-01T09:00:00Z"))).toBe(true);
    expect(isPhaseOpenAt(phases, "APPLICATION", d("2027-03-15T21:00:00Z"))).toBe(true);
    expect(isPhaseOpenAt(phases, "APPLICATION", d("2027-03-15T21:00:01Z"))).toBe(false);
    expect(isPhaseOpenAt([], "APPLICATION", d("2027-03-05T00:00:00Z"))).toBe(false);
  });

  it("şu anki aşamayı ve bir sonraki başlangıcı bulur", () => {
    expect(currentPhase(phases, d("2027-03-25T00:00:00Z"))).toBe("TRAINING");
    expect(currentPhase(phases, d("2027-03-17T00:00:00Z"))).toBeNull();
    expect(nextPhaseStart(phases, d("2027-03-17T00:00:00Z"))?.type).toBe("TRAINING");
    expect(nextPhaseStart(phases, d("2027-05-01T00:00:00Z"))).toBeNull();
  });

  it("sıralı ve tutarlı takvimi kabul eder", () => {
    expect(validatePhases(phases)).toEqual({});
  });

  it("bitişi başlangıçtan önce olan aşamayı reddeder", () => {
    const bad = phases.map((p) => (p.type === "TRAINING" ? { ...p, endsAt: d("2027-03-19T00:00:00Z") } : p));
    expect(validatePhases(bad)).toHaveProperty("TRAINING_endsAt");
  });

  it("önceki aşama bitmeden başlayan aşamayı reddeder", () => {
    const bad = phases.map((p) => (p.type === "COMPETITION" ? { ...p, startsAt: d("2027-04-01T00:00:00Z") } : p));
    expect(validatePhases(bad)).toHaveProperty("COMPETITION_startsAt");
  });
});

describe("ayarlar", () => {
  const valid = {
    allowedEmailDomain: "ogr.balikesir.edu.tr",
    programmerQuota: "16",
    designerQuota: "8",
    reserveCount: "5",
    priorityGrades: "3, 2, 3",
    gradeBonus: "10",
    previouslyRejectedBonus: "10",
    disagreementThreshold: "20",
    inviteResponseDays: "3",
    lateAfterMinutes: "10",
    checkInBeforeMinutes: "15",
    checkInAfterMinutes: "15",
    attendancePercent: "70",
    teamCount: "8",
    programmersPerTeam: "2",
    designersPerTeam: "1",
  };

  it("form değerlerini sayıya çevirir, öncelikli sınıfları tekilleştirip sıralar", () => {
    const parsed = settingsSchema.parse(valid);
    expect(parsed.programmerQuota).toBe(16);
    expect(parsed.priorityGrades).toEqual([2, 3]);
  });

  it("takımlar için kontenjan yetmiyorsa reddeder", () => {
    const result = settingsSchema.safeParse({ ...valid, teamCount: "9" });
    expect(result.success).toBe(false);
    const tooManyDesigners = settingsSchema.safeParse({ ...valid, designersPerTeam: "2" });
    expect(tooManyDesigners.success).toBe(false);
  });

  it("geçersiz alan adını ve yüzdeyi reddeder", () => {
    expect(settingsSchema.safeParse({ ...valid, allowedEmailDomain: "ogr balikesir" }).success).toBe(false);
    expect(settingsSchema.safeParse({ ...valid, attendancePercent: "120" }).success).toBe(false);
    expect(settingsSchema.safeParse({ ...valid, lateAfterMinutes: "-1" }).success).toBe(false);
    expect(settingsSchema.safeParse({ ...valid, checkInAfterMinutes: "241" }).success).toBe(false);
  });
});

describe("tema", () => {
  it("WCAG kontrast oranını hesaplar", () => {
    expect(contrastRatio("#000000", "#FFFFFF")).toBeCloseTo(21, 0);
    expect(contrastRatio("#FFFFFF", "#FFFFFF")).toBeCloseTo(1, 5);
  });

  it("okunmayacak renklerde uyarı verir", () => {
    expect(themeContrastWarnings("#6D28D9", "#F59E0B")).toEqual([]);
    // Yazı rengi renge göre seçildiği için açık ya da koyu renkler okunur kalır.
    expect(themeContrastWarnings("#FDE68A", "#1F2937")).toEqual([]);
    // Orta tonlarda (ne beyaz ne koyu yazı 4,5:1 vermez) uyarı çıkar.
    expect(themeContrastWarnings("#808080", "#F59E0B")).toHaveLength(1);
    expect(themeContrastWarnings("#7F7F7F", "#7A7A7A")).toHaveLength(2);
    expect(readableTextOn("#E11D48")).toBe("#FFFFFF");
    expect(readableTextOn("#FACC15")).toBe("#111827");
    expect(readableTextOn("geçersiz")).toBe("#111827");
    // Arşiv rafındaki kitap sırtı renkleri (src/app/arsiv/page.tsx) seçilen yazı rengiyle AA kontrastı verir.
    for (const c of ["#5b4bd1", "#c2413a", "#1f7a74", "#e8b04a", "#3a6fd8", "#9b48b3", "#2f7a3c", "#ad532c"]) {
      expect(contrastRatio(c, readableTextOn(c))).toBeGreaterThanOrEqual(4.5);
    }
  });

  it("ana sayfa düzenini sıra numaralarından üretir; 0 gizler", () => {
    expect(layoutFromOrder({ faq: 1, hero: 2, sponsors: 0 })).toEqual(["faq", "hero"]);
    const form = new FormData();
    form.set("block_hero", "1");
    form.set("block_countdown", "2");
    form.set("block_faq", "0");
    expect(layoutFromForm(form)).toEqual(["hero", "countdown"]);
  });

  it("veritabanındaki bozuk düzeni güvenle okur", () => {
    expect(parseHomeLayout(["hero", "bilinmeyen", "hero", 5, "faq"])).toEqual(["hero", "faq"]);
    expect(parseHomeLayout(null).length).toBeGreaterThan(0);
  });

  it("bilinmeyen yazı tipinde varsayılana döner", () => {
    expect(fontStack("Comic Sans")).toBe(fontStack("Inter"));
  });
});

describe("tarih yardımcıları", () => {
  it("formdaki saati Türkiye saati olarak yorumlar ve geri çevirir", () => {
    const date = fromLocalInput("2027-03-01T10:00");
    expect(date?.toISOString()).toBe("2027-03-01T07:00:00.000Z");
    expect(toLocalInput(date!)).toBe("2027-03-01T10:00");
    expect(fromLocalInput("01.03.2027")).toBeNull();
  });

  it("etkinlik kopyalanırken tarihleri yıl farkı kadar kaydırır", () => {
    expect(addYears(d("2026-10-05T09:00:00Z"), 1).toISOString()).toBe("2027-10-05T09:00:00.000Z");
  });
});

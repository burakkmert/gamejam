import { describe, expect, it } from "vitest";
import { csvCell, toCsv } from "@/lib/csv";
import type { ApplicantScore } from "@/modules/applications/scoring/application-score";
import { DEFAULT_SCORING_CONFIG } from "@/modules/applications/scoring/types";
import {
  dictionaryFromSettings,
  inviteDeadline,
  parseWeightsForm,
  planSelection,
  requiresReason,
  reviewSchema,
  scoringConfigFromSettings,
  wasPreviouslyRejected,
  type PlanInput,
} from "@/modules/applications/selection";

function candidate(id: string, total: number, over: Partial<PlanInput> = {}): PlanInput {
  const base: ApplicantScore = {
    applicationId: id,
    category: "PROGRAMMER",
    reviewCount: 2,
    perReviewer: [],
    baseScore: total,
    bonus: 0,
    total,
    motivationAvg: 3,
    needsDiscussion: false,
    githubPending: false,
    submittedAt: new Date("2027-03-01T10:00:00Z"),
  };
  return { ...base, status: "SUBMITTED", ...over };
}

const quotas = { PROGRAMMER: { main: 2, reserve: 1 }, DESIGNER: { main: 1, reserve: 1 } };

describe("seçim planı", () => {
  it("kontenjan kadar kabul, yedek sayısı kadar yedek, kalanlara ret", () => {
    const plan = planSelection([candidate("a", 90), candidate("b", 80), candidate("c", 70), candidate("d", 60)], quotas);
    expect(plan.map((p) => [p.applicationId, p.decision, p.reserveRank])).toEqual([
      ["a", "ACCEPT", null],
      ["b", "ACCEPT", null],
      ["c", "RESERVE", 1],
      ["d", "REJECT", null],
    ]);
  });

  it("zaten kabul edilmiş ya da onaylamış adaylar kontenjandan düşülür", () => {
    const plan = planSelection(
      [candidate("eski", 50, { status: "CONFIRMED" }), candidate("a", 90), candidate("b", 80)],
      quotas,
    );
    expect(plan.find((p) => p.applicationId === "a")?.decision).toBe("ACCEPT");
    expect(plan.find((p) => p.applicationId === "b")?.decision).toBe("RESERVE");
    expect(plan.find((p) => p.applicationId === "eski")).toBeUndefined();
  });

  it("kategoriler birbirinden bağımsız sıralanır", () => {
    const plan = planSelection(
      [candidate("p", 50), candidate("t1", 95, { category: "DESIGNER" }), candidate("t2", 90, { category: "DESIGNER" })],
      quotas,
    );
    expect(plan.find((p) => p.applicationId === "p")?.decision).toBe("ACCEPT");
    expect(plan.find((p) => p.applicationId === "t1")?.decision).toBe("ACCEPT");
    expect(plan.find((p) => p.applicationId === "t2")?.decision).toBe("RESERVE");
  });

  it("puanlanmamış ve karar verilmiş (ret, süresi dolan) başvurulara dokunmaz", () => {
    const plan = planSelection(
      [candidate("yok", 0, { reviewCount: 0 }), candidate("ret", 99, { status: "REJECTED" }), candidate("exp", 99, { status: "EXPIRED" })],
      quotas,
    );
    expect(plan).toEqual([]);
  });

  it("eşitlikte motivasyon, sonra erken başvuru öne geçer", () => {
    const early = candidate("erken", 80, { submittedAt: new Date("2027-03-01T09:00:00Z") });
    const late = candidate("gec", 80, { submittedAt: new Date("2027-03-02T09:00:00Z") });
    const motivated = candidate("motive", 80, { motivationAvg: 5, submittedAt: new Date("2027-03-03T09:00:00Z") });
    const plan = planSelection([late, early, motivated], { ...quotas, PROGRAMMER: { main: 2, reserve: 0 } });
    expect(plan.filter((p) => p.decision === "ACCEPT").map((p) => p.applicationId)).toEqual(["motive", "erken"]);
  });

  it("sıralamadan farklı elle karar gerekçe ister", () => {
    expect(requiresReason("ACCEPT", "ACCEPT")).toBe(false);
    expect(requiresReason("ACCEPT", "REJECT")).toBe(true);
    expect(requiresReason("REJECT", undefined)).toBe(true);
  });
});

describe("önceki yıl reddi (kabul testi 03)", () => {
  const history = [
    { studentNumber: "111", year: 2025, status: "REJECTED" as const },
    { studentNumber: "222", year: 2025, status: "CONFIRMED" as const },
    { studentNumber: "333", year: 2027, status: "REJECTED" as const },
  ];
  it("öğrenci numarasıyla geçmiş etkinliklerde reddedilenleri bulur", () => {
    expect(wasPreviouslyRejected("111", 2027, history)).toBe(true);
    expect(wasPreviouslyRejected("222", 2027, history)).toBe(false);
  });
  it("aynı ya da sonraki yılın reddini saymaz", () => {
    expect(wasPreviouslyRejected("333", 2027, history)).toBe(false);
  });
});

describe("puanlama ayarları", () => {
  const settings = { priorityGrades: [2, 3], gradeBonus: 10, previouslyRejectedBonus: 10, disagreementThreshold: 20 };

  it("kayıtlı ağırlıkları kullanır, bozuksa varsayılana döner", () => {
    const custom = { ...DEFAULT_SCORING_CONFIG.weights, PROGRAMMER: { gpa: 20, github: 20, portfolio: 20, experience: 20, tech: 10, motivation: 10 } };
    expect(scoringConfigFromSettings({ ...settings, scoringWeights: custom }).weights.PROGRAMMER.gpa).toBe(20);
    const broken = { ...custom, PROGRAMMER: { ...custom.PROGRAMMER, gpa: 99 } };
    expect(scoringConfigFromSettings({ ...settings, scoringWeights: broken }).weights).toEqual(DEFAULT_SCORING_CONFIG.weights);
    expect(scoringConfigFromSettings({ ...settings, scoringWeights: "çöp" }).weights).toEqual(DEFAULT_SCORING_CONFIG.weights);
  });

  it("ağırlık toplamı 100 değilse formu reddeder", () => {
    const values: Record<string, string> = {};
    for (const cat of ["PROGRAMMER", "DESIGNER"])
      for (const [k, v] of Object.entries(DEFAULT_SCORING_CONFIG.weights.PROGRAMMER)) values[`${cat}_${k}`] = String(v);
    expect(parseWeightsForm((n) => values[n] ?? null).errors).toEqual({});
    values.DESIGNER_gpa = "16";
    expect(Object.keys(parseWeightsForm((n) => values[n] ?? null).errors)).toEqual(["DESIGNER_total"]);
  });

  it("kayıtlı oyun sözlüğünü okur", () => {
    expect(dictionaryFromSettings({ strong: ["unity"], weak: ["oyun"] }).strong).toEqual(["unity"]);
    expect(dictionaryFromSettings(null).strong.length).toBeGreaterThan(5);
  });
});

describe("organizatör puan formu", () => {
  const valid = { portfolio: "4", experience: "3", tech: "5", motivation: "2", githubOverride: "", githubOverrideReason: "", privateNote: "" };
  it("1–5 rubriği kabul eder, dışını reddeder", () => {
    expect(reviewSchema.parse(valid).githubOverride).toBeNull();
    expect(reviewSchema.safeParse({ ...valid, tech: "6" }).success).toBe(false);
  });
  it("GitHub puanı değiştirildiyse gerekçe ister", () => {
    expect(reviewSchema.safeParse({ ...valid, githubOverride: "80" }).success).toBe(false);
    expect(reviewSchema.safeParse({ ...valid, githubOverride: "80", githubOverrideReason: "Depolar özel, demo izlendi" }).success).toBe(true);
    expect(reviewSchema.safeParse({ ...valid, githubOverride: "150", githubOverrideReason: "uzun bir gerekçe" }).success).toBe(false);
  });
});

describe("davet ve dışa aktarma", () => {
  it("davet son tarihini ayardaki gün sayısıyla hesaplar", () => {
    expect(inviteDeadline(new Date("2027-03-01T10:00:00Z"), 3).toISOString()).toBe("2027-03-04T10:00:00.000Z");
  });

  it("CSV'de formül enjeksiyonunu ve ayraçları güvenli yazar", () => {
    expect(csvCell("=HYPERLINK(1)")).toBe("'=HYPERLINK(1)");
    expect(csvCell("Ali; Veli")).toBe('"Ali; Veli"');
    expect(csvCell('a "b"')).toBe('"a ""b"""');
    const csv = toCsv(["Ad"], [["Ayşe"]]);
    expect(csv.startsWith("\uFEFF")).toBe(true);
    expect(csv).toContain("Ayşe");
  });
});

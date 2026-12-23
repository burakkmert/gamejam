import { describe, expect, it } from "vitest";
import { classifyRepeat, repeatReport } from "@/modules/reports/rules";

const history = [
  { studentNumber: "100", year: 2025, status: "CONFIRMED" },
  { studentNumber: "100", year: 2026, status: "REJECTED" },
  { studentNumber: "200", year: 2025, status: "REJECTED" },
  { studentNumber: "300", year: 2026, status: "WITHDRAWN" },
  // Gelecek yılın başvurusu geçmiş sayılmaz.
  { studentNumber: "400", year: 2028, status: "CONFIRMED" },
];

describe("tekrar başvuru sınıfı", () => {
  it("önceki yıllara bakar; katılmış olmak reddedilmiş olmaktan önce gelir", () => {
    expect(classifyRepeat("100", 2027, history)).toBe("prevParticipated");
    expect(classifyRepeat("200", 2027, history)).toBe("prevRejected");
    expect(classifyRepeat("300", 2027, history)).toBe("prevOther");
    expect(classifyRepeat("400", 2027, history)).toBe("first");
    expect(classifyRepeat("999", 2027, history)).toBe("first");
  });

  it("aynı yılın başvurusu geçmiş sayılmaz", () => {
    expect(classifyRepeat("300", 2026, history)).toBe("first");
  });
});

describe("tekrar başvuru raporu", () => {
  it("grupları sayar, payı ve grup içi kabul oranını hesaplar", () => {
    const apps = [
      { studentNumber: "100", status: "CONFIRMED" },
      { studentNumber: "200", status: "ACCEPTED" },
      { studentNumber: "300", status: "REJECTED" },
      { studentNumber: "500", status: "DECLINED" },
      { studentNumber: "600", status: "REJECTED" },
      { studentNumber: "700", status: "SUBMITTED" },
    ];
    const r = repeatReport(apps, 2027, history);
    expect(r.total).toBe(6);
    expect(r.repeat).toBe(3);
    expect(r.repeatRate).toBe(0.5);
    const by = Object.fromEntries(r.rows.map((x) => [x.key, x]));
    expect(by.first).toMatchObject({ count: 3, percent: 50, accepted: 1 }); // 500 vazgeçti ama kabul edilmişti
    expect(by.first?.acceptanceRate).toBeCloseTo(1 / 3);
    expect(by.prevParticipated).toMatchObject({ count: 1, accepted: 1, acceptanceRate: 1 });
    expect(by.prevRejected).toMatchObject({ count: 1, accepted: 1, acceptanceRate: 1 });
    expect(by.prevOther).toMatchObject({ count: 1, accepted: 0, acceptanceRate: 0 });
  });

  it("gruplar her zaman aynı sırada gelir; boş grubun kabul oranı yoktur", () => {
    const r = repeatReport([{ studentNumber: "999", status: "SUBMITTED" }], 2027, history);
    expect(r.rows.map((x) => x.key)).toEqual(["first", "prevParticipated", "prevRejected", "prevOther"]);
    expect(r.rows[1]).toMatchObject({ count: 0, percent: 0, acceptanceRate: null });
  });

  it("başvuru yoksa oranlar boştur", () => {
    expect(repeatReport([], 2027, history)).toMatchObject({ total: 0, repeat: 0, repeatRate: null });
  });
});

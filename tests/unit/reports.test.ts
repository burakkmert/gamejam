import { describe, expect, it } from "vitest";
import { applicationFunnel, formatChange, formatPercent, hoursFromMinutes, ratio, toDistribution, withChange } from "@/modules/reports/rules";

describe("dağılımlar", () => {
  it("etiketler, yüzde hesaplar, sıfırları atar ve büyükten küçüğe sıralar", () => {
    const rows = toDistribution(
      [
        { key: "a", count: 1 },
        { key: "b", count: 3 },
        { key: "c", count: 0 },
      ],
      (k) => k.toUpperCase(),
    );
    expect(rows).toEqual([
      { key: "b", label: "B", count: 3, percent: 75 },
      { key: "a", label: "A", count: 1, percent: 25 },
    ]);
  });

  it("istenirse verilen sırayı korur (ör. sınıflar 1–4)", () => {
    const rows = toDistribution(
      [
        { key: "3", count: 5 },
        { key: "1", count: 9 },
      ],
      (k) => `${k}. sınıf`,
      { keepOrder: ["1", "2", "3", "4"] },
    );
    expect(rows.map((r) => r.key)).toEqual(["1", "3"]);
  });
});

describe("oranlar", () => {
  it("payda sıfırsa veri yok sayar", () => {
    expect(ratio(0, 0)).toBeNull();
    expect(ratio(1, 4)).toBe(0.25);
    expect(formatPercent(null)).toBe("—");
    expect(formatPercent(0.725)).toBe("%72,5");
  });

  it("dakikayı bir ondalıklı saate çevirir", () => {
    expect(hoursFromMinutes(90)).toBe(1.5);
    expect(hoursFromMinutes(100)).toBe(1.7);
  });
});

describe("başvuru akışı", () => {
  it("kabul ve onay oranlarını hesaplar", () => {
    const f = applicationFunnel({ SUBMITTED: 10, ACCEPTED: 4, CONFIRMED: 12, DECLINED: 2, EXPIRED: 2, RESERVE: 5, REJECTED: 15 });
    expect(f.total).toBe(50);
    expect(f.accepted).toBe(20);
    expect(f.confirmed).toBe(12);
    expect(f.acceptanceRate).toBe(0.4);
    expect(f.confirmationRate).toBe(0.6);
  });

  it("başvuru yoksa oranlar boştur", () => {
    expect(applicationFunnel({})).toMatchObject({ total: 0, acceptanceRate: null, confirmationRate: null });
  });
});

describe("yıllar arası karşılaştırma", () => {
  const row = (year: number, applications: number) => ({
    slug: `e${year}`,
    name: `Etkinlik ${year}`,
    year,
    applications,
    confirmed: 0,
    teams: 0,
    publishedGames: 0,
    trainingHours: 0,
    expense: 0,
  });

  it("yıla göre sıralar ve bir önceki yıla göre değişimi verir", () => {
    const rows = withChange([row(2027, 150), row(2025, 80), row(2026, 120)]);
    expect(rows.map((r) => r.year)).toEqual([2025, 2026, 2027]);
    expect(rows[0].change.applications).toBeNull();
    expect(rows[1].change.applications).toBe(0.5);
    expect(rows[2].change.applications).toBe(0.25);
  });

  it("önceki değer sıfırsa değişim hesaplanmaz", () => {
    const rows = withChange([row(2025, 0), row(2026, 40)]);
    expect(rows[1].change.applications).toBeNull();
  });

  it("henüz verisi olmayan (başlamamış) etkinlik düşüş gibi görünmez", () => {
    const rows = withChange([row(2026, 120), row(2027, 0)]);
    expect(rows[1].change.applications).toBeNull();
  });

  it("değişimi işaretli yazar", () => {
    expect(formatChange(0.124)).toBe("+%12");
    expect(formatChange(-0.05)).toBe("−%5");
    expect(formatChange(0)).toBe("%0");
    expect(formatChange(null)).toBe("—");
  });
});

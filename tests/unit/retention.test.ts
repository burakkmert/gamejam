import { describe, expect, it } from "vitest";
import { cutoff, eventEndedAt, personalDataExpired, RETENTION_DAYS } from "@/modules/retention/rules";

const DAY = 86_400_000;
const now = new Date("2027-06-01T12:00:00Z");
const daysAgo = (d: number) => new Date(now.getTime() - d * DAY);

describe("veri saklama kuralları", () => {
  it("etkinliğin bitişi en geç biten aşamadır", () => {
    expect(eventEndedAt([{ endsAt: daysAgo(300) }, { endsAt: daysAgo(200) }])).toEqual(daysAgo(200));
    expect(eventEndedAt([])).toBeNull();
  });

  it("kişisel veri ancak etkinlik bittikten 180 gün sonra silinir", () => {
    expect(RETENTION_DAYS.applicationPersonalData).toBe(180);
    expect(personalDataExpired([{ endsAt: daysAgo(181) }], now)).toBe(true);
    expect(personalDataExpired([{ endsAt: daysAgo(179) }], now)).toBe(false);
    // Bir aşaması hâlâ sürüyorsa (ör. sonuçlar) etkinlik bitmemiştir.
    expect(personalDataExpired([{ endsAt: daysAgo(400) }, { endsAt: daysAgo(10) }], now)).toBe(false);
    // Aşaması tanımlanmamış etkinlikte hiçbir şey silinmez.
    expect(personalDataExpired([], now)).toBe(false);
  });

  it("kesim tarihi gün olarak geriye sayılır", () => {
    expect(cutoff(now, 30)).toEqual(daysAgo(30));
  });
});

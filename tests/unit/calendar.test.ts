import { describe, expect, it } from "vitest";
import { escapeIcsText, foldIcsLine, icsDate, localDayKey, localTime, monthGrid, monthsSpanned, toIcs } from "@/modules/trainings/calendar";

describe("Türkiye saatine göre gün", () => {
  it("UTC gece yarısını geçen oturum ertesi güne düşer", () => {
    // 22:30 UTC = 01:30 Türkiye saati, bir sonraki gün.
    expect(localDayKey(new Date("2027-03-07T22:30:00Z"))).toBe("2027-03-08");
    expect(localTime(new Date("2027-03-07T22:30:00Z"))).toBe("01:30");
    expect(localDayKey(new Date("2027-03-07T20:59:00Z"))).toBe("2027-03-07");
  });
});

describe("aylık ızgara", () => {
  it("haftalar Pazartesi başlar; komşu ay günleri işaretlenir", () => {
    const grid = monthGrid(2027, 2); // Şubat 2027: 1'i Pazartesi, 28 gün.
    expect(grid).toHaveLength(4);
    expect(grid[0]![0]).toEqual({ key: "2027-02-01", day: 1, inMonth: true });
    expect(grid[3]![6]).toEqual({ key: "2027-02-28", day: 28, inMonth: true });
  });

  it("ay ortasında başlayan ayda önceki ayın günleri başta yer alır", () => {
    const grid = monthGrid(2027, 3); // Mart 2027: 1'i Pazartesi değil, 31 gün.
    const flat = grid.flat();
    expect(flat.every((d, i) => i === 0 || new Date(d.key).getTime() - new Date(flat[i - 1]!.key).getTime() === 86_400_000)).toBe(true);
    expect(flat.filter((d) => d.inMonth)).toHaveLength(31);
    expect(new Date(`${flat[0]!.key}T00:00:00Z`).getUTCDay()).toBe(1); // Pazartesi
    expect(flat.length % 7).toBe(0);
  });

  it("artık yılın şubatı 29 gündür", () => {
    expect(monthGrid(2028, 2).flat().filter((d) => d.inMonth)).toHaveLength(29);
  });
});

describe("oturumların yayıldığı aylar", () => {
  it("yıl sınırını geçer ve aradaki boş ayları da içerir", () => {
    const months = monthsSpanned([new Date("2027-01-10T10:00:00Z"), new Date("2026-11-20T10:00:00Z")]);
    expect(months.map((m) => m.key)).toEqual(["2026-11", "2026-12", "2027-01"]);
  });
  it("oturum yoksa boştur", () => {
    expect(monthsSpanned([])).toEqual([]);
  });
});

describe("iCalendar", () => {
  it("metindeki özel karakterleri kaçışlar", () => {
    expect(escapeIcsText("Unity; 2D, giriş\\temel\nikinci satır")).toBe("Unity\\; 2D\\, giriş\\\\temel\\nikinci satır");
  });

  it("uzun satırı 75 baytta katlar ve çok baytlı harfleri bölmez", () => {
    const line = `SUMMARY:${"çğış".repeat(30)}`;
    const folded = foldIcsLine(line);
    const parts = folded.split("\r\n");
    expect(parts.length).toBeGreaterThan(1);
    for (const p of parts) expect(new TextEncoder().encode(p).length).toBeLessThanOrEqual(75);
    expect(parts.slice(1).every((p) => p.startsWith(" "))).toBe(true);
    expect(parts.map((p, i) => (i === 0 ? p : p.slice(1))).join("")).toBe(line);
  });

  it("UTC zaman damgası üretir", () => {
    expect(icsDate(new Date("2027-03-08T07:00:00.000Z"))).toBe("20270308T070000Z");
  });

  it("geçerli takvim dosyası üretir: CRLF, sabit UID, alanlar", () => {
    const ics = toIcs({
      calendarName: "Kamp 2027 · Eğitim programı",
      host: "gamejam.balikesir.edu.tr",
      now: new Date("2027-03-01T00:00:00Z"),
      sessions: [
        {
          id: "s1",
          title: "Unity'ye giriş",
          description: "Kurulum, sahne",
          location: "Lab 1",
          startsAt: new Date("2027-03-08T07:00:00Z"),
          endsAt: new Date("2027-03-08T09:00:00Z"),
          updatedAt: new Date("2027-02-20T10:00:00Z"),
          url: "https://gamejam.balikesir.edu.tr/etkinlik/kamp/program/s1",
        },
      ],
    });
    expect(ics.startsWith("BEGIN:VCALENDAR\r\nVERSION:2.0\r\n")).toBe(true);
    expect(ics.endsWith("END:VCALENDAR\r\n")).toBe(true);
    expect(ics).not.toMatch(/[^\r]\n/);
    expect(ics).toContain("UID:egitim-s1@gamejam.balikesir.edu.tr");
    expect(ics).toContain("DTSTART:20270308T070000Z\r\nDTEND:20270308T090000Z");
    expect(ics).toContain("LOCATION:Lab 1");
    expect(ics).toContain("DESCRIPTION:Kurulum\\, sahne\\n\\nhttps://");
    expect(ics.match(/BEGIN:VEVENT/g)).toHaveLength(1);
  });
});

import { describe, expect, it } from "vitest";
import { devlogSchema, effectiveDeadline, extendDeadlineSchema, isThemeRevealed, jamThemeSchema, themeForViewer, ticketSchema } from "@/modules/jam/rules";

const revealAt = new Date("2027-03-20T09:00:00Z");
const theme = { title: "Döngüler", description: "Gizli açıklama", revealAt };

describe("tema açıklanması (kabul testi 11)", () => {
  it("açıklanma zamanından önce katılımcıya başlık ve açıklama dönmez", () => {
    const view = themeForViewer(theme, new Date("2027-03-20T08:59:59Z"), false);
    expect(view).toEqual({ revealed: false, revealAt, title: null, description: null });
    expect(JSON.stringify(view)).not.toContain("Döngüler");
    expect(JSON.stringify(view)).not.toContain("Gizli açıklama");
  });

  it("organizatör önceden görür", () => {
    expect(themeForViewer(theme, new Date("2027-03-19T00:00:00Z"), true)).toMatchObject({ revealed: false, title: "Döngüler" });
  });

  it("zamanı gelince herkes görür (tam açıklanma anı dahil)", () => {
    expect(isThemeRevealed(theme, revealAt)).toBe(true);
    expect(themeForViewer(theme, revealAt, false)).toMatchObject({ revealed: true, title: "Döngüler" });
  });

  it("tema yoksa null döner", () => {
    expect(themeForViewer(null, new Date(), true)).toBeNull();
  });
});

describe("teslim süresi", () => {
  const end = new Date("2027-03-22T18:00:00Z");
  it("uzatma yoksa yarışma bitişi geçerlidir", () => {
    expect(effectiveDeadline(end, null)).toEqual(end);
  });
  it("uzatma varsa uzatılmış tarih geçerlidir, geriye alınamaz", () => {
    const later = new Date("2027-03-22T20:00:00Z");
    expect(effectiveDeadline(end, later)).toEqual(later);
    expect(effectiveDeadline(end, new Date("2027-03-22T12:00:00Z"))).toEqual(end);
  });
  it("uzatma gerekçe ister", () => {
    expect(extendDeadlineSchema.safeParse({ deadline: "2027-03-22T21:00", reason: "kısa" }).success).toBe(false);
    expect(extendDeadlineSchema.safeParse({ deadline: "2027-03-22T21:00", reason: "Elektrik kesintisi yaşandı" }).success).toBe(true);
    expect(extendDeadlineSchema.safeParse({ deadline: "yarın", reason: "Elektrik kesintisi yaşandı" }).success).toBe(false);
  });
});

describe("form doğrulama", () => {
  it("tema başlığı ve açıklanma zamanı zorunlu", () => {
    expect(jamThemeSchema.safeParse({ title: "Döngüler", revealAt: "2027-03-20T12:00" }).data?.revealAt).toEqual(new Date("2027-03-20T09:00:00Z"));
    expect(jamThemeSchema.safeParse({ title: "", revealAt: "2027-03-20T12:00" }).success).toBe(false);
    expect(jamThemeSchema.safeParse({ title: "Döngüler", revealAt: "" }).success).toBe(false);
  });
  it("devlog ve destek talebi boş gönderilemez", () => {
    expect(devlogSchema.safeParse({ title: "Gün 1", body: "kısa" }).success).toBe(false);
    expect(ticketSchema.safeParse({ title: "Yardım", body: "Çarpışma algılama çalışmıyor." }).success).toBe(true);
  });
});

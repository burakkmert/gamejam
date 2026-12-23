import { describe, expect, it } from "vitest";
import { countdownTarget, phaseStatusText, pickFeatured } from "@/modules/events/featured";
import type { PhaseRange } from "@/modules/events/phases";

const d = (s: string) => new Date(s);

const spring: PhaseRange[] = [
  { type: "APPLICATION", startsAt: d("2027-03-01T09:00:00Z"), endsAt: d("2027-03-15T21:00:00Z") },
  { type: "TRAINING", startsAt: d("2027-03-20T09:00:00Z"), endsAt: d("2027-04-10T21:00:00Z") },
  { type: "COMPETITION", startsAt: d("2027-04-11T09:00:00Z"), endsAt: d("2027-04-13T21:00:00Z") },
  { type: "RESULTS", startsAt: d("2027-04-15T09:00:00Z"), endsAt: d("2027-04-15T21:00:00Z") },
];

const autumn: PhaseRange[] = [
  { type: "APPLICATION", startsAt: d("2027-09-01T09:00:00Z"), endsAt: d("2027-09-10T21:00:00Z") },
  { type: "COMPETITION", startsAt: d("2027-10-01T09:00:00Z"), endsAt: d("2027-10-03T21:00:00Z") },
];

const ev = (slug: string, phases: PhaseRange[], createdAt = "2026-01-01T00:00:00Z") => ({
  slug,
  phases,
  createdAt: d(createdAt),
});

describe("pickFeatured", () => {
  it("boş listede null döner", () => {
    expect(pickFeatured([], d("2027-03-05T00:00:00Z"))).toBeNull();
  });

  it("aşaması açık olan etkinliği, daha yakın başlayan etkinliğe tercih eder", () => {
    const events = [ev("guz", autumn), ev("bahar", spring)];
    expect(pickFeatured(events, d("2027-03-05T00:00:00Z"))?.slug).toBe("bahar");
  });

  it("başvurusu açık etkinliği, yarışması süren etkinliğe tercih eder", () => {
    const jam: PhaseRange[] = [{ type: "COMPETITION", startsAt: d("2027-03-04T00:00:00Z"), endsAt: d("2027-03-06T00:00:00Z") }];
    const events = [ev("jam", jam), ev("bahar", spring)];
    expect(pickFeatured(events, d("2027-03-05T00:00:00Z"))?.slug).toBe("bahar");
  });

  it("iki etkinlik de açıksa aşaması önce biteni seçer", () => {
    const early: PhaseRange[] = [{ type: "APPLICATION", startsAt: d("2027-03-01T00:00:00Z"), endsAt: d("2027-03-07T00:00:00Z") }];
    const events = [ev("bahar", spring), ev("erken", early)];
    expect(pickFeatured(events, d("2027-03-05T00:00:00Z"))?.slug).toBe("erken");
  });

  it("hiçbiri açık değilse ilk başlayacak olanı seçer", () => {
    const events = [ev("guz", autumn), ev("bahar", spring)];
    expect(pickFeatured(events, d("2027-02-01T00:00:00Z"))?.slug).toBe("bahar");
    expect(pickFeatured(events, d("2027-05-01T00:00:00Z"))?.slug).toBe("guz");
  });

  it("takvimi bitmiş etkinliklerde en son oluşturulanı seçer", () => {
    const events = [ev("eski", spring, "2025-01-01T00:00:00Z"), ev("yeni", spring, "2026-06-01T00:00:00Z")];
    expect(pickFeatured(events, d("2028-01-01T00:00:00Z"))?.slug).toBe("yeni");
  });
});

describe("countdownTarget", () => {
  it("açık aşamanın bitişini hedefler", () => {
    const t = countdownTarget(spring, d("2027-03-05T00:00:00Z"));
    expect(t).toEqual({ label: "Başvurular kapanıyor", at: spring[0].endsAt, phase: "APPLICATION" });
  });

  it("aşamalar arasındaki boşlukta sıradaki başlangıcı hedefler", () => {
    const t = countdownTarget(spring, d("2027-03-17T00:00:00Z"));
    expect(t?.label).toBe("Eğitim kampı başlıyor");
    expect(t?.at).toEqual(spring[1].startsAt);
  });

  it("takvim bittiyse null döner", () => {
    expect(countdownTarget(spring, d("2027-05-01T00:00:00Z"))).toBeNull();
  });
});

describe("phaseStatusText", () => {
  it("açık, sıradaki ve bitmiş durumları ayırır", () => {
    expect(phaseStatusText(spring, d("2027-04-12T00:00:00Z"))).toBe("Şu an: Yarışma (Game Jam)");
    expect(phaseStatusText(spring, d("2027-02-01T00:00:00Z"))).toBe("Sıradaki: Başvuru");
    expect(phaseStatusText(spring, d("2027-06-01T00:00:00Z"))).toBe("Etkinlik tamamlandı");
  });
});

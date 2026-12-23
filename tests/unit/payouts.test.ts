import { describe, expect, it } from "vitest";
import { authorizeResource, type EventActor } from "@/lib/authz/permissions";
import { NotFoundError } from "@/lib/errors";
import {
  adjustmentSchema,
  canTransition,
  effectiveAmount,
  isEditable,
  payoutAmount,
  rateCardSchema,
  resolveRate,
  type RateCardLike,
} from "@/modules/payouts/rules";

const t = (n: number) => new Date(Date.UTC(2027, 0, 1, 0, n));
const card = (over: Partial<RateCardLike>): RateCardLike => ({
  role: "INSTRUCTOR",
  userId: null,
  sessionId: null,
  hourlyRate: 100,
  createdAt: t(0),
  ...over,
});
const target = { role: "INSTRUCTOR" as const, userId: "u1", sessionId: "s1" };

describe("tarife çözümleme", () => {
  it("rolün genel tarifesini kullanır, tarife yoksa null döner", () => {
    expect(resolveRate([card({ hourlyRate: 750 })], target)).toBe(750);
    expect(resolveRate([], target)).toBeNull();
  });

  it("eğitmen ve yardımcı eğitmen tarifeleri birbirinden bağımsızdır", () => {
    const cards = [card({ hourlyRate: 750 }), card({ role: "ASSISTANT", hourlyRate: 400 })];
    expect(resolveRate(cards, target)).toBe(750);
    expect(resolveRate(cards, { ...target, role: "ASSISTANT" })).toBe(400);
  });

  it("öncelik: kişi + oturum > oturum > kişi > genel", () => {
    const cards = [
      card({ hourlyRate: 100 }),
      card({ userId: "u1", hourlyRate: 200 }),
      card({ sessionId: "s1", hourlyRate: 300 }),
      card({ userId: "u1", sessionId: "s1", hourlyRate: 400 }),
    ];
    expect(resolveRate(cards, target)).toBe(400);
    expect(resolveRate(cards.slice(0, 3), target)).toBe(300);
    expect(resolveRate(cards.slice(0, 2), target)).toBe(200);
    expect(resolveRate(cards, { ...target, userId: "u2", sessionId: "s2" })).toBe(100);
  });

  it("aynı düzeyde en son eklenen tarife geçerlidir", () => {
    expect(resolveRate([card({ hourlyRate: 700, createdAt: t(1) }), card({ hourlyRate: 800, createdAt: t(5) })], target)).toBe(800);
  });
});

describe("hakediş tutarı (kabul testi 16)", () => {
  it("süre × saatlik ücret, kuruşa yuvarlanır", () => {
    expect(payoutAmount(180, 750)).toBe(2250);
    expect(payoutAmount(150, 400)).toBe(1000);
    expect(payoutAmount(50, 333.33)).toBe(277.78);
  });

  it("onay anında kopyalanan tarife sonradan değişse de tutar aynı kalır", () => {
    const cards = [card({ hourlyRate: 750, createdAt: t(0) })];
    const approvedAmount = payoutAmount(180, resolveRate(cards, target)!);
    cards.push(card({ hourlyRate: 900, createdAt: t(10) }));
    expect(approvedAmount).toBe(2250);
    expect(payoutAmount(180, resolveRate(cards, target)!)).toBe(2700); // yalnızca yeni onaylar etkilenir
  });

  it("düzeltmeler ayrı kayıt olarak toplama eklenir", () => {
    expect(effectiveAmount(2250, [])).toBe(2250);
    expect(effectiveAmount(2250, [{ amountDelta: -375 }, { amountDelta: 100.5 }])).toBe(1975.5);
    expect(effectiveAmount(null, [])).toBe(0);
  });
});

describe("hakediş durumları (kabul testi 17)", () => {
  it("yalnızca onay bekleyen hakediş düzenlenebilir", () => {
    expect(isEditable("PENDING")).toBe(true);
    expect(isEditable("APPROVED")).toBe(false);
    expect(isEditable("PAID")).toBe(false);
  });

  it("geçişler yalnızca ileri yönlüdür", () => {
    expect(canTransition("PENDING", "APPROVED")).toBe(true);
    expect(canTransition("APPROVED", "PAID")).toBe(true);
    expect(canTransition("APPROVED", "PENDING")).toBe(false);
    expect(canTransition("PAID", "APPROVED")).toBe(false);
    expect(canTransition("PENDING", "PAID")).toBe(false);
  });

  it("düzeltme gerekçesiz ya da sıfır tutarla eklenemez", () => {
    expect(adjustmentSchema.safeParse({ amountDelta: "-150,50", reason: "Oturum 15 dk erken bitti" }).data).toEqual({
      amountDelta: -150.5,
      reason: "Oturum 15 dk erken bitti",
    });
    expect(adjustmentSchema.safeParse({ amountDelta: "100", reason: "kısa" }).success).toBe(false);
    expect(adjustmentSchema.safeParse({ amountDelta: "0", reason: "Yeterince uzun bir gerekçe" }).success).toBe(false);
    expect(adjustmentSchema.safeParse({ amountDelta: "abc", reason: "Yeterince uzun bir gerekçe" }).success).toBe(false);
  });

  it("tarife sıfır ya da negatif olamaz, virgüllü ondalık kabul edilir", () => {
    expect(rateCardSchema.safeParse({ role: "INSTRUCTOR", hourlyRate: "0" }).success).toBe(false);
    expect(rateCardSchema.safeParse({ role: "INSTRUCTOR", hourlyRate: "-5" }).success).toBe(false);
    expect(rateCardSchema.safeParse({ role: "ASSISTANT", hourlyRate: "412,5" }).data?.hourlyRate).toBe(412.5);
  });
});

describe("eğitmen yalnızca kendi hakedişini görür (kabul testi 18)", () => {
  const actor = (roles: EventActor["roles"], userId = "egitmen1"): EventActor => ({
    userId,
    isSystemAdmin: false,
    eventId: "e1",
    eventStatus: "PUBLISHED",
    roles,
  });
  const rule = { ownPermission: "payouts.view.own", anyPermission: "reports.view" } as const;

  it("kendi hakedişini görür", () => {
    expect(() => authorizeResource(actor(["INSTRUCTOR"]), { ownerIds: ["egitmen1"] }, rule)).not.toThrow();
  });

  it("başka eğitmenin hakedişi için 404 alır", () => {
    expect(() => authorizeResource(actor(["INSTRUCTOR"]), { ownerIds: ["egitmen2"] }, rule)).toThrow(NotFoundError);
    expect(() => authorizeResource(actor(["ASSISTANT_INSTRUCTOR"]), { ownerIds: ["egitmen2"] }, rule)).toThrow(NotFoundError);
  });

  it("katılımcı ve jüri hakediş göremez, organizatör hepsini görür", () => {
    expect(() => authorizeResource(actor(["PARTICIPANT"], "egitmen1"), { ownerIds: ["egitmen1"] }, rule)).toThrow(NotFoundError);
    expect(() => authorizeResource(actor(["JURY"]), { ownerIds: ["egitmen2"] }, rule)).toThrow(NotFoundError);
    expect(() => authorizeResource(actor(["ORGANIZER"], "org"), { ownerIds: ["egitmen2"] }, rule)).not.toThrow();
  });

  it("arşivlenmiş etkinlikte de eğitmen kendi hakedişini görebilir", () => {
    const archived = { ...actor(["INSTRUCTOR"]), eventStatus: "ARCHIVED" as const };
    expect(() => authorizeResource(archived, { ownerIds: ["egitmen1"] }, rule)).not.toThrow();
  });
});

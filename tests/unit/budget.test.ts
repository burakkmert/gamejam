import { describe, expect, it } from "vitest";
import {
  AUTO_CATEGORIES,
  availableQuantity,
  budgetItemSchema,
  canSetQuantity,
  completedAtFor,
  costReport,
  equipmentSchema,
  isOverdue,
  mealCost,
  organizerTaskSchema,
  suggestedHeadcount,
} from "@/modules/budget/rules";

describe("maliyet raporu", () => {
  const base = { items: [], sponsors: [], catering: [], approvedPayouts: [], equipment: [] } as const;

  it("onaylı hakedişleri, ikram planını ve ekipman alımını otomatik gider sayar", () => {
    const r = costReport({
      ...base,
      approvedPayouts: [1500, 750.5],
      catering: [
        { headcount: 40, unitCost: 120 },
        { headcount: 40, unitCost: 35.5 },
      ],
      equipment: [
        { quantity: 10, unitCost: 250 },
        { quantity: 5, unitCost: null }, // ödünç alınmış: maliyet yok
      ],
    });
    const byCategory = Object.fromEntries(r.expense.map((l) => [l.category, l.amount]));
    expect(byCategory[AUTO_CATEGORIES.payouts]).toBe(2250.5);
    expect(byCategory[AUTO_CATEGORIES.catering]).toBe(6220);
    expect(byCategory[AUTO_CATEGORIES.equipment]).toBe(2500);
    expect(r.totalExpense).toBe(10970.5);
    expect(r.expense.every((l) => l.automatic)).toBe(true);
  });

  it("nakdi sponsorluk gelir sayılır, ayni sponsorluk yalnızca listelenir", () => {
    const r = costReport({
      ...base,
      sponsors: [
        { name: "A Teknoloji", contribution: "CASH", amount: 20000, inKindNote: "" },
        { name: "B Donanım", contribution: "IN_KIND", amount: 15000, inKindNote: "20 ekran" },
      ],
    });
    expect(r.totalIncome).toBe(20000);
    expect(r.inKind).toEqual([{ name: "B Donanım", value: 15000, note: "20 ekran" }]);
  });

  it("elle girilen kalemleri kategoriye göre toplar ve net bakiyeyi kuruş hatasız hesaplar", () => {
    const r = costReport({
      ...base,
      items: [
        { kind: "INCOME", category: "Fakülte desteği", amount: 0.1 },
        { kind: "INCOME", category: "Fakülte desteği", amount: 0.2 },
        { kind: "EXPENSE", category: "Ödül", amount: 0.3 },
      ],
    });
    expect(r.income).toEqual([{ category: "Fakülte desteği", amount: 0.3, automatic: false }]);
    expect(r.totalIncome).toBe(0.3);
    expect(r.net).toBe(0);
  });

  it("gider gelirden fazlaysa net negatiftir (bütçe açığı)", () => {
    const r = costReport({ ...base, items: [{ kind: "INCOME", category: "Bağış", amount: 100 }], approvedPayouts: [250] });
    expect(r.net).toBe(-150);
  });

  it("sıfır tutarlı otomatik kalemleri rapora koymaz", () => {
    const r = costReport({ ...base, equipment: [{ quantity: 3, unitCost: null }] });
    expect(r.expense).toEqual([]);
    expect(r.totalExpense).toBe(0);
  });
});

describe("ikram", () => {
  it("öğün maliyetini kuruşa yuvarlar", () => {
    expect(mealCost(3, 33.33)).toBe(99.99);
    expect(mealCost(40, 120)).toBe(4800);
  });

  it("önerilen kişi sayısı katılımcı + ekiptir", () => {
    expect(suggestedHeadcount(36, 8)).toBe(44);
    expect(suggestedHeadcount(-1, 2)).toBe(2);
  });
});

describe("envanter", () => {
  const assignments = [
    { quantity: 3, returnedAt: null },
    { quantity: 2, returnedAt: new Date("2027-04-01") },
    { quantity: 4, returnedAt: null },
  ];

  it("iade edilmemiş tahsisleri boştaki adetten düşer", () => {
    expect(availableQuantity(10, assignments)).toBe(3);
  });

  it("envanter adedi açık tahsislerin altına düşürülemez", () => {
    expect(canSetQuantity(7, assignments)).toBe(true);
    expect(canSetQuantity(6, assignments)).toBe(false);
  });
});

describe("organizatör görevleri", () => {
  const now = new Date("2027-03-10T12:00:00Z");

  it("tamamlanınca zaman yazılır, önceki zaman korunur, geri açılınca silinir", () => {
    expect(completedAtFor("DONE", null, now)).toEqual(now);
    const earlier = new Date("2027-03-01T00:00:00Z");
    expect(completedAtFor("DONE", earlier, now)).toEqual(earlier);
    expect(completedAtFor("IN_PROGRESS", earlier, now)).toBeNull();
  });

  it("son tarihi geçmiş ama bitmemiş görev gecikmiştir", () => {
    const due = new Date("2027-03-09T00:00:00Z");
    expect(isOverdue({ status: "TODO", dueAt: due }, now)).toBe(true);
    expect(isOverdue({ status: "DONE", dueAt: due }, now)).toBe(false);
    expect(isOverdue({ status: "TODO", dueAt: null }, now)).toBe(false);
  });
});

describe("form şemaları", () => {
  it("tutarda virgülü ondalık ayracı sayar ve sıfırı reddeder", () => {
    const ok = budgetItemSchema.safeParse({ kind: "EXPENSE", category: "Ödül", description: "Birincilik", amount: "1250,50", occurredOn: "2027-04-13" });
    expect(ok.success && ok.data.amount).toBe(1250.5);
    expect(ok.success && ok.data.occurredOn.toISOString()).toBe("2027-04-13T00:00:00.000Z");
    const dot = budgetItemSchema.safeParse({ kind: "EXPENSE", category: "Ödül", description: "x", amount: "12.50", occurredOn: "2027-04-13" });
    expect(dot.success && dot.data.amount).toBe(12.5);
    const zero = budgetItemSchema.safeParse({ kind: "EXPENSE", category: "Ödül", description: "x", amount: "0", occurredOn: "2027-04-13" });
    expect(zero.success).toBe(false);
    const neg = budgetItemSchema.safeParse({ kind: "EXPENSE", category: "Ödül", description: "x", amount: "-5", occurredOn: "2027-04-13" });
    expect(neg.success).toBe(false);
  });

  it("ekipmanda birim maliyet boş bırakılabilir (ödünç ekipman)", () => {
    const r = equipmentSchema.safeParse({ name: "Wacom tablet", quantity: "4", unitCost: "" });
    expect(r.success && r.data.unitCost).toBeNull();
    expect(equipmentSchema.safeParse({ name: "x", quantity: "0", unitCost: "" }).success).toBe(false);
  });

  it("görevde sorumlu ve tarih isteğe bağlıdır", () => {
    const r = organizerTaskSchema.safeParse({ title: "Salonu ayırt", assigneeId: "", dueAt: "" });
    expect(r.success && r.data).toMatchObject({ assigneeId: null, dueAt: null });
  });
});

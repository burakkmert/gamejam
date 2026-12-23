// Bütçe, envanter, ikram ve organizatör görevlerinin saf kuralları (veritabanı yok; birim testli).
//
// Maliyet raporu iki kaynaktan beslenir:
// 1. Elle girilen bütçe kalemleri (BudgetItem).
// 2. Başka modüllerden anlık hesaplanan kalemler: onaylı hakedişler, ikram planı, etkinlik için
//    satın alınan ekipman ve nakdi sponsorluklar. Bunlar BudgetItem'a kopyalanmaz; böylece hakediş
//    düzeltildiğinde ya da ikram planı değiştiğinde rapor kendiliğinden güncel kalır, çift sayım olmaz.
//
// Para hesapları kuruş (tam sayı) üzerinden yapılır; kayan nokta yuvarlama hatası birikmez.

import { z } from "zod";
import type { BudgetKind, MealType, OrganizerTaskStatus, SponsorContribution } from "@/generated/prisma/client";

/* ---------------- Etiketler ---------------- */

export const BUDGET_KIND_LABELS: Record<BudgetKind, string> = {
  INCOME: "Gelir",
  EXPENSE: "Gider",
};

export const CONTRIBUTION_LABELS: Record<SponsorContribution, string> = {
  CASH: "Nakdi",
  IN_KIND: "Ayni",
};

export const MEAL_LABELS: Record<MealType, string> = {
  BREAKFAST: "Kahvaltı",
  LUNCH: "Öğle yemeği",
  DINNER: "Akşam yemeği",
  SNACK: "Ara ikram",
};

export const MEAL_ORDER: readonly MealType[] = ["BREAKFAST", "LUNCH", "SNACK", "DINNER"];

export const TASK_STATUS_LABELS: Record<OrganizerTaskStatus, string> = {
  TODO: "Yapılacak",
  IN_PROGRESS: "Yapılıyor",
  DONE: "Tamamlandı",
};

/** Elle girilen kalemler için önerilen kategoriler (serbest metin de girilebilir). */
export const BUDGET_CATEGORIES: Record<BudgetKind, readonly string[]> = {
  INCOME: ["Fakülte desteği", "Kayıt ücreti", "Bağış", "Diğer gelir"],
  EXPENSE: ["Ödül", "Basılı materyal", "Salon ve teknik", "Ulaşım ve konaklama", "Tanıtım", "Diğer gider"],
};

/** Otomatik hesaplanan kalemlerin rapordaki kategori adları. */
export const AUTO_CATEGORIES = {
  payouts: "Eğitmen hakedişleri (onaylı)",
  catering: "İkram planı",
  equipment: "Ekipman alımı",
  sponsors: "Sponsorluk (nakdi)",
} as const;

/* ---------------- Para ---------------- */

export const toCents = (value: number) => Math.round(value * 100);
export const fromCents = (cents: number) => cents / 100;

/* ---------------- İkram ---------------- */

/** Bir öğünün maliyeti: kişi sayısı × birim maliyet (TL, kuruşa yuvarlı). */
export function mealCost(headcount: number, unitCost: number): number {
  return fromCents(headcount * toCents(unitCost));
}

/**
 * İkram planı için önerilen kişi sayısı: onaylı katılımcılar + etkinlikte görevli ekip.
 * Sayı yalnızca öneridir; organizatör elle değiştirebilir.
 */
export function suggestedHeadcount(confirmedParticipants: number, staff: number): number {
  return Math.max(0, confirmedParticipants) + Math.max(0, staff);
}

/* ---------------- Envanter ---------------- */

export interface AssignmentLike {
  quantity: number;
  returnedAt: Date | null;
}

/** Envanterde şu an boşta duran adet (iade edilmemiş tahsisler düşülür). */
export function availableQuantity(total: number, assignments: readonly AssignmentLike[]): number {
  const out = assignments.filter((a) => a.returnedAt === null).reduce((s, a) => s + a.quantity, 0);
  return total - out;
}

/** Envanter adedi, açık tahsislerin altına düşürülemez. */
export function canSetQuantity(newTotal: number, assignments: readonly AssignmentLike[]): boolean {
  return availableQuantity(newTotal, assignments) >= 0;
}

/* ---------------- Görevler ---------------- */

/** Görev tamamlandığında tamamlanma zamanı yazılır, geri açılırsa silinir. */
export function completedAtFor(status: OrganizerTaskStatus, previous: Date | null, now: Date): Date | null {
  if (status !== "DONE") return null;
  return previous ?? now;
}

/** Son tarihi geçmiş ve tamamlanmamış görev. */
export function isOverdue(task: { status: OrganizerTaskStatus; dueAt: Date | null }, now: Date): boolean {
  return task.status !== "DONE" && task.dueAt !== null && task.dueAt < now;
}

/* ---------------- Maliyet raporu ---------------- */

export interface CostReportInput {
  items: readonly { kind: BudgetKind; category: string; amount: number }[];
  sponsors: readonly { name: string; contribution: SponsorContribution; amount: number | null; inKindNote: string }[];
  catering: readonly { headcount: number; unitCost: number }[];
  /** Onaylı ve ödenmiş hakedişlerin düzeltmeler dahil toplamları. */
  approvedPayouts: readonly number[];
  equipment: readonly { quantity: number; unitCost: number | null }[];
}

export interface CostLine {
  category: string;
  amount: number;
  /** true: başka bir modülden anlık hesaplandı (elle değiştirilemez). */
  automatic: boolean;
}

export interface CostReport {
  income: CostLine[];
  expense: CostLine[];
  totalIncome: number;
  totalExpense: number;
  /** Gelir − gider. Negatifse bütçe açığı vardır. */
  net: number;
  inKind: { name: string; value: number | null; note: string }[];
}

function addLine(map: Map<string, { cents: number; automatic: boolean }>, category: string, cents: number, automatic: boolean) {
  if (cents === 0) return;
  const entry = map.get(category) ?? { cents: 0, automatic };
  entry.cents += cents;
  map.set(category, entry);
}

function toLines(map: Map<string, { cents: number; automatic: boolean }>): CostLine[] {
  return [...map.entries()]
    .map(([category, v]) => ({ category, amount: fromCents(v.cents), automatic: v.automatic }))
    .sort((a, b) => Number(b.automatic) - Number(a.automatic) || b.amount - a.amount || a.category.localeCompare(b.category, "tr"));
}

export function costReport(input: CostReportInput): CostReport {
  const income = new Map<string, { cents: number; automatic: boolean }>();
  const expense = new Map<string, { cents: number; automatic: boolean }>();

  for (const item of input.items) {
    addLine(item.kind === "INCOME" ? income : expense, item.category.trim() || "Diğer", toCents(item.amount), false);
  }

  addLine(
    income,
    AUTO_CATEGORIES.sponsors,
    input.sponsors.filter((s) => s.contribution === "CASH").reduce((sum, s) => sum + toCents(s.amount ?? 0), 0),
    true,
  );
  addLine(expense, AUTO_CATEGORIES.payouts, input.approvedPayouts.reduce((sum, p) => sum + toCents(p), 0), true);
  addLine(expense, AUTO_CATEGORIES.catering, input.catering.reduce((sum, m) => sum + m.headcount * toCents(m.unitCost), 0), true);
  addLine(
    expense,
    AUTO_CATEGORIES.equipment,
    input.equipment.reduce((sum, e) => sum + (e.unitCost === null ? 0 : e.quantity * toCents(e.unitCost)), 0),
    true,
  );

  const incomeLines = toLines(income);
  const expenseLines = toLines(expense);
  const totalIncome = fromCents(incomeLines.reduce((s, l) => s + toCents(l.amount), 0));
  const totalExpense = fromCents(expenseLines.reduce((s, l) => s + toCents(l.amount), 0));
  return {
    income: incomeLines,
    expense: expenseLines,
    totalIncome,
    totalExpense,
    net: fromCents(toCents(totalIncome) - toCents(totalExpense)),
    inKind: input.sponsors
      .filter((s) => s.contribution === "IN_KIND")
      .map((s) => ({ name: s.name, value: s.amount, note: s.inKindNote })),
  };
}

/* ---------------- Form şemaları ---------------- */

// Hakediş formlarıyla aynı: virgül de nokta da ondalık ayracı sayılır ("12,50" = "12.50").
const money = (label: string) =>
  z
    .string()
    .trim()
    .transform((v) => Number(v.replace(",", ".")))
    .pipe(
      z
        .number({ error: `${label} bir sayı olmalı.` })
        .refine(Number.isFinite, `${label} bir sayı olmalı.`)
        .refine((n) => n >= 0, `${label} negatif olamaz.`)
        .refine((n) => n <= 100_000_000, `${label} çok büyük.`),
    )
    .transform((n) => Math.round(n * 100) / 100);

const optionalMoney = (label: string) =>
  z
    .string()
    .trim()
    .transform((v) => (v === "" ? null : v))
    .pipe(money(label).nullable());

const isoDate = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Geçerli bir tarih seçin.")
  .transform((v) => new Date(`${v}T00:00:00.000Z`));

export const budgetItemSchema = z.object({
  kind: z.enum(["INCOME", "EXPENSE"], { error: "Gelir ya da gider seçin." }),
  category: z.string().trim().min(1, "Kategori girin.").max(80),
  description: z.string().trim().min(1, "Açıklama girin.").max(300),
  amount: money("Tutar").refine((n) => n > 0, "Tutar sıfırdan büyük olmalı."),
  occurredOn: isoDate,
});

export const sponsorFinanceSchema = z.object({
  contribution: z.enum(["CASH", "IN_KIND"]),
  amount: optionalMoney("Tutar"),
  inKindNote: z.string().trim().max(300).default(""),
});

export const equipmentSchema = z.object({
  name: z.string().trim().min(1, "Ekipman adı girin.").max(120),
  category: z.string().trim().max(60).default(""),
  quantity: z.coerce.number({ error: "Adet bir sayı olmalı." }).int("Adet tam sayı olmalı.").min(1, "Adet en az 1 olmalı.").max(10_000),
  unitCost: optionalMoney("Birim maliyet"),
  serialNumbers: z.string().trim().max(2000).default(""),
  note: z.string().trim().max(300).default(""),
});

export const assignmentSchema = z.object({
  itemId: z.string().min(1, "Ekipman seçin."),
  teamId: z.string().min(1, "Takım seçin."),
  quantity: z.coerce.number({ error: "Adet bir sayı olmalı." }).int().min(1, "Adet en az 1 olmalı."),
  note: z.string().trim().max(300).default(""),
});

export const cateringSchema = z.object({
  day: isoDate,
  meal: z.enum(["BREAKFAST", "LUNCH", "DINNER", "SNACK"], { error: "Öğün seçin." }),
  headcount: z.coerce.number({ error: "Kişi sayısı bir sayı olmalı." }).int().min(1, "Kişi sayısı en az 1 olmalı.").max(5000),
  unitCost: money("Kişi başı maliyet"),
  supplier: z.string().trim().max(120).default(""),
  note: z.string().trim().max(300).default(""),
});

export const organizerTaskSchema = z.object({
  title: z.string().trim().min(1, "Görev başlığı girin.").max(160),
  description: z.string().trim().max(2000).default(""),
  assigneeId: z
    .string()
    .transform((v) => (v === "" ? null : v))
    .nullable()
    .default(null),
  dueAt: z
    .string()
    .trim()
    .transform((v) => (v === "" ? null : v))
    .pipe(isoDate.nullable())
    .default(null),
});

export const taskStatusSchema = z.object({
  status: z.enum(["TODO", "IN_PROGRESS", "DONE"]),
});

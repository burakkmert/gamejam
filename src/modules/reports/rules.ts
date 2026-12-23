// İstatistik panelinin saf hesapları (veritabanı yok; birim testli).
// Gruplama veritabanında (groupBy) yapılır; burada sayılar etiketlenir, oranlar ve değişimler hesaplanır.

export interface DistributionRow {
  key: string;
  label: string;
  count: number;
  /** 0–100 arası, bir ondalık. */
  percent: number;
}

/** Grup sayımlarını etiketli ve yüzdeli satırlara çevirir; sıfırları atar, büyükten küçüğe sıralar. */
export function toDistribution(
  groups: readonly { key: string; count: number }[],
  labelOf: (key: string) => string,
  options: { keepOrder?: readonly string[] } = {},
): DistributionRow[] {
  const total = groups.reduce((s, g) => s + g.count, 0);
  const rows = groups
    .filter((g) => g.count > 0)
    .map((g) => ({ key: g.key, label: labelOf(g.key), count: g.count, percent: total ? Math.round((g.count / total) * 1000) / 10 : 0 }));
  const order = options.keepOrder;
  if (order) return rows.sort((a, b) => order.indexOf(a.key) - order.indexOf(b.key));
  return rows.sort((a, b) => b.count - a.count || a.label.localeCompare(b.label, "tr"));
}

/** Oran (0–1). Payda sıfırsa null: "veri yok" ile "%0" karışmasın. */
export function ratio(part: number, whole: number): number | null {
  return whole > 0 ? part / whole : null;
}

/** "%72,5" ya da veri yoksa "—". */
export function formatPercent(value: number | null, digits = 1): string {
  if (value === null) return "—";
  return `%${(value * 100).toLocaleString("tr-TR", { minimumFractionDigits: 0, maximumFractionDigits: digits })}`;
}

export function hoursFromMinutes(minutes: number): number {
  return Math.round((minutes / 60) * 10) / 10;
}

/**
 * Başvuru akışının sayıları. "Kabul edilen" katılımı onaylayanları da kapsar;
 * kabul oranı karar verilmiş başvurular üzerinden değil, bütün başvurular üzerinden hesaplanır.
 */
export function applicationFunnel(byStatus: Readonly<Record<string, number>>) {
  const get = (k: string) => byStatus[k] ?? 0;
  const total = Object.values(byStatus).reduce((s, n) => s + n, 0);
  const accepted = get("ACCEPTED") + get("CONFIRMED") + get("DECLINED") + get("EXPIRED");
  const confirmed = get("CONFIRMED");
  return {
    total,
    accepted,
    confirmed,
    reserve: get("RESERVE"),
    acceptanceRate: ratio(accepted, total),
    /** Kabul edilenlerin ne kadarı katılımı onayladı. */
    confirmationRate: ratio(confirmed, accepted),
  };
}

export interface YearRow {
  slug: string;
  name: string;
  year: number;
  applications: number;
  confirmed: number;
  teams: number;
  publishedGames: number;
  trainingHours: number;
  /** Toplam gider (TL). */
  expense: number;
}

/**
 * Yıllara göre sıralı karşılaştırma ve bir önceki etkinliğe göre değişim (oran).
 * İlk satırda, önceki değer sıfırsa ya da bu etkinlikte henüz veri yoksa (değer sıfır) null:
 * başlamamış bir etkinlik "%100 düşüş" gibi görünmesin.
 */
export function withChange(rows: readonly YearRow[]) {
  const sorted = [...rows].sort((a, b) => a.year - b.year || a.name.localeCompare(b.name, "tr"));
  return sorted.map((row, i) => {
    const prev = sorted[i - 1];
    const change = (key: "applications" | "confirmed" | "teams" | "publishedGames") =>
      prev && prev[key] > 0 && row[key] > 0 ? (row[key] - prev[key]) / prev[key] : null;
    return {
      ...row,
      change: {
        applications: change("applications"),
        confirmed: change("confirmed"),
        teams: change("teams"),
        publishedGames: change("publishedGames"),
      },
    };
  });
}

/** "+%12" / "−%5" / "—" */
export function formatChange(value: number | null): string {
  if (value === null) return "—";
  const pct = Math.round(value * 100);
  if (pct === 0) return "%0";
  return `${pct > 0 ? "+" : "−"}%${Math.abs(pct)}`;
}

/* ---------- Tekrar başvuru raporu ---------- */

export type RepeatClass = "first" | "prevParticipated" | "prevRejected" | "prevOther";

export const REPEAT_CLASS_LABELS: Record<RepeatClass, string> = {
  first: "İlk kez başvuran",
  prevParticipated: "Daha önce katılmış",
  prevRejected: "Daha önce reddedilmiş",
  prevOther: "Daha önce başvurmuş (diğer)",
};

const REPEAT_ORDER: RepeatClass[] = ["first", "prevParticipated", "prevRejected", "prevOther"];

/** Kabul sayılan durumlar: applicationFunnel ile aynı tanım (sonradan vazgeçen ya da süresi dolan da kabul edilmişti). */
const ACCEPTED_STATUSES = new Set(["ACCEPTED", "CONFIRMED", "DECLINED", "EXPIRED"]);

interface HistoryRow {
  studentNumber: string;
  year: number;
  status: string;
}

/**
 * Öğrencinin bu etkinlikten ÖNCEKİ yıllardaki başvurularına göre sınıfı. Öncelik sırası:
 * daha önce katılmış (onaylamış) > daha önce reddedilmiş > başka bir sonuçla başvurmuş.
 */
export function classifyRepeat(studentNumber: string, year: number, history: readonly HistoryRow[]): RepeatClass {
  const prior = history.filter((h) => h.studentNumber === studentNumber && h.year < year);
  if (prior.length === 0) return "first";
  if (prior.some((h) => h.status === "CONFIRMED")) return "prevParticipated";
  if (prior.some((h) => h.status === "REJECTED")) return "prevRejected";
  return "prevOther";
}

export interface RepeatRow {
  key: RepeatClass;
  label: string;
  count: number;
  /** Bütün başvurular içindeki payı, yüzde (bir ondalık). */
  percent: number;
  accepted: number;
  /** Bu gruptaki başvuruların kabul oranı (0–1); grup boşsa null. */
  acceptanceRate: number | null;
}

/** Bu etkinliğin başvurularını önceki yıllara göre gruplar; her grubun büyüklüğü ve kabul oranı. */
export function repeatReport(applications: readonly { studentNumber: string; status: string }[], year: number, history: readonly HistoryRow[]) {
  const counts = new Map<RepeatClass, { count: number; accepted: number }>(REPEAT_ORDER.map((k) => [k, { count: 0, accepted: 0 }]));
  for (const a of applications) {
    const c = counts.get(classifyRepeat(a.studentNumber, year, history))!;
    c.count += 1;
    if (ACCEPTED_STATUSES.has(a.status)) c.accepted += 1;
  }
  const total = applications.length;
  const rows: RepeatRow[] = REPEAT_ORDER.map((key) => {
    const c = counts.get(key)!;
    return {
      key,
      label: REPEAT_CLASS_LABELS[key],
      count: c.count,
      percent: total ? Math.round((c.count / total) * 1000) / 10 : 0,
      accepted: c.accepted,
      acceptanceRate: ratio(c.accepted, c.count),
    };
  });
  const repeat = total - counts.get("first")!.count;
  return { rows, total, repeat, repeatRate: ratio(repeat, total) };
}

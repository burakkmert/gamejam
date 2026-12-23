// İstatistik panelinin CSV ve PDF çıktıları için ortak hazırlık.
// Yetkisi olmayan ya da var olmayan etkinlik için null (404) döner.

import { getEventActor } from "@/lib/authz/server";
import { can } from "@/lib/authz/permissions";
import { getEventBySlug } from "@/modules/events/queries";
import { formatMinutes, formatMoney } from "@/modules/payouts/rules";
import { formatChange, formatPercent } from "@/modules/reports/rules";
import { loadEventStats, loadYearComparison } from "@/modules/reports/service";

export async function loadStatsFor(slug: string) {
  const event = await getEventBySlug(slug);
  if (!event) return null;
  try {
    const actor = await getEventActor(event.id);
    if (!can(actor, "reports.view")) return null;
    const [stats, years] = await Promise.all([loadEventStats(actor), loadYearComparison(actor)]);
    return { event, stats, years };
  } catch {
    return null;
  }
}

type Loaded = NonNullable<Awaited<ReturnType<typeof loadStatsFor>>>;

/** Hem CSV hem PDF aynı bölümleri ve satırları kullanır; iki çıktı birbirinden ayrışmaz. */
export function statsSections({ stats, years }: Loaded) {
  const { applications: a, attendance: at, jam, payouts, budget } = stats;
  const dist = (rows: { label: string; count: number; percent: number }[]) => rows.map((r) => [r.label, r.count, `%${r.percent.toLocaleString("tr-TR")}`]);
  return [
    {
      heading: "Özet",
      columns: ["Gösterge", "Değer"],
      rows: [
        ["Başvuru", a.total],
        ["Kabul oranı", formatPercent(a.acceptanceRate)],
        ["Onaylı katılımcı", a.confirmed],
        ["Yedek", a.reserve],
        ["Ortalama devam", formatPercent(at.averageRate)],
        ["Sertifika eşiğini karşılayan", `${at.meetingThreshold} / ${at.participants}`],
        ["Eğitim saati", at.trainingHours.toLocaleString("tr-TR")],
        ["Teslim oranı", formatPercent(jam.submissionRate)],
        ["Jüri ilerlemesi", formatPercent(jam.juryProgress)],
        ["Onaylı hakediş", formatMoney(payouts.approvedTotal)],
        ["Onaylı eğitim süresi", formatMinutes(payouts.approvedMinutes)],
        ["Toplam gelir", formatMoney(budget.totalIncome)],
        ["Toplam gider", formatMoney(budget.totalExpense)],
        ["Net", formatMoney(budget.net)],
      ] as (string | number)[][],
    },
    { heading: "Başvurular: duruma göre", columns: ["Durum", "Sayı", "Pay"], rows: dist(a.byStatus) },
    { heading: "Başvurular: fakülteye göre", columns: ["Fakülte", "Sayı", "Pay"], rows: dist(a.byFaculty) },
    { heading: "Başvurular: sınıfa göre", columns: ["Sınıf", "Sayı", "Pay"], rows: dist(a.byGrade) },
    { heading: "Başvurular: alana göre", columns: ["Alan", "Sayı", "Pay"], rows: dist(a.byCategory) },
    {
      heading: "Tekrar başvurular",
      columns: ["Grup", "Başvuru", "Pay", "Kabul", "Kabul oranı"],
      rows: a.repeat.rows.map((r) => [r.label, r.count, `%${r.percent.toLocaleString("tr-TR")}`, r.accepted, formatPercent(r.acceptanceRate)]),
    },
    {
      heading: "Oturumlara göre devam",
      columns: ["Oturum", "Katılan", "Sayılan", "Oran"],
      rows: at.perSession.map((s) => [s.label, s.attended, s.counted, formatPercent(s.rate)]),
    },
    { heading: "Oyunların durumu", columns: ["Durum", "Sayı", "Pay"], rows: dist(jam.byStatus) },
    {
      heading: "Yıllar arası karşılaştırma",
      columns: ["Etkinlik", "Yıl", "Başvuru", "Değişim", "Onaylı", "Takım", "Yayınlanan oyun", "Eğitim saati", "Gider"],
      rows: years.map((y) => [
        y.name,
        y.year,
        y.applications,
        formatChange(y.change.applications),
        y.confirmed,
        y.teams,
        y.publishedGames,
        y.trainingHours.toLocaleString("tr-TR"),
        formatMoney(y.expense),
      ]),
    },
  ];
}

// İstatistik panelinin PDF çıktısı (CSV ile aynı bölümler).

import { NextResponse } from "next/server";
import { renderReportPdf } from "@/lib/pdf-report";
import { formatPercent } from "@/modules/reports/rules";
import { notFoundResponse } from "../../butce/report-data";
import { loadStatsFor, statsSections } from "../stats-data";

export async function GET(_request: Request, context: RouteContext<"/yonetim/etkinlikler/[slug]/istatistik/pdf">) {
  const { slug } = await context.params;
  const data = await loadStatsFor(slug);
  if (!data) return notFoundResponse();
  const { applications: a, attendance: at, jam } = data.stats;

  const bytes = await renderReportPdf({
    title: "İstatistik Raporu",
    subtitle: data.event.name,
    generatedAt: new Date(),
    summary: [
      { label: "Başvuru", value: String(a.total) },
      { label: "Onaylı katılımcı", value: String(a.confirmed) },
      { label: "Kabul oranı", value: formatPercent(a.acceptanceRate) },
      { label: "Ortalama devam", value: formatPercent(at.averageRate) },
      { label: "Teslim oranı", value: formatPercent(jam.submissionRate) },
      { label: "Jüri ilerlemesi", value: formatPercent(jam.juryProgress) },
    ],
    tables: statsSections(data).map((s) => ({
      heading: s.heading,
      columns: s.columns.map((label, i) => ({ label, align: i > 0 ? ("right" as const) : undefined, weight: i === 0 ? 2.4 : 1 })),
      rows: s.rows,
    })),
  });
  return new NextResponse(Buffer.from(bytes), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="istatistik-${slug}.pdf"`,
      "Cache-Control": "private, no-store",
    },
  });
}

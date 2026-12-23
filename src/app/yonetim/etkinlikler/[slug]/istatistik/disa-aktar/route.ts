// İstatistik panelinin CSV çıktısı: her bölüm bir başlık satırıyla ayrılır (Excel ile açılır).

import { NextResponse } from "next/server";
import { toCsv } from "@/lib/csv";
import { notFoundResponse } from "../../butce/report-data";
import { loadStatsFor, statsSections } from "../stats-data";

export async function GET(_request: Request, context: RouteContext<"/yonetim/etkinlikler/[slug]/istatistik/disa-aktar">) {
  const { slug } = await context.params;
  const data = await loadStatsFor(slug);
  if (!data) return notFoundResponse();

  const rows: (string | number)[][] = [];
  for (const section of statsSections(data)) {
    rows.push([`# ${section.heading}`]);
    rows.push(section.columns);
    rows.push(...section.rows);
    rows.push([]);
  }
  const csv = toCsv([`${data.event.name} — istatistikler`], rows);
  return new NextResponse(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="istatistik-${slug}.csv"`,
      "Cache-Control": "private, no-store",
    },
  });
}

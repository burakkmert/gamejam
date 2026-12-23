// Maliyet raporunun PDF çıktısı.

import { NextResponse } from "next/server";
import { renderReportPdf } from "@/lib/pdf-report";
import { formatMoney } from "@/modules/payouts/rules";
import { loadReportFor, notFoundResponse } from "../report-data";

export async function GET(_request: Request, context: RouteContext<"/yonetim/etkinlikler/[slug]/butce/pdf">) {
  const { slug } = await context.params;
  const data = await loadReportFor(slug);
  if (!data) return notFoundResponse();
  const { event, report } = data;

  const lines = (rows: typeof report.income) => rows.map((l) => [l.category, l.automatic ? "Otomatik" : "Elle", formatMoney(l.amount)]);
  const columns = [{ label: "Kalem", weight: 3 }, { label: "Kaynak" }, { label: "Tutar", align: "right" as const, weight: 1.4 }];

  const bytes = await renderReportPdf({
    title: "Maliyet Raporu",
    subtitle: event.name,
    generatedAt: new Date(),
    summary: [
      { label: "Toplam gelir", value: formatMoney(report.totalIncome) },
      { label: "Toplam gider", value: formatMoney(report.totalExpense) },
      { label: report.net < 0 ? "Bütçe açığı" : "Kalan bütçe", value: formatMoney(report.net) },
    ],
    tables: [
      { heading: "Gelirler", columns, rows: lines(report.income), footer: ["Toplam", "", formatMoney(report.totalIncome)] },
      {
        heading: "Giderler",
        note: "Hakedişler, ikram planı ve ekipman alımı rapor anında hesaplanmıştır.",
        columns,
        rows: lines(report.expense),
        footer: ["Toplam", "", formatMoney(report.totalExpense)],
      },
      ...(report.inKind.length > 0
        ? [
            {
              heading: "Ayni sponsorluklar",
              note: "Nakit akışına girmez; tahmini değerleriyle bilgi için listelenir.",
              columns: [{ label: "Sponsor", weight: 2 }, { label: "Açıklama", weight: 3 }, { label: "Tahmini değer", align: "right" as const, weight: 1.4 }],
              rows: report.inKind.map((s) => [s.name, s.note, s.value === null ? "—" : formatMoney(s.value)]),
            },
          ]
        : []),
    ],
  });

  return new NextResponse(Buffer.from(bytes), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="maliyet-raporu-${slug}.pdf"`,
      "Cache-Control": "private, no-store",
    },
  });
}

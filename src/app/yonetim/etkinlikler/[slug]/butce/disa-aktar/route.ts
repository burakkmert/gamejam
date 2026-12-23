// Maliyet raporunun CSV olarak dışa aktarılması (Excel ile açılır).

import { NextResponse } from "next/server";
import { toCsv } from "@/lib/csv";
import { csvMoney, loadReportFor, notFoundResponse } from "../report-data";

export async function GET(_request: Request, context: RouteContext<"/yonetim/etkinlikler/[slug]/butce/disa-aktar">) {
  const { slug } = await context.params;
  const data = await loadReportFor(slug);
  if (!data) return notFoundResponse();
  const { report } = data;

  const rows: (string | number)[][] = [
    ...report.income.map((l) => ["Gelir", l.category, l.automatic ? "Otomatik" : "Elle", csvMoney(l.amount)]),
    ["Gelir", "TOPLAM", "", csvMoney(report.totalIncome)],
    ...report.expense.map((l) => ["Gider", l.category, l.automatic ? "Otomatik" : "Elle", csvMoney(l.amount)]),
    ["Gider", "TOPLAM", "", csvMoney(report.totalExpense)],
    ["Net", report.net < 0 ? "Bütçe açığı" : "Kalan bütçe", "", csvMoney(report.net)],
    ...report.inKind.map((s) => ["Ayni sponsorluk", s.name, s.note, s.value === null ? "" : csvMoney(s.value)]),
  ];
  const csv = toCsv(["Tür", "Kalem", "Kaynak", "Tutar (TL)"], rows);
  return new NextResponse(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="maliyet-raporu-${slug}.csv"`,
      "Cache-Control": "private, no-store",
    },
  });
}

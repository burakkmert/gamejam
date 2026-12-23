// Başvuruların puanlarıyla birlikte CSV olarak dışa aktarılması (Excel ile açılır).

import { NextResponse } from "next/server";
import { requireEventPermission } from "@/lib/authz/server";
import { toCsv } from "@/lib/csv";
import { APPLICATION_STATUS_LABELS } from "@/modules/applications/eligibility";
import { loadEvaluation } from "@/modules/applications/evaluation";
import { CATEGORY_LABELS } from "@/modules/applications/labels";
import { getEventBySlug } from "@/modules/events/queries";

export async function GET(_request: Request, context: RouteContext<"/yonetim/etkinlikler/[slug]/basvurular/disa-aktar">) {
  const { slug } = await context.params;
  const event = await getEventBySlug(slug);
  if (!event) return NextResponse.json({ error: { code: "NOT_FOUND", message: "Etkinlik bulunamadı." } }, { status: 404 });
  try {
    await requireEventPermission(event.id, "applications.view");
  } catch {
    return NextResponse.json({ error: { code: "NOT_FOUND", message: "Etkinlik bulunamadı." } }, { status: 404 });
  }

  const { rows } = await loadEvaluation(event.id);
  const csv = toCsv(
    ["Ad soyad", "Öğrenci no", "Kategori", "Fakülte", "Bölüm", "Sınıf", "Ortalama", "Puan", "Bonus", "Toplam", "Puanlayan", "Tartışılacak", "Önceki ret", "Durum", "Yedek sırası", "Karar gerekçesi"],
    rows
      .sort((a, b) => b.score.total - a.score.total)
      .map((r) => [
        r.application.fullName,
        r.application.studentNumber,
        CATEGORY_LABELS[r.application.category],
        r.application.faculty.name,
        r.application.department.name,
        r.application.grade,
        Number(r.application.gpa).toFixed(2).replace(".", ","),
        r.score.baseScore.toFixed(1).replace(".", ","),
        r.score.bonus,
        r.score.total.toFixed(1).replace(".", ","),
        r.score.reviewCount,
        r.score.needsDiscussion ? "Evet" : "Hayır",
        r.previouslyRejected ? "Evet" : "Hayır",
        APPLICATION_STATUS_LABELS[r.application.status],
        r.application.selectionRank ?? "",
        r.application.decisionReason ?? "",
      ]),
  );

  return new NextResponse(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="basvurular-${slug}.csv"`,
      "Cache-Control": "private, no-store",
    },
  });
}

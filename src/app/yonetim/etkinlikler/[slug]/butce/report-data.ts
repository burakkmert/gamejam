// Maliyet raporunun CSV ve PDF çıktıları için ortak hazırlık: yetki kontrolü ve veri.
// Yetkisi olmayan ya da var olmayan etkinlik için 404 döner (etkinliğin varlığı sızdırılmaz).

import { NextResponse } from "next/server";
import { getEventActor } from "@/lib/authz/server";
import { can } from "@/lib/authz/permissions";
import { loadCostReport } from "@/modules/budget/service";
import { getEventBySlug } from "@/modules/events/queries";

export const notFoundResponse = () =>
  NextResponse.json({ error: { code: "NOT_FOUND", message: "Etkinlik bulunamadı." } }, { status: 404 });

export async function loadReportFor(slug: string) {
  const event = await getEventBySlug(slug);
  if (!event) return null;
  try {
    const actor = await getEventActor(event.id);
    if (!can(actor, "reports.view")) return null;
    return { event, report: await loadCostReport(actor) };
  } catch {
    return null;
  }
}

/** CSV için virgüllü ondalık (Excel Türkçe ayarlarıyla doğru açılır). */
export const csvMoney = (n: number) => n.toFixed(2).replace(".", ",");

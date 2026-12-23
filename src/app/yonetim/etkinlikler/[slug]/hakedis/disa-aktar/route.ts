// Hakedişlerin CSV olarak dışa aktarılması (Excel ile açılır).

import { NextResponse } from "next/server";
import { getEventActor } from "@/lib/authz/server";
import { can, type EventActor } from "@/lib/authz/permissions";
import { toCsv } from "@/lib/csv";
import { getEventBySlug } from "@/modules/events/queries";
import { PAYOUT_STATUS_LABELS, STAFF_ROLE_LABELS } from "@/modules/payouts/rules";
import { listPayouts } from "@/modules/payouts/service";

const notFound = () => NextResponse.json({ error: { code: "NOT_FOUND", message: "Etkinlik bulunamadı." } }, { status: 404 });
const money = (n: number | null) => (n === null ? "" : n.toFixed(2).replace(".", ","));

export async function GET(_request: Request, context: RouteContext<"/yonetim/etkinlikler/[slug]/hakedis/disa-aktar">) {
  const { slug } = await context.params;
  const event = await getEventBySlug(slug);
  if (!event) return notFound();
  let actor: EventActor;
  try {
    actor = await getEventActor(event.id);
  } catch {
    return notFound();
  }
  if (!can(actor, "reports.view")) return notFound();

  const rows = await listPayouts(actor);
  const csv = toCsv(
    ["Eğitmen", "Rol", "Oturum", "Tarih", "Süre (dk)", "Saatlik ücret", "Tutar", "Düzeltme", "Toplam", "Durum", "Ödeme notu"],
    rows.map((r) => [
      r.user.name,
      STAFF_ROLE_LABELS[r.role],
      r.session.title,
      r.session.startsAt.toISOString().slice(0, 10),
      r.minutes,
      money(r.hourlyRateNumber),
      money(r.amountNumber),
      money(r.adjustments.reduce((s, a) => s + Number(a.amountDelta), 0)),
      money(r.status === "PENDING" ? null : r.total),
      PAYOUT_STATUS_LABELS[r.status],
      r.paymentNote,
    ]),
  );
  return new NextResponse(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="hakedisler-${slug}.csv"`,
      "Cache-Control": "private, no-store",
    },
  });
}

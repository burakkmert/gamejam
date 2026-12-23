// Tek hakediş (JSON). Eğitmen yalnızca kendi hakedişini görebilir; başkasınınkine
// istek atılırsa 403 yerine 404 döner, kaydın varlığı bile sızmaz (kabul testi 18).

import { NextResponse } from "next/server";
import { getCurrentSession } from "@/lib/auth/server";
import { getEventActor } from "@/lib/authz/server";
import { AppError, toHttpError } from "@/lib/errors";
import { getEventBySlug } from "@/modules/events/queries";
import { getPayoutFor } from "@/modules/payouts/service";

export async function GET(_request: Request, context: RouteContext<"/api/etkinlik/[slug]/hakedisler/[id]">) {
  const { slug, id } = await context.params;
  try {
    if (!(await getCurrentSession())) {
      return NextResponse.json({ error: { code: "UNAUTHORIZED", message: "Giriş yapmalısınız." } }, { status: 401 });
    }
    const event = await getEventBySlug(slug);
    if (!event) return NextResponse.json({ error: { code: "NOT_FOUND", message: "Kayıt bulunamadı." } }, { status: 404 });
    const actor = await getEventActor(event.id);
    const payout = await getPayoutFor(actor, id);
    return NextResponse.json({ payout }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (err) {
    if (err instanceof AppError) {
      const { status, body } = toHttpError(err);
      return NextResponse.json(body, { status });
    }
    throw err;
  }
}

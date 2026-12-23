// Jam teması (JSON). Açıklanma zamanından önce başlık ve açıklama hiçbir şekilde dönmez;
// yalnızca temayı yöneten organizatör görebilir (kabul testi 11). Karar sunucu saatine göre verilir.

import { NextResponse } from "next/server";
import { getCurrentSession } from "@/lib/auth/server";
import { getEventActor } from "@/lib/authz/server";
import { AppError, toHttpError } from "@/lib/errors";
import { getEventBySlug } from "@/modules/events/queries";
import { themeFor } from "@/modules/jam/service";

const headers = { "Cache-Control": "private, no-store" };

export async function GET(_request: Request, context: RouteContext<"/api/etkinlik/[slug]/tema">) {
  const { slug } = await context.params;
  try {
    if (!(await getCurrentSession())) {
      return NextResponse.json({ error: { code: "UNAUTHORIZED", message: "Giriş yapmalısınız." } }, { status: 401 });
    }
    const event = await getEventBySlug(slug);
    if (!event) return NextResponse.json({ error: { code: "NOT_FOUND", message: "Kayıt bulunamadı." } }, { status: 404 });
    const actor = await getEventActor(event.id);
    const theme = await themeFor(event.id, actor);
    return NextResponse.json({ theme, serverTime: new Date().toISOString() }, { headers });
  } catch (err) {
    if (err instanceof AppError) {
      const { status, body } = toHttpError(err);
      return NextResponse.json(body, { status, headers });
    }
    throw err;
  }
}

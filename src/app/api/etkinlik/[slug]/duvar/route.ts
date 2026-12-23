// Canlı paylaşım duvarının veri kaynağı. Görüntüleyenin görebildiği en yeni gönderiler.

import { NextResponse } from "next/server";
import { getEventBySlug } from "@/modules/events/queries";
import { mediaViewer, wallFeed } from "@/modules/gallery/service";

export async function GET(_request: Request, context: RouteContext<"/api/etkinlik/[slug]/duvar">) {
  const { slug } = await context.params;
  const event = await getEventBySlug(slug);
  if (!event || event.status === "DRAFT") return NextResponse.json({ error: { code: "NOT_FOUND", message: "Bulunamadı." } }, { status: 404 });
  const posts = await wallFeed(event.id, await mediaViewer(event.id));
  return NextResponse.json({ posts }, { headers: { "Cache-Control": "private, no-store" } });
}

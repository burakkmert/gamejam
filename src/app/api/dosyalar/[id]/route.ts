// Dosya indirme adresi. Erişim kontrolü burada yapılır; izin varsa depolamadaki dosyaya
// 5 dakika geçerli imzalı bir bağlantıyla yönlendirilir (kabul testi 06).
// İzin yoksa 403 yerine 404 döner: başkasına ait dosyanın varlığı bile sızmaz.

import { NextResponse } from "next/server";
import { getCurrentSession } from "@/lib/auth/server";
import type { EventActor } from "@/lib/authz/permissions";
import { getEventActor } from "@/lib/authz/server";
import { prisma } from "@/lib/db";
import { canAccessFile } from "@/lib/storage/access";
import { signedDownloadUrl } from "@/lib/storage/s3";

const notFound = () => NextResponse.json({ error: { code: "NOT_FOUND", message: "Dosya bulunamadı." } }, { status: 404 });

export async function GET(_request: Request, context: RouteContext<"/api/dosyalar/[id]">) {
  const { id } = await context.params;
  const file = await prisma.fileObject.findUnique({ where: { id } });
  if (!file) return notFound();

  let user: { id: string; isSystemAdmin: boolean } | null = null;
  let eventActor: EventActor | null = null;
  if (file.bucket === "PRIVATE") {
    const session = await getCurrentSession();
    user = session ? { id: session.user.id, isSystemAdmin: session.user.isSystemAdmin } : null;
    if (session && file.eventId) {
      try {
        eventActor = await getEventActor(file.eventId);
      } catch {
        eventActor = null;
      }
    }
  }

  if (!canAccessFile({ file, user, eventActor })) return notFound();

  const url = await signedDownloadUrl(file.bucket, file.storageKey, {
    fileName: file.originalName,
    inline: true,
  });
  const response = NextResponse.redirect(url, 302);
  response.headers.set("Cache-Control", file.bucket === "PRIVATE" ? "private, no-store" : "public, max-age=60");
  response.headers.set("Referrer-Policy", "no-referrer");
  return response;
}

// Doğrudan yükleme, 1. adım: tarayıcıya kısa süreli imzalı bir yükleme adresi verir (lib/storage/direct-upload.ts).
// Dosya bu sunucudan geçmez (Vercel'de istek gövdesi en fazla 4,5 MB). Burada denetlenenler: Origin, oturum,
// etkinlikteki rol (başvuru dışında), alan, beyan edilen boyut, hız sınırı, bekleyen yükleme sayısı ve kota.
// İçerik imzası, gerçek boyut, tür ve virüs taraması form gönderilince formun kendi işleminde yapılır.

import { NextResponse, type NextRequest } from "next/server";
import { appUrl } from "@/lib/app-url";
import { getCurrentSession } from "@/lib/auth/server";
import { getEventActor } from "@/lib/authz/server";
import { prisma } from "@/lib/db";
import { AppError } from "@/lib/errors";
import { errorToFormState } from "@/lib/form-state";
import { prepareDirectUpload } from "@/lib/storage/direct-upload";
import { isSameOrigin, parseUploadTarget } from "@/lib/upload-progress";
import { nextSignal } from "../signal";

const json = (body: unknown, status = 200) => NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });

export async function POST(request: NextRequest) {
  if (!isSameOrigin(request.headers.get("origin"), appUrl())) return json({ message: "İstek bu siteden gelmedi." }, 403);
  const target = parseUploadTarget(request.nextUrl.searchParams);
  if (!target) return json({ message: "Geçersiz yükleme isteği." }, 400);

  const current = await getCurrentSession();
  if (!current || current.user.mustChangePassword) return json({ message: "Oturumunuz kapanmış; lütfen yeniden giriş yapın." }, 401);

  let input: { field: string; name: string; size: number; type: string };
  try {
    const body = (await request.json()) as Record<string, unknown>;
    input = { field: String(body.field ?? ""), name: String(body.name ?? ""), size: Number(body.size), type: String(body.type ?? "") };
  } catch {
    return json({ message: "Geçersiz yükleme isteği." }, 400);
  }

  try {
    const [eventId] = target.args;
    if (target.islem === "basvuru") {
      // Başvuranın henüz etkinlikte rolü yoktur; etkinliğin yayında olması yeter (başvuru kuralları formda denetlenir).
      const event = await prisma.event.findUnique({ where: { id: eventId }, select: { status: true } });
      if (!event || event.status !== "PUBLISHED") return json({ message: "Kayıt bulunamadı." }, 404);
    } else {
      await getEventActor(eventId);
    }
    return json(await prepareDirectUpload(current.user.id, target, input));
  } catch (err) {
    const signal = nextSignal(err);
    if (signal === "redirect") return json({ message: "Oturumunuz kapanmış; lütfen yeniden giriş yapın." }, 401);
    if (signal === "not-found") return json({ message: "Kayıt bulunamadı." }, 404);
    return json(errorToFormState(err), err instanceof AppError ? 400 : 500);
  }
}

// Yükleme ilerlemesi için form gönderimi (bkz. lib/upload-progress.ts). Yeni bir iş kuralı yoktur:
// formun kendi server action'ı aynen çağrılır. Oturum, yetki, kota, dosya denetimi (imza, boyut, virüs
// taraması) ve hız sınırı action'ın çağırdığı servislerde uygulanır; burada ayrıca Origin denetlenir.

import { NextResponse, type NextRequest } from "next/server";
import { appUrl } from "@/lib/app-url";
import type { FormState } from "@/lib/form-state";
import { isSameOrigin, parseUploadTarget, type UploadOperation } from "@/lib/upload-progress";
import { submitApplicationAction } from "@/app/etkinlik/[slug]/basvuru/actions";
import { uploadAction } from "@/app/etkinlik/[slug]/galeri/actions";
import { addMaterialAction } from "@/app/etkinlik/[slug]/program/actions";
import { updateTeamAction } from "@/app/etkinlik/[slug]/takim/[teamId]/actions";
import { saveGameAction, uploadHtml5Action } from "@/app/etkinlik/[slug]/takim/[teamId]/oyun/actions";
import { saveCertificateTemplateAction } from "@/app/yonetim/etkinlikler/[slug]/belgeler/actions";
import { updateSponsorFinanceAction } from "@/app/yonetim/etkinlikler/[slug]/butce/actions";
import { saveThemeImagesAction } from "@/app/yonetim/etkinlikler/[slug]/tema/image-actions";

type Run = (args: string[], formData: FormData) => Promise<FormState>;

const ACTIONS: Record<UploadOperation, Run> = {
  basvuru: ([eventId], f) => submitApplicationAction(eventId, {}, f),
  galeri: ([eventId], f) => uploadAction(eventId, {}, f),
  materyal: ([eventId, sessionId], f) => addMaterialAction(eventId, sessionId, {}, f),
  "oyun-surumu": ([eventId, teamId], f) => uploadHtml5Action(eventId, teamId, {}, f),
  "oyun-bilgisi": ([eventId, teamId], f) => saveGameAction(eventId, teamId, {}, f),
  takim: ([eventId, teamId], f) => updateTeamAction(eventId, teamId, {}, f),
  "belge-sablonu": ([eventId, type], f) => saveCertificateTemplateAction(eventId, type, {}, f),
  sponsor: ([eventId, sponsorId], f) => updateSponsorFinanceAction(eventId, sponsorId, {}, f),
  "tema-gorselleri": ([eventId], f) => saveThemeImagesAction(eventId, {}, f),
};

const json = (body: FormState, status = 200) => NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });

/** Next.js'in yönlendirme ve "bulunamadı" sinyalleri (ör. oturum yoksa requireUser giriş sayfasına yönlendirir). */
function nextSignal(err: unknown): "redirect" | "not-found" | null {
  const digest = err && typeof err === "object" && "digest" in err ? String((err as { digest: unknown }).digest) : "";
  if (digest.startsWith("NEXT_REDIRECT")) return "redirect";
  if (digest.startsWith("NEXT_HTTP_ERROR_FALLBACK;404") || digest === "NEXT_NOT_FOUND") return "not-found";
  return null;
}

export async function POST(request: NextRequest) {
  if (!isSameOrigin(request.headers.get("origin"), appUrl())) {
    return json({ message: "İstek bu siteden gelmedi." }, 403);
  }
  const target = parseUploadTarget(request.nextUrl.searchParams);
  if (!target) return json({ message: "Geçersiz yükleme isteği." }, 400);

  let formData: FormData;
  try {
    formData = await request.formData();
  } catch {
    return json({ message: "Form verisi okunamadı." }, 400);
  }

  try {
    return json(await ACTIONS[target.islem](target.args, formData));
  } catch (err) {
    const signal = nextSignal(err);
    if (signal === "redirect") return json({ message: "Oturumunuz kapanmış; lütfen yeniden giriş yapın." }, 401);
    if (signal === "not-found") return json({ message: "Kayıt bulunamadı." }, 404);
    console.error(err);
    return json({ message: "Beklenmeyen bir hata oluştu." }, 500);
  }
}

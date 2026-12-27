// Yükleme ilerlemesi için form gönderimi (bkz. lib/upload-progress.ts). Yeni bir iş kuralı yoktur:
// formun kendi server action'ı aynen çağrılır. Oturum, yetki, kota, dosya denetimi (imza, boyut, virüs
// taraması) ve hız sınırı action'ın çağırdığı servislerde uygulanır; burada ayrıca Origin denetlenir.
//
// Dosyalar bu isteğin gövdesinde gelmez (Vercel'de en fazla 4,5 MB): tarayıcı onları önce depoya, geçici alana
// yükler (api/yukleme/hazirla). Formda yalnızca yükleme kimlikleri gelir; burada geçici dosyalar okunup formun
// alanlarına konur, işlem bittikten sonra (başarılı ya da değil) geçici dosyalar silinir.

import { NextResponse, type NextRequest } from "next/server";
import { appUrl } from "@/lib/app-url";
import type { FormState } from "@/lib/form-state";
import { getCurrentSession } from "@/lib/auth/server";
import { ValidationError } from "@/lib/errors";
import { materializeDirectUploads } from "@/lib/storage/direct-upload";
import { DIRECT_UPLOAD_PREFIX, isSameOrigin, parseUploadTarget, type UploadOperation } from "@/lib/upload-progress";
import { nextSignal } from "./signal";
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

  let cleanup = async () => {};
  try {
    if ([...formData.keys()].some((k) => k.startsWith(DIRECT_UPLOAD_PREFIX))) {
      const current = await getCurrentSession();
      if (!current) return json({ message: "Oturumunuz kapanmış; lütfen yeniden giriş yapın." }, 401);
      try {
        ({ cleanup } = await materializeDirectUploads(formData, current.user.id, target));
      } catch (err) {
        if (err instanceof ValidationError) return json({ message: err.message, fieldErrors: err.fieldErrors }, 400);
        throw err;
      }
    }
    return json(await ACTIONS[target.islem](target.args, formData));
  } catch (err) {
    const signal = nextSignal(err);
    if (signal === "redirect") return json({ message: "Oturumunuz kapanmış; lütfen yeniden giriş yapın." }, 401);
    if (signal === "not-found") return json({ message: "Kayıt bulunamadı." }, 404);
    console.error(err);
    return json({ message: "Beklenmeyen bir hata oluştu." }, 500);
  } finally {
    await cleanup();
  }
}

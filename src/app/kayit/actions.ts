"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { setSessionCookie, sessions } from "@/lib/auth/server";
import { appUrl } from "@/lib/app-url";
import { errorToFormState, parseForm, type FormState } from "@/lib/form-state";
import { getClientIp } from "@/lib/http/client-ip";
import { flushEmailsAfterResponse } from "@/lib/mail/dispatch";
import { registerSchema, registerStaff, registerStudent, staffRegisterSchema } from "@/modules/accounts/register";
import { registerKind } from "@/modules/accounts/role-request-rules";

export async function registerAction(_p: FormState, formData: FormData): Promise<FormState> {
  let userId: string;
  const requestHeaders = await headers();
  const ip = getClientIp(requestHeaders);
  try {
    // Ekip kaydında istenen rol yalnızca "onay bekliyor" isteği olur; formdan gelse de yetki vermez.
    ({ userId } =
      registerKind(formData.get("kind")) === "staff"
        ? await registerStaff(parseForm(staffRegisterSchema, formData), appUrl(), ip)
        : await registerStudent(parseForm(registerSchema, formData), appUrl(), ip));
  } catch (err) {
    return errorToFormState(err);
  }
  try {
    // Kayıttan sonra doğrudan oturum açılır. Bu oturum doğrulanmamış adresi şifresiz değiştirebilen tek oturumdur.
    const { token, session } = await sessions.create(userId, {
      ipAddress: ip,
      userAgent: requestHeaders.get("user-agent"),
      viaRegistration: true,
    });
    await setSessionCookie(token, session.expiresAt);
  } catch (err) {
    // Hesap açıldı; oturum açılamadıysa kişi giriş yapınca aynı doğrulama ekranına gelir.
    console.error("Kayıttan sonra oturum açılamadı:", err);
    redirect("/giris?kayit=tamam");
  }
  // Doğrulama e-postası hesapla aynı transaction'da kuyruğa yazıldı; gönderim cevaptan sonra yapılır ve
  // hata verse de hesap kalır. Kişi doğrulama ekranından yeniden ister ya da kişisel e-postayla devam eder.
  try {
    flushEmailsAfterResponse();
  } catch (err) {
    console.error("Doğrulama e-postası gönderime alınamadı:", err);
  }
  redirect("/eposta-bekleniyor");
}

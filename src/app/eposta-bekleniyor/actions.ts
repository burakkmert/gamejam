"use server";

import { headers } from "next/headers";
import { revalidatePath } from "next/cache";
import { appUrl } from "@/lib/app-url";
import { getCurrentSession } from "@/lib/auth/server";
import { UnauthorizedError } from "@/lib/errors";
import { errorToFormState, parseForm, type FormState } from "@/lib/form-state";
import { getClientIp } from "@/lib/http/client-ip";
import { flushEmailsAfterResponse } from "@/lib/mail/dispatch";
import { emailSwitchSchema } from "@/modules/accounts/personal-email-rules";
import { resendVerification } from "@/modules/accounts/register";
import { switchToPersonalEmail } from "@/modules/accounts/verify-email-change";
import { MAIL_DELIVERY_TIP, mailNotice } from "@/lib/mail/status";

async function currentSession() {
  const current = await getCurrentSession();
  if (!current) throw new UnauthorizedError("Oturumunuz kapanmış. Lütfen yeniden giriş yapın.");
  return current;
}

/** "Tekrar gönder": aynı adrese yeni bağlantı; eski bağlantılar geçersiz olur (saatte en fazla 3). */
export async function resendFromScreenAction(): Promise<FormState> {
  let email: string;
  try {
    const { user } = await currentSession();
    await resendVerification(user.id, appUrl());
    email = user.email;
  } catch (err) {
    return errorToFormState(err);
  }
  flushEmailsAfterResponse();
  return { done: true, message: mailNotice(
      `Yeni doğrulama bağlantısı ${email} adresine gönderildi. Önceki bağlantılar artık çalışmaz. ${MAIL_DELIVERY_TIP}`,
      "Yeni doğrulama bağlantısı oluşturuldu ama e-posta gönderimi henüz açılmadı; açılınca gönderilecek. Önceki bağlantılar artık çalışmaz.",
    ) };
}

/** "Kişisel e-postamla devam et": doğrulama kişisel adrese gider, sonraki girişler bu adresle yapılır. */
export async function switchEmailAction(_p: FormState, formData: FormData): Promise<FormState> {
  let email: string;
  try {
    const { user, session } = await currentSession();
    const input = parseForm(emailSwitchSchema, formData);
    ({ email } = await switchToPersonalEmail(
      { userId: user.id, sessionId: session.id },
      input,
      appUrl(),
      getClientIp(await headers()),
    ));
  } catch (err) {
    return errorToFormState(err);
  }
  flushEmailsAfterResponse();
  revalidatePath("/eposta-bekleniyor");
  return {
    done: true,
    message: mailNotice(
      `Doğrulama bağlantısı ${email} adresine gönderildi. Bundan sonra bu adresle giriş yapın.`,
      "Adresiniz değişti; e-posta gönderimi henüz açılmadı, doğrulama bağlantısı açılınca gönderilecek. Bundan sonra bu adresle giriş yapın.",
    ),
  };
}

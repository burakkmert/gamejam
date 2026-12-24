"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { setSessionCookie, sessions } from "@/lib/auth/server";
import { appUrl } from "@/lib/app-url";
import { errorToFormState, parseForm, type FormState } from "@/lib/form-state";
import { getClientIp } from "@/lib/http/client-ip";
import { flushEmailsAfterResponse } from "@/lib/mail/dispatch";
import {
  personalRegisterSchema,
  registerSchema,
  registerStaff,
  registerStudent,
  registerStudentPersonal,
  staffRegisterSchema,
} from "@/modules/accounts/register";
import { registerKind } from "@/modules/accounts/role-request-rules";

export async function registerAction(_p: FormState, formData: FormData): Promise<FormState> {
  try {
    const ip = getClientIp(await headers());
    // Ekip kaydında istenen rol yalnızca "onay bekliyor" isteği olur; formdan gelse de yetki vermez.
    // Öğrenci yolunda "Okul e-postama ulaşamıyorum" seçildiyse kişisel e-postayla kayıt (doğrulanmamış öğrenci).
    const kind = registerKind(formData.get("kind"));
    const { userId } =
      kind === "staff"
        ? await registerStaff(parseForm(staffRegisterSchema, formData), appUrl(), ip)
        : formData.get("personal") === "on"
          ? await registerStudentPersonal(parseForm(personalRegisterSchema, formData), appUrl(), ip)
          : await registerStudent(parseForm(registerSchema, formData), appUrl(), ip);
    // Kayıttan sonra doğrudan oturum açılır; başvuru ve rol onayı için e-posta doğrulaması yine gerekir.
    const { token, session } = await sessions.create(userId);
    await setSessionCookie(token, session.expiresAt);
    flushEmailsAfterResponse();
  } catch (err) {
    return errorToFormState(err);
  }
  redirect("/panel");
}

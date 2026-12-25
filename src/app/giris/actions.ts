"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import { setSessionCookie } from "@/lib/auth/server";
import { prisma } from "@/lib/db";
import { AppError } from "@/lib/errors";
import { getClientIp } from "@/lib/http/client-ip";
import { loginSchema } from "@/modules/auth/login.schema";
import { loginService } from "@/modules/auth/login-store";

export interface LoginFormState {
  message?: string;
  fieldErrors?: { email?: string[]; password?: string[] };
  /** Hata sonrası form yeniden çizilince e-posta alanı boş kalmasın diye. */
  email?: string;
}

export async function loginAction(
  _previous: LoginFormState,
  formData: FormData,
): Promise<LoginFormState> {
  const rawEmail = String(formData.get("email") ?? "");
  const parsed = loginSchema.safeParse({
    email: rawEmail,
    password: formData.get("password") ?? "",
  });
  if (!parsed.success) {
    return { fieldErrors: z.flattenError(parsed.error).fieldErrors, email: rawEmail };
  }

  const requestHeaders = await headers();
  let result;
  try {
    result = await loginService.login({
      ...parsed.data,
      ipAddress: getClientIp(requestHeaders),
      userAgent: requestHeaders.get("user-agent"),
    });
  } catch (err) {
    if (err instanceof AppError) return { message: err.message, email: rawEmail };
    console.error(err);
    return { message: "Beklenmeyen bir hata oluştu.", email: rawEmail };
  }

  await setSessionCookie(result.token, result.expiresAt);
  if (result.user.mustChangePassword) redirect("/sifre-degistir");
  // E-postası doğrulanmamış hesap (her rolde) önce doğrulama ekranını görür: yeniden gönderebilir ya da
  // kişisel e-postayla devam edebilir.
  const { emailVerifiedAt } = await prisma.user.findUniqueOrThrow({
    where: { id: result.user.id },
    select: { emailVerifiedAt: true },
  });
  // redirect() bir istisna fırlatarak çalışır; bu yüzden try bloğunun dışında.
  redirect(emailVerifiedAt ? "/panel" : "/eposta-bekleniyor");
}

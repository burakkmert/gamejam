"use server";

import { headers } from "next/headers";
import { z } from "zod";
import { errorToFormState, type FormState } from "@/lib/form-state";
import { getClientIp } from "@/lib/http/client-ip";
import { flushEmailsAfterResponse } from "@/lib/mail/dispatch";
import { forgotPasswordSchema } from "@/modules/auth/password.schema";
import { passwordService } from "@/modules/auth/password-store";
import { mailNotice } from "@/lib/mail/status";

export async function forgotPasswordAction(_previous: FormState, formData: FormData): Promise<FormState> {
  const parsed = forgotPasswordSchema.safeParse({ email: formData.get("email") ?? "" });
  if (!parsed.success) return { fieldErrors: z.flattenError(parsed.error).fieldErrors };

  try {
    await passwordService.requestReset({
      email: parsed.data.email,
      ipAddress: getClientIp(await headers()),
    });
  } catch (err) {
    return errorToFormState(err);
  }
  flushEmailsAfterResponse();

  // Adres kayıtlı olsun ya da olmasın aynı cevap verilir.
  return {
    done: true,
    message: mailNotice(
      "Bu adres sistemde kayıtlıysa şifre sıfırlama bağlantısı gönderildi. Gelen kutunuzu (ve gereksiz klasörünü) kontrol edin.",
      "E-posta gönderimi henüz açılmadı. Bu adres kayıtlıysa sıfırlama bağlantısı sırada bekliyor (1 saat geçerli); acil durumda organizatöre başvurun.",
    ),
  };
}

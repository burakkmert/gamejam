"use server";

import { headers } from "next/headers";
import { z } from "zod";
import { errorToFormState, type FormState } from "@/lib/form-state";
import { getClientIp } from "@/lib/http/client-ip";
import { forgotPasswordSchema } from "@/modules/auth/password.schema";
import { passwordService } from "@/modules/auth/password-store";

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

  // Adres kayıtlı olsun ya da olmasın aynı cevap verilir.
  return {
    done: true,
    message:
      "Bu adres sistemde kayıtlıysa şifre sıfırlama bağlantısı gönderildi. Gelen kutunuzu (ve gereksiz klasörünü) kontrol edin.",
  };
}

"use server";

import { headers } from "next/headers";
import { z } from "zod";
import { errorToFormState, type FormState } from "@/lib/form-state";
import { getClientIp } from "@/lib/http/client-ip";
import { acceptInvite } from "@/modules/accounts/invite";
import { resetPasswordSchema } from "@/modules/auth/password.schema";

/** Davet bağlantısında şifre belirleme. Şifre kuralları şifre sıfırlamayla aynıdır. */
export async function acceptInviteAction(_previous: FormState, formData: FormData): Promise<FormState> {
  const parsed = resetPasswordSchema.safeParse({
    token: formData.get("token") ?? "",
    newPassword: formData.get("newPassword") ?? "",
    confirmPassword: formData.get("confirmPassword") ?? "",
  });
  if (!parsed.success) return { fieldErrors: z.flattenError(parsed.error).fieldErrors };

  try {
    await acceptInvite({ token: parsed.data.token, newPassword: parsed.data.newPassword, ipAddress: getClientIp(await headers()) });
  } catch (err) {
    return errorToFormState(err);
  }
  return { done: true, message: "Şifreniz belirlendi, hesabınız açıldı. Şimdi giriş yapabilirsiniz." };
}

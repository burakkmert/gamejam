"use server";

import { headers } from "next/headers";
import { z } from "zod";
import { errorToFormState, type FormState } from "@/lib/form-state";
import { getClientIp } from "@/lib/http/client-ip";
import { resetPasswordSchema } from "@/modules/auth/password.schema";
import { passwordService } from "@/modules/auth/password-store";

export async function resetPasswordAction(_previous: FormState, formData: FormData): Promise<FormState> {
  const parsed = resetPasswordSchema.safeParse({
    token: formData.get("token") ?? "",
    newPassword: formData.get("newPassword") ?? "",
    confirmPassword: formData.get("confirmPassword") ?? "",
  });
  if (!parsed.success) return { fieldErrors: z.flattenError(parsed.error).fieldErrors };

  try {
    await passwordService.resetPassword({
      token: parsed.data.token,
      newPassword: parsed.data.newPassword,
      ipAddress: getClientIp(await headers()),
    });
  } catch (err) {
    return errorToFormState(err);
  }

  return { done: true, message: "Şifreniz değiştirildi. Yeni şifrenizle giriş yapabilirsiniz." };
}

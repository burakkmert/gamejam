"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import { getCurrentSession } from "@/lib/auth/server";
import { errorToFormState, type FormState } from "@/lib/form-state";
import { getClientIp } from "@/lib/http/client-ip";
import { changePasswordSchema } from "@/modules/auth/password.schema";
import { passwordService } from "@/modules/auth/password-store";

export async function changePasswordAction(_previous: FormState, formData: FormData): Promise<FormState> {
  const current = await getCurrentSession();
  if (!current) redirect("/giris");

  const parsed = changePasswordSchema.safeParse({
    currentPassword: formData.get("currentPassword") ?? "",
    newPassword: formData.get("newPassword") ?? "",
    confirmPassword: formData.get("confirmPassword") ?? "",
  });
  if (!parsed.success) return { fieldErrors: z.flattenError(parsed.error).fieldErrors };

  try {
    await passwordService.changePassword({
      userId: current.user.id,
      currentSessionId: current.session.id,
      currentPassword: parsed.data.currentPassword,
      newPassword: parsed.data.newPassword,
      ipAddress: getClientIp(await headers()),
    });
  } catch (err) {
    return errorToFormState(err);
  }

  redirect("/panel");
}

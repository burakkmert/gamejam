"use server";

import { redirect } from "next/navigation";
import { setSessionCookie, sessions } from "@/lib/auth/server";
import { appUrl } from "@/lib/app-url";
import { errorToFormState, parseForm, type FormState } from "@/lib/form-state";
import { flushEmailsAfterResponse } from "@/lib/mail/dispatch";
import { registerSchema, registerStudent } from "@/modules/accounts/register";

export async function registerAction(_p: FormState, formData: FormData): Promise<FormState> {
  try {
    const input = parseForm(registerSchema, formData);
    const { userId } = await registerStudent(input, appUrl());
    // Kayıttan sonra doğrudan oturum açılır; başvuru için e-posta doğrulaması yine gerekir.
    const { token, session } = await sessions.create(userId);
    await setSessionCookie(token, session.expiresAt);
    flushEmailsAfterResponse();
  } catch (err) {
    return errorToFormState(err);
  }
  redirect("/panel");
}

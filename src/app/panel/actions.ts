"use server";

import { redirect } from "next/navigation";
import { appUrl } from "@/lib/app-url";
import { deleteSessionCookie, getCurrentSession, requireUser, sessions } from "@/lib/auth/server";
import { errorToFormState, type FormState } from "@/lib/form-state";
import { flushEmailsAfterResponse } from "@/lib/mail/dispatch";
import { resendVerification } from "@/modules/accounts/register";
import { mailNotice } from "@/lib/mail/status";

/** Çıkış: veritabanındaki oturumu siler, çerezi temizler. */
export async function logoutAction(): Promise<void> {
  const current = await getCurrentSession();
  if (current) await sessions.invalidate(current.session.id);
  await deleteSessionCookie();
  redirect("/giris");
}

/** Doğrulama e-postasını yeniden gönderir. */
export async function resendVerificationAction(): Promise<FormState> {
  try {
    const user = await requireUser();
    await resendVerification(user.id, appUrl());
  } catch (err) {
    return errorToFormState(err);
  }
  flushEmailsAfterResponse();
  return { done: true, message: mailNotice("Doğrulama bağlantısı e-posta adresinize gönderildi.") };
}

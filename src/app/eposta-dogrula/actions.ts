"use server";

import { errorToFormState, type FormState } from "@/lib/form-state";
import { verifyEmail } from "@/modules/accounts/register";

export async function verifyEmailAction(token: string): Promise<FormState> {
  try {
    await verifyEmail(token);
  } catch (err) {
    return errorToFormState(err);
  }
  return { done: true, message: "E-posta adresiniz doğrulandı. Artık etkinliklere başvurabilirsiniz." };
}

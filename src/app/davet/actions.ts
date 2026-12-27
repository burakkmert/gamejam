"use server";

import { appUrl } from "@/lib/app-url";
import { errorToFormState, type FormState } from "@/lib/form-state";
import { flushEmailsAfterResponse } from "@/lib/mail/dispatch";
import { INVITE_ACCEPTED_MESSAGE, INVITE_DECLINED_MESSAGE, respondToInvitation } from "@/modules/applications/selection-service";

/** Tek form, iki düğme: basılan düğmenin `answer` değeri (yes/no) cevaptır. */
export async function respondAction(token: string, _prev: FormState, formData: FormData): Promise<FormState> {
  const answer = formData.get("answer");
  if (answer !== "yes" && answer !== "no") return { message: "Katılıp katılmayacağınızı seçin." };
  const accept = answer === "yes";
  try {
    await respondToInvitation(token, accept, appUrl());
  } catch (err) {
    return errorToFormState(err);
  }
  flushEmailsAfterResponse();
  return { done: true, message: accept ? INVITE_ACCEPTED_MESSAGE : INVITE_DECLINED_MESSAGE };
}

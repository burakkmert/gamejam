"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireEventPermission } from "@/lib/authz/server";
import { errorToFormState, parseForm, type FormState } from "@/lib/form-state";
import { flushEmailsAfterResponse } from "@/lib/mail/dispatch";
import { sessionSchema } from "@/modules/trainings/rules";
import { deleteSession, saveSession } from "@/modules/trainings/service";

const staffFrom = (formData: FormData) =>
  [...formData.keys()].filter((k) => k.startsWith("staff_")).map((k) => k.slice("staff_".length));

export async function saveSessionAction(eventId: string, sessionId: string | null, _p: FormState, formData: FormData): Promise<FormState> {
  let notified = 0;
  try {
    const actor = await requireEventPermission(eventId, "trainings.manage");
    ({ notified } = await saveSession(actor, sessionId, parseForm(sessionSchema, formData), staffFrom(formData)));
  } catch (err) {
    return errorToFormState(err);
  }
  if (notified > 0) flushEmailsAfterResponse();
  revalidatePath("/", "layout");
  return {
    done: true,
    message: sessionId
      ? `Oturum güncellendi.${notified ? ` Program değişikliği ${notified} kişiye e-postayla bildirildi.` : ""}`
      : "Oturum eklendi.",
  };
}

export async function deleteSessionAction(eventId: string, slug: string, sessionId: string): Promise<FormState> {
  try {
    const actor = await requireEventPermission(eventId, "trainings.manage");
    await deleteSession(actor, sessionId);
  } catch (err) {
    return errorToFormState(err);
  }
  revalidatePath("/", "layout");
  redirect(`/yonetim/etkinlikler/${slug}/egitimler`);
}

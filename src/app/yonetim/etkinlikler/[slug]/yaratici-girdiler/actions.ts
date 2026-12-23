"use server";

import { revalidatePath } from "next/cache";
import { requireEventPermission } from "@/lib/authz/server";
import { errorToFormState, parseForm, type FormState } from "@/lib/form-state";
import { creativeTypesSchema } from "@/modules/creative/rules";
import { saveCreativeTypes } from "@/modules/creative/service";

export async function saveCreativeTypesAction(eventId: string, _p: FormState, formData: FormData): Promise<FormState> {
  try {
    const actor = await requireEventPermission(eventId, "event.edit");
    await saveCreativeTypes(actor, parseForm(creativeTypesSchema, formData));
  } catch (err) {
    return errorToFormState(err);
  }
  revalidatePath("/", "layout");
  return { done: true, message: "Yaratıcı girdi ayarları kaydedildi." };
}

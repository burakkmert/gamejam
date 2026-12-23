"use server";

import { revalidatePath } from "next/cache";
import { requireEventPermission } from "@/lib/authz/server";
import { errorToFormState, type FormState } from "@/lib/form-state";
import { saveCreativeInputs } from "@/modules/creative/service";

export async function saveCreativeAction(eventId: string, _p: FormState, formData: FormData): Promise<FormState> {
  let message: string;
  try {
    const actor = await requireEventPermission(eventId, "creative.submit");
    const progress = await saveCreativeInputs(actor, formData);
    message =
      progress.missing === 0
        ? "Girdileriniz kaydedildi. Hepsi tamam."
        : `Girdileriniz kaydedildi. ${progress.missing} girdi eksik; süre bitmeden tamamlayabilirsiniz.`;
  } catch (err) {
    return errorToFormState(err);
  }
  revalidatePath("/", "layout");
  return { done: true, message };
}

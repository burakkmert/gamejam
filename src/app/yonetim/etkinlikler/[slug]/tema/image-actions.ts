"use server";

import { revalidatePath } from "next/cache";
import { requireEventPermission } from "@/lib/authz/server";
import { errorToFormState, type FormState } from "@/lib/form-state";
import { saveThemeImages } from "@/modules/events/theme-images";

export async function saveThemeImagesAction(eventId: string, _p: FormState, formData: FormData): Promise<FormState> {
  let version = 0;
  try {
    const actor = await requireEventPermission(eventId, "event.theme.edit");
    ({ version } = await saveThemeImages(actor, formData));
  } catch (err) {
    return errorToFormState(err);
  }
  revalidatePath("/", "layout");
  return {
    done: true,
    message: `Görseller sürüm ${version} olarak taslak kaydedildi. Ön izleyip sürüm geçmişinden yayına alabilirsiniz.`,
  };
}

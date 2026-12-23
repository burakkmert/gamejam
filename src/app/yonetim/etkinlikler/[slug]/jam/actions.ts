"use server";

import { revalidatePath } from "next/cache";
import { requireEventPermission } from "@/lib/authz/server";
import { errorToFormState, parseForm, type FormState } from "@/lib/form-state";
import { extendDeadlineSchema, jamThemeSchema } from "@/modules/jam/rules";
import { extendDeadline, saveJamTheme } from "@/modules/jam/service";

export async function saveJamThemeAction(eventId: string, _p: FormState, formData: FormData): Promise<FormState> {
  try {
    const actor = await requireEventPermission(eventId, "jam.manage");
    await saveJamTheme(actor, parseForm(jamThemeSchema, formData));
  } catch (err) {
    return errorToFormState(err);
  }
  revalidatePath("/", "layout");
  return { done: true, message: "Tema kaydedildi. Açıklanma zamanına kadar yalnızca organizatörler görebilir." };
}

export async function extendDeadlineAction(eventId: string, _p: FormState, formData: FormData): Promise<FormState> {
  try {
    const actor = await requireEventPermission(eventId, "jam.manage");
    await extendDeadline(actor, parseForm(extendDeadlineSchema, formData));
  } catch (err) {
    return errorToFormState(err);
  }
  revalidatePath("/", "layout");
  return { done: true, message: "Teslim süresi uzatıldı ve işlem kaydına yazıldı." };
}

"use server";

import { revalidatePath } from "next/cache";
import { requireEventPermission } from "@/lib/authz/server";
import { errorToFormState, parseForm, type FormState } from "@/lib/form-state";
import { addFormField, formFieldSchema, updateFormField } from "@/modules/applications/form-fields";

export async function addFormFieldAction(eventId: string, _p: FormState, formData: FormData): Promise<FormState> {
  try {
    const actor = await requireEventPermission(eventId, "event.edit");
    await addFormField(actor, parseForm(formFieldSchema, formData));
  } catch (err) {
    return errorToFormState(err);
  }
  revalidatePath("/", "layout");
  return { done: true, message: "Alan eklendi." };
}

export async function updateFormFieldAction(
  eventId: string,
  fieldId: string,
  change: { required?: boolean; isActive?: boolean },
): Promise<FormState> {
  try {
    const actor = await requireEventPermission(eventId, "event.edit");
    await updateFormField(actor, fieldId, change);
  } catch (err) {
    return errorToFormState(err);
  }
  revalidatePath("/", "layout");
  return { done: true, message: "Alan güncellendi." };
}

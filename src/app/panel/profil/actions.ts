"use server";

import { revalidatePath } from "next/cache";
import { requireUser } from "@/lib/auth/server";
import { errorToFormState, parseForm, type FormState } from "@/lib/form-state";
import { updateProfile } from "@/modules/accounts/profile";
import { profileSchema } from "@/modules/accounts/profile-rules";

export async function updateProfileAction(_prev: FormState, formData: FormData): Promise<FormState> {
  try {
    const user = await requireUser();
    await updateProfile(user.id, parseForm(profileSchema, formData));
  } catch (err) {
    return errorToFormState(err);
  }
  revalidatePath("/", "layout");
  return { done: true, message: "Profiliniz güncellendi." };
}

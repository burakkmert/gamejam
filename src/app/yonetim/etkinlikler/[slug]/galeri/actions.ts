"use server";

import { revalidatePath } from "next/cache";
import { requireEventPermission } from "@/lib/authz/server";
import { errorToFormState, parseForm, type FormState } from "@/lib/form-state";
import { albumSchema } from "@/modules/gallery/rules";
import { createAlbum, moderatePost } from "@/modules/gallery/service";

export async function moderateAction(eventId: string, postId: string, _p: FormState, formData: FormData): Promise<FormState> {
  const decision = String(formData.get("decision") ?? "");
  if (!["hide", "delete", "keep", "restore"].includes(decision)) return { message: "Geçersiz işlem." };
  try {
    const actor = await requireEventPermission(eventId, "gallery.moderate");
    const reason = formData.get("reason");
    await moderatePost(actor, postId, decision as "hide" | "delete" | "keep" | "restore", typeof reason === "string" ? reason.trim().slice(0, 300) : "");
  } catch (err) {
    return errorToFormState(err);
  }
  revalidatePath("/", "layout");
  return { done: true, message: "Kaydedildi." };
}

export async function albumAction(eventId: string, _p: FormState, formData: FormData): Promise<FormState> {
  try {
    const actor = await requireEventPermission(eventId, "gallery.moderate");
    await createAlbum(actor, parseForm(albumSchema, formData).name);
  } catch (err) {
    return errorToFormState(err);
  }
  revalidatePath("/", "layout");
  return { done: true, message: "Albüm oluşturuldu." };
}

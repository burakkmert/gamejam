"use server";

import { revalidatePath } from "next/cache";
import { requireEventPermission } from "@/lib/authz/server";
import { errorToFormState, parseForm, type FormState } from "@/lib/form-state";
import { commentSchema, reportSchema, uploadSchema } from "@/modules/gallery/rules";
import { processThumbnails } from "@/modules/gallery/jobs";
import { addComment, addTag, createPost, removeTag, reportPost, toggleLike } from "@/modules/gallery/service";

async function run(work: () => Promise<string>): Promise<FormState> {
  let message: string;
  try {
    message = await work();
  } catch (err) {
    return errorToFormState(err);
  }
  revalidatePath("/", "layout");
  return { done: true, message };
}

export async function uploadAction(eventId: string, _p: FormState, formData: FormData): Promise<FormState> {
  return run(async () => {
    const actor = await requireEventPermission(eventId, "gallery.post");
    await createPost(actor, parseForm(uploadSchema, formData), formData.get("file"));
    // Küçük görsel hemen üretilmeye çalışılır; olmazsa zamanlanmış iş üretir.
    await processThumbnails(5).catch(() => 0);
    return "Paylaşıldı.";
  });
}

export async function likeAction(eventId: string, postId: string): Promise<FormState> {
  return run(async () => ((await toggleLike(eventId, postId)) ? "Beğendiniz." : "Beğeni geri alındı."));
}

export async function commentAction(eventId: string, postId: string, _p: FormState, formData: FormData): Promise<FormState> {
  return run(async () => {
    await addComment(eventId, postId, parseForm(commentSchema, formData).body);
    return "Yorum eklendi.";
  });
}

export async function tagAction(eventId: string, postId: string, _p: FormState, formData: FormData): Promise<FormState> {
  return run(async () => {
    const value = String(formData.get("target") ?? "");
    const [kind, id] = value.split(":");
    await addTag(eventId, postId, kind === "team" ? { teamId: id } : { userId: id });
    return "Etiket eklendi.";
  });
}

export async function removeTagAction(eventId: string, tagId: string): Promise<FormState> {
  return run(async () => {
    await removeTag(eventId, tagId);
    return "Etiket kaldırıldı.";
  });
}

export async function reportAction(eventId: string, postId: string, _p: FormState, formData: FormData): Promise<FormState> {
  return run(async () => {
    await reportPost(eventId, postId, parseForm(reportSchema, formData).reason);
    return "Bildiriminiz organizatöre iletildi. Teşekkürler.";
  });
}

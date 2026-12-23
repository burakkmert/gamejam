"use server";

import { revalidatePath } from "next/cache";
import { requireEventPermission } from "@/lib/authz/server";
import { errorToFormState, type FormState } from "@/lib/form-state";
import { saveEvaluation } from "@/modules/jury/service";

export async function saveEvaluationAction(eventId: string, gameId: string, _p: FormState, formData: FormData): Promise<FormState> {
  const mode = formData.get("intent") === "submit" ? "submit" : "draft";
  try {
    // Değerlendirme her zaman işlemi yapan jürinin kendi kaydıdır (kabul testi 14).
    const actor = await requireEventPermission(eventId, "jury.evaluate");
    const comment = formData.get("comment");
    await saveEvaluation(actor, gameId, {
      read: (criterionId) => {
        const v = formData.get(`score_${criterionId}`);
        return typeof v === "string" ? v : null;
      },
      comment: typeof comment === "string" ? comment.trim().slice(0, 3000) : "",
      mode,
    });
  } catch (err) {
    return errorToFormState(err);
  }
  revalidatePath("/", "layout");
  return { done: true, message: mode === "submit" ? "Değerlendirme onaylandı. Artık değiştirilemez." : "Taslak kaydedildi." };
}

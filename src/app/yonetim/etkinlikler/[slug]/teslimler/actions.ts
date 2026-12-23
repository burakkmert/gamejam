"use server";

import { revalidatePath } from "next/cache";
import { requireEventPermission } from "@/lib/authz/server";
import { errorToFormState, type FormState } from "@/lib/form-state";
import { publishGame } from "@/modules/games/service";

export async function publishGameAction(eventId: string, gameId: string): Promise<FormState> {
  try {
    const actor = await requireEventPermission(eventId, "submissions.publish");
    await publishGame(actor, gameId);
  } catch (err) {
    return errorToFormState(err);
  }
  revalidatePath("/", "layout");
  return { done: true, message: "Oyun yayınlandı." };
}

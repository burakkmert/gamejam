"use server";

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { getCurrentSession } from "@/lib/auth/server";
import { errorToFormState, type FormState } from "@/lib/form-state";
import { getClientIp } from "@/lib/http/client-ip";
import { castVote } from "@/modules/votes/service";

export async function castVoteAction(gameId: string): Promise<FormState> {
  try {
    const session = await getCurrentSession();
    if (!session) return { message: "Oy vermek için giriş yapın." };
    await castVote(session.user.id, gameId, getClientIp(await headers()));
  } catch (err) {
    return errorToFormState(err);
  }
  revalidatePath("/", "layout");
  return { done: true, message: "Oyunuz kaydedildi. Teşekkürler!" };
}

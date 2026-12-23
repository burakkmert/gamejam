"use server";

import { revalidatePath } from "next/cache";
import { getCurrentSession } from "@/lib/auth/server";
import type { FormState } from "@/lib/form-state";
import { markRead } from "@/modules/notify/service";

export async function markReadAction(notificationId: string | null): Promise<FormState> {
  const session = await getCurrentSession();
  if (!session) return { message: "Giriş yapmalısınız." };
  await markRead(session.user.id, notificationId);
  revalidatePath("/", "layout");
  return { done: true };
}

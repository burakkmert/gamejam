"use server";

import { revalidatePath } from "next/cache";
import { requireUser } from "@/lib/auth/server";
import { canSystem } from "@/lib/authz/permissions";
import { ForbiddenError } from "@/lib/errors";
import { errorToFormState, type FormState } from "@/lib/form-state";
import { setUserActive } from "@/modules/accounts/profile";

export async function setUserActiveAction(targetId: string, active: boolean): Promise<FormState> {
  try {
    const user = await requireUser();
    if (!canSystem({ userId: user.id, isSystemAdmin: user.isSystemAdmin }, "system.users.manage")) throw new ForbiddenError();
    await setUserActive(user.id, targetId, active);
  } catch (err) {
    return errorToFormState(err);
  }
  revalidatePath("/yonetim/kullanicilar");
  return { done: true, message: active ? "Hesap yeniden etkinleştirildi." : "Hesap pasifleştirildi; açık oturumları kapatıldı." };
}

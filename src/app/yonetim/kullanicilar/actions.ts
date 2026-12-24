"use server";

import { revalidatePath } from "next/cache";
import { requireUser } from "@/lib/auth/server";
import { canSystem } from "@/lib/authz/permissions";
import { ForbiddenError } from "@/lib/errors";
import { errorToFormState, parseForm, type FormState } from "@/lib/form-state";
import { flushEmailsAfterResponse } from "@/lib/mail/dispatch";
import { inviteUser, resendInviteAsAdmin } from "@/modules/accounts/invite";
import { inviteSchema } from "@/modules/accounts/invite-rules";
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

/** Öğrenci olmayan kişiyi (eğitmen, jüri, organizatör…) davet eder. Bağlantı yalnızca e-postayla gider. */
export async function inviteUserAction(_p: FormState, formData: FormData): Promise<FormState> {
  let email: string;
  try {
    const user = await requireUser();
    const input = parseForm(inviteSchema, formData);
    await inviteUser({ userId: user.id, isSystemAdmin: user.isSystemAdmin }, input);
    email = input.email;
  } catch (err) {
    return errorToFormState(err);
  }
  flushEmailsAfterResponse();
  revalidatePath("/yonetim/kullanicilar");
  return { done: true, message: `Davet ${email} adresine gönderildi. Kişi şifresini e-postadaki bağlantıyla belirleyecek.` };
}

export async function resendInviteAction(targetId: string): Promise<FormState> {
  try {
    const user = await requireUser();
    await resendInviteAsAdmin({ userId: user.id, isSystemAdmin: user.isSystemAdmin }, targetId);
  } catch (err) {
    return errorToFormState(err);
  }
  flushEmailsAfterResponse();
  revalidatePath("/yonetim/kullanicilar");
  return { done: true, message: "Davet yeniden gönderildi; önceki bağlantı artık çalışmaz." };
}

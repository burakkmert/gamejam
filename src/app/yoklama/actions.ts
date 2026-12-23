"use server";

import { requireUser } from "@/lib/auth/server";
import { errorToFormState, type FormState } from "@/lib/form-state";
import { qrSecret } from "@/modules/trainings/qr-token";
import { checkInWithQr } from "@/modules/trainings/service";

export async function checkInAction(token: string): Promise<FormState> {
  try {
    const user = await requireUser();
    const result = await checkInWithQr(user, token, qrSecret());
    return {
      done: true,
      message: `"${result.sessionTitle}" oturumu için yoklamanız alındı${result.late ? " (geç)" : ""}.`,
    };
  } catch (err) {
    return errorToFormState(err);
  }
}

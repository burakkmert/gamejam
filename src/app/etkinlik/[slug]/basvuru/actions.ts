"use server";

import { revalidatePath } from "next/cache";
import { appUrl } from "@/lib/app-url";
import { requireUser } from "@/lib/auth/server";
import { errorToFormState, parseForm, type FormState } from "@/lib/form-state";
import { flushEmailsAfterResponse } from "@/lib/mail/dispatch";
import { applicationSchema } from "@/modules/applications/application.schema";
import { githubUsernameOf, refreshGithubAfterResponse } from "@/modules/applications/evaluation";
import { submitApplication } from "@/modules/applications/service";
import { mailNotice } from "@/lib/mail/status";

export async function submitApplicationAction(eventId: string, _p: FormState, formData: FormData): Promise<FormState> {
  let created = false;
  let githubUser: string | null = null;
  try {
    const user = await requireUser();
    const input = parseForm(applicationSchema, formData);
    ({ created } = await submitApplication({ user, eventId, input, formData, appUrl: appUrl() }));
    githubUser = githubUsernameOf(input.githubUrl);
  } catch (err) {
    return errorToFormState(err);
  }
  flushEmailsAfterResponse();
  // GitHub özeti başvuruyu bekletmeden arka planda çekilir.
  if (githubUser) refreshGithubAfterResponse([githubUser], eventId);
  revalidatePath("/", "layout");
  return {
    done: true,
    message: created
      ? mailNotice(
          "Başvurunuz alındı. Onay e-postası gönderildi; durumunu panelinizden takip edebilirsiniz.",
          "Başvurunuz alındı. E-posta gönderimi henüz açılmadı; durumunu panelinizden takip edebilirsiniz.",
        )
      : "Başvurunuz güncellendi.",
  };
}

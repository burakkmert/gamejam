"use server";

import { revalidatePath } from "next/cache";
import type { EventStatus } from "@/generated/prisma/client";
import type { EventActor, EventPermission } from "@/lib/authz/permissions";
import { requireEventPermission } from "@/lib/authz/server";
import { fromLocalInput } from "@/lib/datetime";
import { ValidationError } from "@/lib/errors";
import { errorToFormState, parseForm, type FormState } from "@/lib/form-state";
import { flushEmailsAfterResponse } from "@/lib/mail/dispatch";
import { appUrl } from "@/lib/app-url";
import { assignRoleOrInvite, resendInviteForEvent } from "@/modules/accounts/invite";
import { decideRoleRequestForEvent } from "@/modules/accounts/role-requests";
import { eventRoleInviteSchema } from "@/modules/accounts/invite-rules";
import {
  eventInfoSchema,
  faqSchema,
  layoutFromForm,
  settingsSchema,
  sponsorSchema,
  themeSchema,
} from "@/modules/events/event.schema";
import { PHASE_ORDER, type PhaseRange } from "@/modules/events/phases";
import * as events from "@/modules/events/service";
import { mailNotice } from "@/lib/mail/status";

/** Ortak akış: yetki kontrolü → işlem → sayfaları yenile → başarı mesajı. */
async function run(
  eventId: string,
  permission: EventPermission,
  work: (actor: EventActor) => Promise<string | void>,
): Promise<FormState> {
  let message: string | undefined;
  try {
    const actor = await requireEventPermission(eventId, permission);
    const result = await work(actor);
    message = typeof result === "string" ? result : undefined;
  } catch (err) {
    return errorToFormState(err);
  }
  revalidatePath("/", "layout");
  return { done: true, message: message ?? "Kaydedildi." };
}

export async function updateEventInfoAction(eventId: string, _p: FormState, formData: FormData) {
  return run(eventId, "event.edit", (actor) => events.updateEventInfo(actor, parseForm(eventInfoSchema, formData)));
}

export async function changeStatusAction(eventId: string, to: EventStatus) {
  return run(eventId, "event.edit", async (actor) => {
    await events.changeEventStatus(actor, to);
    return "Etkinlik durumu güncellendi.";
  });
}

export async function updateSettingsAction(eventId: string, _p: FormState, formData: FormData) {
  return run(eventId, "event.edit", (actor) => events.updateSettings(actor, parseForm(settingsSchema, formData)));
}

export async function updatePhasesAction(eventId: string, _p: FormState, formData: FormData) {
  return run(eventId, "event.edit", async (actor) => {
    const phases: PhaseRange[] = [];
    const errors: Record<string, string[]> = {};
    for (const type of PHASE_ORDER) {
      const startsAt = fromLocalInput(String(formData.get(`${type}_startsAt`) ?? ""));
      const endsAt = fromLocalInput(String(formData.get(`${type}_endsAt`) ?? ""));
      if (!startsAt) errors[`${type}_startsAt`] = ["Başlangıç tarihini girin."];
      if (!endsAt) errors[`${type}_endsAt`] = ["Bitiş tarihini girin."];
      if (startsAt && endsAt) phases.push({ type, startsAt, endsAt });
    }
    if (Object.keys(errors).length > 0) throw new ValidationError("Takvimde eksik tarih var.", errors);
    await events.updatePhases(actor, phases);
  });
}

/** Hesap varsa yalnızca rol atanır; yoksa ad soyadla hesap açılır, rol verilir ve davet e-postası gider. */
export async function assignRoleAction(eventId: string, _p: FormState, formData: FormData) {
  const result = await run(eventId, "event.roles.assign", async (actor) => {
    const input = parseForm(eventRoleInviteSchema, formData);
    const outcome = await assignRoleOrInvite(actor, input);
    return outcome === "invited"
      ? mailNotice(
          `Hesap açıldı, rol verildi ve davet ${input.email} adresine gönderildi. Kişi şifresini e-postadaki bağlantıyla belirleyecek.`,
          "Hesap açıldı ve rol verildi. E-posta gönderimi henüz açılmadı; davet açılınca gönderilecek.",
        )
      : "Rol atandı.";
  });
  if (result.done) flushEmailsAfterResponse();
  return result;
}

/** Bekleyen daveti yeniden gönderir; eski bağlantı geçersiz olur. */
export async function resendInviteAction(eventId: string, userId: string) {
  const result = await run(eventId, "event.roles.assign", async (actor) => {
    await resendInviteForEvent(actor, userId);
    return mailNotice("Davet yeniden gönderildi; önceki bağlantı artık çalışmaz.", "Davet yenilendi ama e-posta gönderimi henüz açılmadı; açılınca gönderilecek.");
  });
  if (result.done) flushEmailsAfterResponse();
  return result;
}

/** Etkinliğe gelen rol isteğini onaylar ya da reddeder (organizatör rolü isteği yalnızca sistem yöneticisinde). */
export async function decideRoleRequestAction(eventId: string, requestId: string, decision: "approve" | "reject") {
  const result = await run(eventId, "event.roles.assign", async (actor) => {
    await decideRoleRequestForEvent(actor, requestId, decision, appUrl());
    return decision === "approve" ? "İstek onaylandı; rol verildi ve kişiye e-posta gitti." : "İstek reddedildi; kişiye e-posta gitti.";
  });
  if (result.done) flushEmailsAfterResponse();
  return result;
}

export async function removeRoleAction(eventId: string, assignmentId: string) {
  return run(eventId, "event.roles.assign", async (actor) => {
    await events.removeRole(actor, assignmentId);
    return "Rol kaldırıldı.";
  });
}

export async function saveThemeAction(eventId: string, _p: FormState, formData: FormData) {
  return run(eventId, "event.theme.edit", async (actor) => {
    const input = parseForm(themeSchema, formData);
    const homeLayout = layoutFromForm(formData);
    if (homeLayout.length === 0) {
      throw new ValidationError("Ana sayfada en az bir blok görünmeli.");
    }
    const publish = input.intent === "publish";
    const { version } = await events.saveTheme(actor, {
      primaryColor: input.primaryColor,
      secondaryColor: input.secondaryColor,
      fontFamily: input.fontFamily,
      homeLayout,
      publish,
    });
    return publish
      ? `Tema sürüm ${version} olarak kaydedildi ve yayına alındı.`
      : `Tema sürüm ${version} olarak taslak kaydedildi. Ön izleme bağlantısından bakabilirsiniz.`;
  });
}

export async function publishThemeAction(eventId: string, themeId: string) {
  return run(eventId, "event.theme.edit", async (actor) => {
    await events.publishThemeVersion(actor, themeId);
    return "Tema sürümü yayına alındı.";
  });
}

export async function addSponsorAction(eventId: string, _p: FormState, formData: FormData) {
  return run(eventId, "event.edit", async (actor) => {
    await events.addSponsor(actor, parseForm(sponsorSchema, formData));
    return "Sponsor eklendi.";
  });
}

export async function removeSponsorAction(eventId: string, sponsorId: string) {
  return run(eventId, "event.edit", async (actor) => {
    await events.removeSponsor(actor, sponsorId);
    return "Sponsor kaldırıldı.";
  });
}

export async function addFaqAction(eventId: string, _p: FormState, formData: FormData) {
  return run(eventId, "event.edit", async (actor) => {
    await events.addFaq(actor, parseForm(faqSchema, formData));
    return "Soru eklendi.";
  });
}

export async function removeFaqAction(eventId: string, faqId: string) {
  return run(eventId, "event.edit", async (actor) => {
    await events.removeFaq(actor, faqId);
    return "Soru kaldırıldı.";
  });
}

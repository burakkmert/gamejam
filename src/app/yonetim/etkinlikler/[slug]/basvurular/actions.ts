"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { appUrl } from "@/lib/app-url";
import type { EventActor, EventPermission } from "@/lib/authz/permissions";
import { requireEventPermission } from "@/lib/authz/server";
import { prisma } from "@/lib/db";
import { NotFoundError, ValidationError } from "@/lib/errors";
import { errorToFormState, parseForm, type FormState } from "@/lib/form-state";
import { flushEmailsAfterResponse } from "@/lib/mail/dispatch";
import { resendEmail } from "@/lib/mail/queue";
import { githubUsernameOf, refreshGithubProfile, saveReview, verifyStudent } from "@/modules/applications/evaluation";
import { applyRankingResults, manualDecision, rejectStudent } from "@/modules/applications/selection-service";
import { parseWeightsForm, reviewSchema } from "@/modules/applications/selection";

async function run(
  eventId: string,
  permission: EventPermission,
  work: (actor: EventActor) => Promise<string | undefined>,
  options: { emails?: boolean } = {},
): Promise<FormState> {
  let message: string | undefined;
  try {
    const actor = await requireEventPermission(eventId, permission);
    message = await work(actor);
  } catch (err) {
    return errorToFormState(err);
  }
  if (options.emails) flushEmailsAfterResponse();
  revalidatePath("/", "layout");
  return { done: true, message: message ?? "Kaydedildi." };
}

export async function saveReviewAction(eventId: string, applicationId: string, _p: FormState, formData: FormData) {
  return run(eventId, "applications.review", async (actor) => {
    await saveReview(actor, applicationId, parseForm(reviewSchema, formData));
    return "Puanınız kaydedildi.";
  });
}

export async function verifyStudentAction(eventId: string, applicationId: string, verified: boolean) {
  return run(eventId, "applications.review", async (actor) => {
    await verifyStudent(actor, applicationId, verified);
    return verified ? "Öğrencilik onaylandı." : "Onay kaldırıldı.";
  });
}

/** Kişisel e-postayla gelen başvuruda öğrencilik doğrulanamadı: başvuru reddedilir. */
export async function rejectStudentAction(eventId: string, applicationId: string) {
  return run(
    eventId,
    "applications.review",
    async (actor) => {
      await rejectStudent(actor, applicationId, appUrl());
      return "Öğrencilik doğrulanmadı; başvuru reddedildi.";
    },
    { emails: true },
  );
}

export async function refreshGithubAction(eventId: string, applicationId: string) {
  return run(eventId, "applications.review", async (actor) => {
    const application = await prisma.application.findFirst({ where: { id: applicationId, eventId: actor.eventId } });
    if (!application) throw new NotFoundError("Başvuru bulunamadı.");
    const username = githubUsernameOf(application.githubUrl);
    if (!username) throw new ValidationError("Bu başvuruda GitHub hesabı yok.");
    await refreshGithubProfile(username, actor.eventId);
    return "GitHub özeti güncellendi.";
  });
}

const decisionSchema = z.object({
  decision: z.enum(["ACCEPT", "RESERVE", "REJECT"], { error: "Karar seçin." }),
  reason: z.string().trim().max(1000, "En fazla 1000 karakter olabilir.").default(""),
});

export async function manualDecisionAction(eventId: string, applicationId: string, _p: FormState, formData: FormData) {
  return run(
    eventId,
    "applications.review",
    async (actor) => {
      const input = parseForm(decisionSchema, formData);
      await manualDecision(actor, applicationId, input.decision, input.reason, appUrl());
      return "Karar kaydedildi ve adaya e-posta kuyruğa eklendi.";
    },
    { emails: true },
  );
}

export async function applyResultsAction(eventId: string) {
  return run(
    eventId,
    "applications.review",
    async (actor) => {
      const s = await applyRankingResults(actor, appUrl());
      const failed = s.failed.length ? ` ${s.failed.length} işlem yapılamadı: ${[...new Set(s.failed)].join(" ")}` : "";
      return `${s.accepted} kabul, ${s.reserve} yedek, ${s.rejected} ret kararı uygulandı.${failed}`;
    },
    { emails: true },
  );
}

export async function resendEmailAction(eventId: string, emailId: string) {
  return run(
    eventId,
    "applications.review",
    async (actor) => {
      if (!(await resendEmail(emailId, actor.eventId))) throw new NotFoundError("E-posta bulunamadı.");
      return "E-posta yeniden gönderim sırasına alındı.";
    },
    { emails: true },
  );
}

const dictionarySchema = z.object({
  strong: z.string().default(""),
  weak: z.string().default(""),
});

const splitWords = (v: string) => [...new Set(v.split(",").map((w) => w.trim().toLowerCase()).filter(Boolean))];

export async function saveScoringAction(eventId: string, _p: FormState, formData: FormData) {
  return run(eventId, "event.edit", async (actor) => {
    const { weights, errors } = parseWeightsForm((name) => {
      const v = formData.get(name);
      return typeof v === "string" ? v : null;
    });
    if (Object.keys(errors).length > 0) throw new ValidationError("Ağırlıklar kaydedilmedi: her kategoride toplam 100 olmalı.", errors);
    const dict = parseForm(dictionarySchema, formData);
    const strong = splitWords(dict.strong);
    const weak = splitWords(dict.weak);
    if (strong.length === 0) throw new ValidationError("Güçlü kelime listesi boş olamaz.", { strong: ["En az bir kelime girin."] });
    await prisma.eventSettings.update({
      where: { eventId: actor.eventId },
      data: { scoringWeights: weights, gameKeywords: { strong, weak } },
    });
    await prisma.auditLog.create({
      data: {
        actorId: actor.userId,
        eventId: actor.eventId,
        action: "event.scoring_updated",
        entityType: "EventSettings",
        entityId: actor.eventId,
        after: { weights, strong, weak },
      },
    });
    return "Puanlama ayarları kaydedildi.";
  });
}

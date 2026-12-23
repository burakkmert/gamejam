"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import type { EventRole } from "@/generated/prisma/client";
import type { EventActor } from "@/lib/authz/permissions";
import { requireEventPermission } from "@/lib/authz/server";
import { appUrl } from "@/lib/app-url";
import { fromLocalInput } from "@/lib/datetime";
import { errorToFormState, parseForm, type FormState } from "@/lib/form-state";
import { flushEmailsAfterResponse } from "@/lib/mail/dispatch";
import { cancelAnnouncement, createAnnouncement, publishDueAnnouncements, resetTemplate, saveTemplate } from "@/modules/notify/service";
import { TEMPLATE_KEYS, type TemplateKey } from "@/modules/notify/template";

const ROLES: EventRole[] = ["ORGANIZER", "INSTRUCTOR", "ASSISTANT_INSTRUCTOR", "JURY", "PARTICIPANT", "APPLICANT"];

async function run(eventId: string, work: (actor: EventActor) => Promise<string>): Promise<FormState> {
  let message: string;
  try {
    const actor = await requireEventPermission(eventId, "announcements.manage");
    message = await work(actor);
  } catch (err) {
    return errorToFormState(err);
  }
  revalidatePath("/", "layout");
  return { done: true, message };
}

const announcementSchema = z.object({
  title: z.string().trim().min(3, "Başlık en az 3 karakter olmalı.").max(120, "Başlık en fazla 120 karakter olabilir."),
  body: z.string().trim().min(5, "Metni yazın.").max(5000, "En fazla 5000 karakter olabilir."),
  publishAt: z
    .string()
    .trim()
    .default("")
    .transform((v, ctx) => {
      if (!v) return null;
      const d = fromLocalInput(v);
      if (!d) {
        ctx.addIssue({ code: "custom", message: "Geçerli bir tarih girin." });
        return z.NEVER;
      }
      return d;
    }),
});

export async function createAnnouncementAction(eventId: string, _p: FormState, formData: FormData): Promise<FormState> {
  return run(eventId, async (actor) => {
    const input = parseForm(announcementSchema, formData);
    const audience = ROLES.filter((r) => formData.get(`role_${r}`) !== null);
    const announcement = await createAnnouncement(actor, { ...input, audience, sendEmail: formData.get("sendEmail") !== null });
    if (announcement.publishAt <= new Date()) {
      // Hemen yayınlanacaksa zamanlanmış işi beklemeden yayınla.
      await publishDueAnnouncements(appUrl());
      flushEmailsAfterResponse();
      return "Duyuru yayınlandı.";
    }
    return "Duyuru planlandı; zamanı gelince yayınlanacak.";
  });
}

export async function cancelAnnouncementAction(eventId: string, id: string): Promise<FormState> {
  return run(eventId, async (actor) => {
    await cancelAnnouncement(actor, id);
    return "Planlanan duyuru iptal edildi.";
  });
}

const templateSchema = z.object({
  subject: z.string().trim().min(3, "Konu en az 3 karakter olmalı.").max(200, "Konu en fazla 200 karakter olabilir."),
  body: z.string().trim().min(10, "Metin en az 10 karakter olmalı.").max(5000, "En fazla 5000 karakter olabilir."),
});

function templateKey(key: string): TemplateKey {
  if (!(TEMPLATE_KEYS as string[]).includes(key)) throw new Error("Geçersiz şablon");
  return key as TemplateKey;
}

export async function saveTemplateAction(eventId: string, key: string, _p: FormState, formData: FormData): Promise<FormState> {
  return run(eventId, async (actor) => {
    await saveTemplate(actor, templateKey(key), parseForm(templateSchema, formData));
    return "Şablon kaydedildi.";
  });
}

export async function resetTemplateAction(eventId: string, key: string): Promise<FormState> {
  return run(eventId, async (actor) => {
    await resetTemplate(actor, templateKey(key));
    return "Şablon varsayılana döndü.";
  });
}

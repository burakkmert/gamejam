"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import type { CertificateType } from "@/generated/prisma/client";
import { appUrl } from "@/lib/app-url";
import type { EventActor } from "@/lib/authz/permissions";
import { requireEventPermission } from "@/lib/authz/server";
import { errorToFormState, parseForm, type FormState } from "@/lib/form-state";
import { flushEmailsAfterResponse } from "@/lib/mail/dispatch";
import { CERTIFICATE_TYPE_LABELS } from "@/modules/certificates/rules";
import { defineCertificates, processCertificateQueue, revokeCertificate, saveTemplate, setRequiresSubmission } from "@/modules/certificates/service";

async function run(eventId: string, work: (actor: EventActor) => Promise<string>): Promise<FormState> {
  let message: string;
  try {
    const actor = await requireEventPermission(eventId, "certificates.manage");
    message = await work(actor);
  } catch (err) {
    return errorToFormState(err);
  }
  revalidatePath("/", "layout");
  return { done: true, message };
}

const text = (max: number) => z.string().trim().max(max, `En fazla ${max} karakter olabilir.`).default("");
const templateSchema = z.object({
  title: z.string().trim().min(2, "Başlık en az 2 karakter olmalı.").max(80, "En fazla 80 karakter olabilir."),
  body: z.string().trim().min(10, "Metin en az 10 karakter olmalı.").max(600, "En fazla 600 karakter olabilir."),
  signer1Name: text(60),
  signer1Title: text(80),
  signer2Name: text(60),
  signer2Title: text(80),
});

export async function saveCertificateTemplateAction(eventId: string, type: string, _p: FormState, formData: FormData): Promise<FormState> {
  return run(eventId, async (actor) => {
    if (!Object.hasOwn(CERTIFICATE_TYPE_LABELS, type)) throw new Error("Geçersiz belge türü");
    await saveTemplate(actor, type as CertificateType, parseForm(templateSchema, formData), formData.get("background"));
    return "Şablon kaydedildi. Yeni üretilen belgelerde kullanılır.";
  });
}

export async function requiresSubmissionAction(eventId: string, _p: FormState, formData: FormData): Promise<FormState> {
  return run(eventId, async (actor) => {
    await setRequiresSubmission(actor, formData.get("requiresSubmission") !== null);
    return "Koşul kaydedildi.";
  });
}

export async function defineCertificatesAction(eventId: string): Promise<FormState> {
  return run(eventId, async (actor) => {
    const { created, awardsSkipped } = await defineCertificates(actor);
    const { issued, failed } = await processCertificateQueue(appUrl());
    flushEmailsAfterResponse();
    return `${created} yeni belge tanımlandı; ${issued} PDF üretildi${failed ? `, ${failed} üretilemedi (tekrar denenecek)` : ""}.${awardsSkipped ? " Ödül belgeleri sonuçlar açıklandıktan sonra tanımlanabilir." : ""}`;
  });
}

export async function processQueueAction(eventId: string): Promise<FormState> {
  return run(eventId, async () => {
    const { issued, failed } = await processCertificateQueue(appUrl());
    flushEmailsAfterResponse();
    return `${issued} belge üretildi${failed ? `, ${failed} üretilemedi` : ""}.`;
  });
}

export async function revokeCertificateAction(eventId: string, certificateId: string, _p: FormState, formData: FormData): Promise<FormState> {
  return run(eventId, async (actor) => {
    const reason = formData.get("reason");
    await revokeCertificate(actor, certificateId, typeof reason === "string" ? reason : "");
    return "Belge iptal edildi. Doğrulama sayfasında geçersiz görünecek.";
  });
}

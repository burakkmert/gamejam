"use server";

import { revalidatePath } from "next/cache";
import QRCode from "qrcode";
import { z } from "zod";
import { appUrl } from "@/lib/app-url";
import type { EventActor, EventPermission } from "@/lib/authz/permissions";
import { requireEventPermission } from "@/lib/authz/server";
import { errorToFormState, parseForm, type FormState } from "@/lib/form-state";
import { isFilled } from "@/lib/storage/files";
import { createQrToken, nextRefreshAt, qrSecret } from "@/modules/trainings/qr-token";
import { answerSchema, materialLinkSchema, questionSchema, ratingSchema } from "@/modules/trainings/rules";
import { addMaterial, answerQuestion, askQuestion, rateSession, setAttendance } from "@/modules/trainings/service";

async function run(
  eventId: string,
  permission: EventPermission,
  work: (actor: EventActor) => Promise<string>,
): Promise<FormState> {
  let message: string;
  try {
    const actor = await requireEventPermission(eventId, permission);
    message = await work(actor);
  } catch (err) {
    return errorToFormState(err);
  }
  revalidatePath("/", "layout");
  return { done: true, message };
}

export async function addMaterialAction(eventId: string, sessionId: string, _p: FormState, formData: FormData) {
  return run(eventId, "trainings.materials.upload", async (actor) => {
    const input = parseForm(materialLinkSchema, formData);
    const file = formData.get("file");
    await addMaterial(actor, sessionId, { ...input, file: isFilled(file) ? file : null });
    return "Materyal eklendi.";
  });
}

export async function askQuestionAction(eventId: string, sessionId: string, _p: FormState, formData: FormData) {
  return run(eventId, "trainings.questions.ask", async (actor) => {
    await askQuestion(actor, sessionId, parseForm(questionSchema, formData).body);
    return "Sorunuz eğitmene iletildi.";
  });
}

export async function answerQuestionAction(eventId: string, questionId: string, _p: FormState, formData: FormData) {
  return run(eventId, "trainings.questions.answer", async (actor) => {
    await answerQuestion(actor, questionId, parseForm(answerSchema, formData).answer);
    return "Cevap kaydedildi.";
  });
}

export async function rateSessionAction(eventId: string, sessionId: string, _p: FormState, formData: FormData) {
  return run(eventId, "trainings.view", async (actor) => {
    await rateSession(actor, sessionId, parseForm(ratingSchema, formData));
    return "Değerlendirmeniz için teşekkürler.";
  });
}

const attendanceSchema = z.object({
  status: z.enum(["PRESENT", "LATE", "EXCUSED", "ABSENT"], { error: "Durum seçin." }),
});

export async function setAttendanceAction(eventId: string, sessionId: string, userId: string, _p: FormState, formData: FormData) {
  return run(eventId, "attendance.take", async (actor) => {
    await setAttendance(actor, sessionId, userId, parseForm(attendanceSchema, formData).status);
    return "Kaydedildi.";
  });
}

/** Ekrandaki QR'ın yenisi. Yalnızca yoklama alma izni olan kişi üretebilir. */
export async function qrCodeAction(eventId: string, sessionId: string): Promise<{ svg: string; refreshAt: number } | { error: string }> {
  try {
    await requireEventPermission(eventId, "attendance.take");
  } catch {
    return { error: "Yetkiniz yok." };
  }
  const token = createQrToken(qrSecret(), sessionId);
  const svg = await QRCode.toString(`${appUrl()}/yoklama?t=${encodeURIComponent(token)}`, {
    type: "svg",
    margin: 1,
    errorCorrectionLevel: "M",
  });
  return { svg, refreshAt: nextRefreshAt().getTime() };
}

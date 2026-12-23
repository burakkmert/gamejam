// Başvuru formundaki dinamik alanların yönetimi (organizatör).

import { z } from "zod";
import { audit } from "@/lib/audit";
import type { EventActor } from "@/lib/authz/permissions";
import { prisma } from "@/lib/db";
import { NotFoundError } from "@/lib/errors";

export const formFieldSchema = z
  .object({
    label: z.string().trim().min(3, "Soru metnini girin.").max(200, "En fazla 200 karakter olabilir."),
    type: z.enum(["TEXT", "TEXTAREA", "NUMBER", "URL", "SELECT", "CHECKBOX"], { error: "Alan türü seçin." }),
    required: z
      .string()
      .optional()
      .transform((v) => v === "on"),
    options: z
      .string()
      .trim()
      .default("")
      .transform((v) => [...new Set(v.split(",").map((o) => o.trim()).filter(Boolean))]),
  })
  .superRefine((f, ctx) => {
    if (f.type === "SELECT" && f.options.length < 2) {
      ctx.addIssue({ code: "custom", path: ["options"], message: "Seçenek listesi için en az iki seçenek girin (virgülle ayırın)." });
    }
  });

export async function addFormField(actor: EventActor, input: z.infer<typeof formFieldSchema>) {
  const order = await prisma.applicationFormField.count({ where: { eventId: actor.eventId } });
  const field = await prisma.applicationFormField.create({
    data: {
      eventId: actor.eventId,
      label: input.label,
      type: input.type,
      required: input.required,
      options: input.type === "SELECT" ? input.options : [],
      order,
    },
  });
  await audit({
    actorId: actor.userId,
    eventId: actor.eventId,
    action: "application_form.field_added",
    entityType: "ApplicationFormField",
    entityId: field.id,
    after: input,
  });
}

/** Zorunluluğu değiştirir ya da alanı formdan kaldırır. Kaldırılan alanın eski cevapları korunur. */
export async function updateFormField(actor: EventActor, fieldId: string, change: { required?: boolean; isActive?: boolean }) {
  const result = await prisma.applicationFormField.updateMany({
    where: { id: fieldId, eventId: actor.eventId },
    data: change,
  });
  if (result.count === 0) throw new NotFoundError("Alan bulunamadı.");
  await audit({
    actorId: actor.userId,
    eventId: actor.eventId,
    action: "application_form.field_updated",
    entityType: "ApplicationFormField",
    entityId: fieldId,
    after: change,
  });
}

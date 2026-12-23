"use server";

import { revalidatePath } from "next/cache";
import { requireEventPermission } from "@/lib/authz/server";
import { errorToFormState, parseForm, type FormState } from "@/lib/form-state";
import { resolveSchema } from "@/modules/jam/rules";
import { claimTicket, resolveTicket } from "@/modules/jam/service";

export async function claimTicketAction(eventId: string, ticketId: string): Promise<FormState> {
  try {
    const actor = await requireEventPermission(eventId, "support.handle");
    await claimTicket(actor, ticketId);
  } catch (err) {
    return errorToFormState(err);
  }
  revalidatePath("/", "layout");
  return { done: true, message: "Talebi üstlendiniz." };
}

export async function resolveTicketAction(eventId: string, ticketId: string, _p: FormState, formData: FormData): Promise<FormState> {
  try {
    const actor = await requireEventPermission(eventId, "support.handle");
    await resolveTicket(actor, ticketId, parseForm(resolveSchema, formData).resolution);
  } catch (err) {
    return errorToFormState(err);
  }
  revalidatePath("/", "layout");
  return { done: true, message: "Talep çözüldü olarak kapatıldı." };
}

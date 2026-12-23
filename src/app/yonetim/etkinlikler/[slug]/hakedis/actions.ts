"use server";

import { revalidatePath } from "next/cache";
import type { EventActor } from "@/lib/authz/permissions";
import { requireEventPermission } from "@/lib/authz/server";
import { errorToFormState, parseForm, type FormState } from "@/lib/form-state";
import { actualMinutesSchema, adjustmentSchema, paidSchema, rateCardSchema } from "@/modules/payouts/rules";
import { addAdjustment, addRateCard, approveSessionPayouts, markPaid, recordActualMinutes } from "@/modules/payouts/service";

async function run(eventId: string, work: (actor: EventActor) => Promise<string>): Promise<FormState> {
  let message: string;
  try {
    const actor = await requireEventPermission(eventId, "payouts.manage");
    message = await work(actor);
  } catch (err) {
    return errorToFormState(err);
  }
  revalidatePath("/", "layout");
  return { done: true, message };
}

export async function addRateCardAction(eventId: string, _p: FormState, formData: FormData): Promise<FormState> {
  return run(eventId, async (actor) => {
    await addRateCard(actor, parseForm(rateCardSchema, formData));
    return "Tarife eklendi. Yeni onaylarda bu tarife kullanılır; onaylanmış hakedişler değişmez.";
  });
}

export async function recordMinutesAction(eventId: string, sessionId: string, _p: FormState, formData: FormData): Promise<FormState> {
  return run(eventId, async (actor) => {
    const { actualMinutes } = parseForm(actualMinutesSchema, formData);
    await recordActualMinutes(actor, sessionId, actualMinutes);
    return "Gerçekleşen süre kaydedildi; hakedişler onay bekliyor.";
  });
}

export async function approveSessionAction(eventId: string, sessionId: string): Promise<FormState> {
  return run(eventId, async (actor) => {
    const count = await approveSessionPayouts(actor, sessionId);
    return `${count} hakediş onaylandı. Tutarlar artık değiştirilemez.`;
  });
}

export async function markPaidAction(eventId: string, payoutId: string, _p: FormState, formData: FormData): Promise<FormState> {
  return run(eventId, async (actor) => {
    await markPaid(actor, payoutId, parseForm(paidSchema, formData).paymentNote);
    return "Ödendi olarak işaretlendi.";
  });
}

export async function adjustmentAction(eventId: string, payoutId: string, _p: FormState, formData: FormData): Promise<FormState> {
  return run(eventId, async (actor) => {
    await addAdjustment(actor, payoutId, parseForm(adjustmentSchema, formData));
    return "Düzeltme kaydı eklendi.";
  });
}

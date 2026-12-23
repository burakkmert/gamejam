"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import type { EventActor } from "@/lib/authz/permissions";
import { requireEventPermission } from "@/lib/authz/server";
import { errorToFormState, parseForm, type FormState } from "@/lib/form-state";
import { readCriteriaForm } from "@/modules/jury/rules";
import { addAwardCategory, assignAll, deleteAwardCategory, saveCriteria, setJuryAssignments, setManualWinner, setTieBreak } from "@/modules/jury/service";

async function run(eventId: string, work: (actor: EventActor) => Promise<string>): Promise<FormState> {
  let message: string;
  try {
    const actor = await requireEventPermission(eventId, "jury.manage");
    message = await work(actor);
  } catch (err) {
    return errorToFormState(err);
  }
  revalidatePath("/", "layout");
  return { done: true, message };
}

const str = (formData: FormData, name: string) => {
  const v = formData.get(name);
  return typeof v === "string" ? v : null;
};

export async function saveCriteriaAction(eventId: string, _p: FormState, formData: FormData): Promise<FormState> {
  return run(eventId, async (actor) => {
    await saveCriteria(actor, readCriteriaForm((n) => str(formData, n)));
    return "Kriterler kaydedildi.";
  });
}

export async function tieBreakAction(eventId: string, _p: FormState, formData: FormData): Promise<FormState> {
  return run(eventId, async (actor) => {
    await setTieBreak(actor, str(formData, "criterionId") ?? "");
    return "Eşitlik kuralı kaydedildi.";
  });
}

export async function assignAllAction(eventId: string): Promise<FormState> {
  return run(eventId, async (actor) => `${await assignAll(actor)} yeni atama yapıldı.`);
}

export async function juryAssignmentsAction(eventId: string, juryUserId: string, _p: FormState, formData: FormData): Promise<FormState> {
  return run(eventId, async (actor) => {
    const gameIds = [...formData.keys()].filter((k) => k.startsWith("game_")).map((k) => k.slice("game_".length));
    await setJuryAssignments(actor, juryUserId, gameIds);
    return "Atamalar kaydedildi.";
  });
}

const awardSchema = z
  .object({
    name: z.string().trim().min(2, "Ödül adı en az 2 karakter olmalı.").max(80, "Ödül adı en fazla 80 karakter olabilir."),
    kind: z.enum(["JURY_RANK", "PUBLIC_VOTE", "MANUAL"], { error: "Tür seçin." }),
    rank: z.string().trim().default(""),
  })
  .transform((v, ctx) => {
    const rank = v.rank === "" ? null : Number(v.rank);
    if (v.kind === "JURY_RANK" && (rank === null || !Number.isInteger(rank) || rank < 1 || rank > 20)) {
      ctx.addIssue({ code: "custom", message: "Sıra 1–20 arası olmalı.", path: ["rank"] });
      return z.NEVER;
    }
    return { name: v.name, kind: v.kind, rank };
  });

export async function addAwardAction(eventId: string, _p: FormState, formData: FormData): Promise<FormState> {
  return run(eventId, async (actor) => {
    await addAwardCategory(actor, parseForm(awardSchema, formData));
    return "Ödül kategorisi eklendi.";
  });
}

export async function manualWinnerAction(eventId: string, awardId: string, _p: FormState, formData: FormData): Promise<FormState> {
  return run(eventId, async (actor) => {
    await setManualWinner(actor, awardId, str(formData, "gameId") ?? "");
    return "Kazanan kaydedildi.";
  });
}

export async function deleteAwardAction(eventId: string, awardId: string): Promise<FormState> {
  return run(eventId, async (actor) => {
    await deleteAwardCategory(actor, awardId);
    return "Ödül kategorisi silindi.";
  });
}

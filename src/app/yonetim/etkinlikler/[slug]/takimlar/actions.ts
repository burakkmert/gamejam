"use server";

import { revalidatePath } from "next/cache";
import type { EventActor } from "@/lib/authz/permissions";
import { requireEventPermission } from "@/lib/authz/server";
import { errorToFormState, parseForm, type FormState } from "@/lib/form-state";
import { addMemberSchema, moveMemberSchema, removeMemberSchema, teamSettingsSchema } from "@/modules/teams/rules";
import { addMember, applyRun, createPreviewRun, moveMember, removeMember, saveTeamSettings } from "@/modules/teams/service";

async function run(eventId: string, work: (actor: EventActor) => Promise<string>): Promise<FormState> {
  let message: string;
  try {
    const actor = await requireEventPermission(eventId, "teams.manage");
    message = await work(actor);
  } catch (err) {
    return errorToFormState(err);
  }
  revalidatePath("/", "layout");
  return { done: true, message };
}

export async function saveTeamSettingsAction(eventId: string, _p: FormState, formData: FormData): Promise<FormState> {
  return run(eventId, async (actor) => {
    await saveTeamSettings(actor, parseForm(teamSettingsSchema, formData));
    return "Takım ayarları kaydedildi.";
  });
}

export async function previewTeamsAction(eventId: string): Promise<FormState> {
  return run(eventId, async (actor) => {
    await createPreviewRun(actor);
    return "Yeni önizleme oluşturuldu. Uygunsa onaylayın, değilse yeniden oluşturun.";
  });
}

export async function applyRunAction(eventId: string, runId: string): Promise<FormState> {
  return run(eventId, async (actor) => {
    const count = await applyRun(actor, runId);
    return `${count} takım kuruldu.`;
  });
}

export async function moveMemberAction(eventId: string, _p: FormState, formData: FormData): Promise<FormState> {
  return run(eventId, async (actor) => {
    await moveMember(actor, parseForm(moveMemberSchema, formData));
    return "Üye taşındı ve değişiklik kaydına yazıldı.";
  });
}

export async function removeMemberAction(eventId: string, _p: FormState, formData: FormData): Promise<FormState> {
  return run(eventId, async (actor) => {
    await removeMember(actor, parseForm(removeMemberSchema, formData));
    return "Üye takımdan çıkarıldı; takım alanına erişimi kapandı.";
  });
}

export async function addMemberAction(eventId: string, _p: FormState, formData: FormData): Promise<FormState> {
  return run(eventId, async (actor) => {
    await addMember(actor, parseForm(addMemberSchema, formData));
    return "Üye takıma eklendi.";
  });
}

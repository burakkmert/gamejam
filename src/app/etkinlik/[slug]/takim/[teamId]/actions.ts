"use server";

import { revalidatePath } from "next/cache";
import type { EventActor, EventPermission } from "@/lib/authz/permissions";
import { requireEventPermission } from "@/lib/authz/server";
import { errorToFormState, parseForm, type FormState } from "@/lib/form-state";
import { assignSchema, devlogSchema, taskSchema, taskStatusSchema, ticketSchema } from "@/modules/jam/rules";
import { openTicket } from "@/modules/jam/service";
import { teamProfileSchema } from "@/modules/teams/rules";
import { addDevlog, addTask, assignTask, setTaskStatus, updateTeamProfile } from "@/modules/teams/service";

// Üyelik her işlemde veritabanından yeniden kontrol edilir (servis katmanında):
// takımdan çıkarılan kişinin açık kalmış sayfasından gelen istek de reddedilir.
async function run(eventId: string, permission: EventPermission, work: (actor: EventActor) => Promise<string>): Promise<FormState> {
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

export async function updateTeamAction(eventId: string, teamId: string, _p: FormState, formData: FormData): Promise<FormState> {
  return run(eventId, "teams.view", async (actor) => {
    await updateTeamProfile(actor, teamId, parseForm(teamProfileSchema, formData), formData.get("logo"));
    return "Takım profili güncellendi.";
  });
}

export async function addTaskAction(eventId: string, teamId: string, _p: FormState, formData: FormData): Promise<FormState> {
  return run(eventId, "teams.view", async (actor) => {
    await addTask(actor, teamId, parseForm(taskSchema, formData));
    return "Görev eklendi.";
  });
}

export async function taskStatusAction(eventId: string, taskId: string, _p: FormState, formData: FormData): Promise<FormState> {
  return run(eventId, "teams.view", async (actor) => {
    await setTaskStatus(actor, taskId, parseForm(taskStatusSchema, formData).status);
    return "Görev taşındı.";
  });
}

export async function assignTaskAction(eventId: string, taskId: string, _p: FormState, formData: FormData): Promise<FormState> {
  return run(eventId, "teams.view", async (actor) => {
    await assignTask(actor, taskId, parseForm(assignSchema, formData).assigneeId);
    return "Görev ataması güncellendi.";
  });
}

export async function addDevlogAction(eventId: string, teamId: string, _p: FormState, formData: FormData): Promise<FormState> {
  return run(eventId, "teams.view", async (actor) => {
    await addDevlog(actor, teamId, parseForm(devlogSchema, formData));
    return "Devlog yayınlandı.";
  });
}

export async function openTicketAction(eventId: string, teamId: string, _p: FormState, formData: FormData): Promise<FormState> {
  return run(eventId, "support.request", async (actor) => {
    await openTicket(actor, teamId, parseForm(ticketSchema, formData));
    return "Destek talebi açıldı. Eğitmenler üstlendiğinde burada görünecek.";
  });
}

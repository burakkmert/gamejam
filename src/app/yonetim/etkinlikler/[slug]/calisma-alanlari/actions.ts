"use server";

// Çalışma alanları (salonlar): ekleme, düzenleme, silme, takım atama ve otomatik dağıtım.
// Hepsi teams.manage izni ister; arşivlenmiş etkinlikte bu izin kapalıdır (salt okunur).

import { revalidatePath } from "next/cache";
import type { EventActor } from "@/lib/authz/permissions";
import { requireEventPermission } from "@/lib/authz/server";
import { errorToFormState, parseForm, type FormState } from "@/lib/form-state";
import { distributeSchema, workspaceSchema } from "@/modules/workspaces/rules";
import * as spaces from "@/modules/workspaces/service";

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

export async function addWorkspaceAction(eventId: string, _p: FormState, formData: FormData) {
  return run(eventId, async (actor) => {
    await spaces.addWorkspace(actor, parseForm(workspaceSchema, formData));
    return "Salon eklendi.";
  });
}

export async function updateWorkspaceAction(eventId: string, workspaceId: string, _p: FormState, formData: FormData) {
  return run(eventId, async (actor) => {
    await spaces.updateWorkspace(actor, workspaceId, parseForm(workspaceSchema, formData));
    return "Salon güncellendi.";
  });
}

export async function removeWorkspaceAction(eventId: string, workspaceId: string) {
  return run(eventId, async (actor) => {
    await spaces.removeWorkspace(actor, workspaceId);
    return "Salon silindi; içindeki takımlar atanmamış duruma geçti.";
  });
}

export async function assignTeamAction(eventId: string, teamId: string, _p: FormState, formData: FormData) {
  return run(eventId, async (actor) => {
    const raw = String(formData.get("workspaceId") ?? "");
    await spaces.assignTeam(actor, teamId, raw === "" ? null : raw);
    return raw === "" ? "Takım salondan çıkarıldı." : "Takım salona atandı.";
  });
}

export async function autoDistributeAction(eventId: string, _p: FormState, formData: FormData) {
  return run(eventId, async (actor) => {
    const { keepExisting } = parseForm(distributeSchema, formData);
    const r = await spaces.autoDistribute(actor, keepExisting);
    return r.unplaced === 0
      ? `Bütün takımlar yerleşti (${r.placed} takım, ${r.moved} değişiklik).`
      : `${r.placed} takım yerleşti; ${r.unplaced} takım hiçbir salona sığmadı. Kapasite ekleyin ya da elle atayın.`;
  });
}

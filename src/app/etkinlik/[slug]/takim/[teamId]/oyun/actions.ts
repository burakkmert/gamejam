"use server";

import { revalidatePath } from "next/cache";
import type { EventActor } from "@/lib/authz/permissions";
import { requireEventPermission } from "@/lib/authz/server";
import { prisma } from "@/lib/db";
import { errorToFormState, parseForm, type FormState } from "@/lib/form-state";
import { finalizeSchema, gameSchema, linkVersionSchema, parseCredits, versionNoteSchema } from "@/modules/games/rules";
import { addHtml5Version, addLinkVersion, finalizeGame, saveGame } from "@/modules/games/service";

// Süre, üyelik ve kilit kontrolleri serviste, sunucu saatiyle yapılır (kabul testi 13).
async function run(eventId: string, work: (actor: EventActor) => Promise<string>): Promise<FormState> {
  let message: string;
  try {
    const actor = await requireEventPermission(eventId, "submissions.submit");
    message = await work(actor);
  } catch (err) {
    return errorToFormState(err);
  }
  revalidatePath("/", "layout");
  return { done: true, message };
}

export async function saveGameAction(eventId: string, teamId: string, _p: FormState, formData: FormData): Promise<FormState> {
  return run(eventId, async (actor) => {
    const members = await prisma.teamMember.findMany({ where: { teamId }, select: { userId: true } });
    const credits = parseCredits((name) => {
      const v = formData.get(name);
      return typeof v === "string" ? v : null;
    }, members.map((m) => m.userId));
    await saveGame(actor, teamId, parseForm(gameSchema, formData), credits, {
      cover: formData.get("cover"),
      screenshots: [formData.get("screenshot1"), formData.get("screenshot2"), formData.get("screenshot3")].filter(
        (v): v is FormDataEntryValue => v !== null,
      ),
    });
    return "Oyun bilgileri kaydedildi.";
  });
}

export async function uploadHtml5Action(eventId: string, teamId: string, _p: FormState, formData: FormData): Promise<FormState> {
  return run(eventId, async (actor) => {
    const { note } = parseForm(versionNoteSchema, formData);
    const version = await addHtml5Version(actor, teamId, formData.get("zip"), note);
    return `Sürüm ${version.number} yüklendi (${version.fileCount} dosya).`;
  });
}

export async function addLinkAction(eventId: string, teamId: string, _p: FormState, formData: FormData): Promise<FormState> {
  return run(eventId, async (actor) => {
    const version = await addLinkVersion(actor, teamId, parseForm(linkVersionSchema, formData));
    return `Sürüm ${version.number} eklendi.`;
  });
}

export async function finalizeAction(eventId: string, teamId: string, _p: FormState, formData: FormData): Promise<FormState> {
  return run(eventId, async (actor) => {
    await finalizeGame(actor, teamId, parseForm(finalizeSchema, formData).versionId);
    return "Jüriye gidecek sürüm kesinleşti. Oyun artık değiştirilemez.";
  });
}

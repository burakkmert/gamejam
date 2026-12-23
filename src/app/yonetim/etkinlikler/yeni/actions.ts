"use server";

import { redirect } from "next/navigation";
import { requireSystemPermission } from "@/lib/authz/server";
import { errorToFormState, parseForm, type FormState } from "@/lib/form-state";
import { createEventSchema } from "@/modules/events/event.schema";
import { createEvent } from "@/modules/events/service";

export async function createEventAction(_p: FormState, formData: FormData): Promise<FormState> {
  let slug = "";
  try {
    const actor = await requireSystemPermission("system.events.create");
    ({ slug } = await createEvent(actor, parseForm(createEventSchema, formData)));
  } catch (err) {
    return errorToFormState(err);
  }
  redirect(`/yonetim/etkinlikler/${slug}`);
}

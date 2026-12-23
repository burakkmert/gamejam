// Etkinlik üyelerinin (katılımcı, eğitmen, organizatör) sayfalarına giriş kontrolü.

import { notFound, redirect } from "next/navigation";
import { getCurrentSession } from "@/lib/auth/server";
import { can, type EventActor, type EventPermission } from "@/lib/authz/permissions";
import { getEventActor } from "@/lib/authz/server";
import { NotFoundError } from "@/lib/errors";
import { getEventBySlug } from "@/modules/events/queries";

/**
 * Giriş yapılmamışsa giriş sayfasına, etkinlikte rolü yoksa 404'e yönlendirir.
 * İzin yoksa `allowed: false` döner.
 */
export async function loadEventMember(slug: string, permission: EventPermission) {
  const event = await getEventBySlug(slug);
  if (!event) notFound();
  if (!(await getCurrentSession())) redirect("/giris");
  let actor: EventActor;
  try {
    actor = await getEventActor(event.id);
  } catch (err) {
    if (err instanceof NotFoundError) notFound();
    throw err;
  }
  return { event, actor, allowed: can(actor, permission), canDo: (p: EventPermission) => can(actor, p) };
}

// Etkinlik yönetim sayfalarının giriş kontrolü (sunucu bileşenlerinde kullanılır).

import { notFound } from "next/navigation";
import { can, type EventActor, type EventPermission } from "@/lib/authz/permissions";
import { getEventActor } from "@/lib/authz/server";
import { NotFoundError } from "@/lib/errors";
import { getEventBySlug } from "./queries";

/**
 * Etkinliği adresinden bulur ve kullanıcının yönetim sayfalarını görme iznini kontrol eder.
 * Etkinlik yoksa ya da kullanıcının o etkinlikte rolü yoksa 404 sayfası gösterilir.
 * Rolü var ama yönetim izni yoksa { allowed: false } döner; sayfa "yetkiniz yok" mesajı gösterir.
 */
export async function loadManagedEvent(slug: string) {
  const event = await getEventBySlug(slug);
  if (!event) notFound();

  let actor: EventActor;
  try {
    actor = await getEventActor(event.id);
  } catch (err) {
    if (err instanceof NotFoundError) notFound();
    throw err;
  }

  return {
    event,
    actor,
    allowed: can(actor, "event.admin.view"),
    /** Bu sayfadaki değişiklik iznini sorar; arşivlenmiş etkinlikte değişiklik izinleri kapalıdır. */
    canDo: (permission: EventPermission) => can(actor, permission),
  };
}

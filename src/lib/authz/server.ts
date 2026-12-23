// Yetki kontrolünün sunucu tarafı: oturumdaki kullanıcının bir etkinlikteki
// rollerini veritabanından okur ve permissions.ts kurallarını uygular.
// Kullanım (sayfa ya da form işlemi içinde):
//
//   const actor = await requireEventPermission(eventId, "applications.review");

import { cache } from "react";
import { requireUser } from "@/lib/auth/server";
import { prisma } from "@/lib/db";
import { NotFoundError } from "@/lib/errors";
import {
  authorize,
  authorizeSystem,
  type EventActor,
  type EventPermission,
  type SystemActor,
  type SystemPermission,
} from "./permissions";

/**
 * Giriş yapmış kullanıcının etkinlikteki durumunu döndürür.
 * Etkinlik yoksa ya da kullanıcının o etkinlikte hiçbir rolü yoksa 404 verir;
 * böylece başka bir etkinliğin varlığı bile dışarı sızmaz.
 */
export const getEventActor = cache(async (eventId: string): Promise<EventActor> => {
  const user = await requireUser();
  const event = await prisma.event.findUnique({
    where: { id: eventId },
    select: {
      id: true,
      status: true,
      roleAssignments: { where: { userId: user.id }, select: { role: true } },
    },
  });
  if (!event) throw new NotFoundError("Etkinlik bulunamadı.");

  const roles = event.roleAssignments.map((r) => r.role);
  if (!user.isSystemAdmin && roles.length === 0) throw new NotFoundError("Etkinlik bulunamadı.");

  return {
    userId: user.id,
    isSystemAdmin: user.isSystemAdmin,
    eventId: event.id,
    eventStatus: event.status,
    roles,
  };
});

/** Etkinlikte izin yoksa 403, etkinliğe hiç erişimi yoksa 404 fırlatır. */
export async function requireEventPermission(
  eventId: string,
  permission: EventPermission,
): Promise<EventActor> {
  const actor = await getEventActor(eventId);
  authorize(actor, permission);
  return actor;
}

export async function requireSystemPermission(permission: SystemPermission): Promise<SystemActor> {
  const user = await requireUser();
  const actor = { userId: user.id, isSystemAdmin: user.isSystemAdmin };
  authorizeSystem(actor, permission);
  return actor;
}

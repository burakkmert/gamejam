// Giriş yapan kişinin rol görünümü (sunucu). Panel, profil, üst menü, telefon menüsü ve ana sayfadaki oda
// bu tek fonksiyonu kullanır. Kurallar role-view-rules.ts içindedir. Bu bir görünüm hesabıdır; yetki
// kontrollerinin yerine geçmez.

import { cache } from "react";
import { getCurrentSession } from "@/lib/auth/server";
import { prisma } from "@/lib/db";
import { getFeaturedEvent } from "@/modules/events/queries";
import { computeRoleView, GUEST_VIEW, type RoleView } from "./role-view-rules";

export type { RoleView } from "./role-view-rules";

export const getRoleView = cache(async (): Promise<RoleView> => {
  const session = await getCurrentSession();
  if (!session) return GUEST_VIEW;
  return roleViewFor(session.user.id, session.user.isSystemAdmin);
});

export async function roleViewFor(userId: string, isSystemAdmin: boolean): Promise<RoleView> {
  const [roles, roleRequests, featured] = await Promise.all([
    prisma.eventRoleAssignment.findMany({
      where: { userId },
      select: { role: true, event: { select: { slug: true, name: true, status: true, year: true } } },
    }),
    prisma.roleRequest.findMany({ where: { userId }, select: { status: true } }),
    getFeaturedEvent(),
  ]);
  return computeRoleView({ signedIn: true, isSystemAdmin, roles, roleRequests, featuredSlug: featured?.slug ?? null });
}

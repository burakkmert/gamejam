// Etkinliğin gösterilecek tema sürümü (sunucu). Ziyaretçi her zaman etkinliğin yayınlanmış (aktif) sürümünü görür;
// sonradan eklenen taslak sürümler ve başka etkinliğin temaları sonucu değiştirmez. Arşivlenen etkinlik de
// kendi aktif sürümüyle kalır. Ön izlemede (yalnızca tema düzenleme yetkisi olan kişi) son sürüm gösterilir.

import { cache } from "react";
import { prisma } from "@/lib/db";
import { resolveEventTheme } from "@/modules/archive/rules";

export const loadEventTheme = cache(async (event: { id: string; activeThemeId: string | null }, preview = false) => {
  if (preview) return prisma.eventTheme.findFirst({ where: { eventId: event.id }, orderBy: { version: "desc" } });
  if (!event.activeThemeId) return null;
  const active = await prisma.eventTheme.findUnique({ where: { id: event.activeThemeId } });
  return resolveEventTheme(event, active ? [active] : []);
});

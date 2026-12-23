// Etkinlik okuma işlemleri (sunucu).

import { cache } from "react";
import type { EventPhaseType } from "@/generated/prisma/client";
import type { AuthUser } from "@/lib/auth/session";
import { prisma } from "@/lib/db";
import { pickFeatured } from "./featured";
import { isPhaseOpenAt } from "./phases";
import { parseHomeLayout } from "./theme";

export const getEventBySlug = cache(async (slug: string) => {
  return prisma.event.findUnique({ where: { slug } });
});

/**
 * Bir aşamanın şu an açık olup olmadığı. Başvuru, teslim, oylama gibi işlemler
 * bu kontrolden geçer: isPhaseOpen(eventId, "APPLICATION").
 */
export async function isPhaseOpen(eventId: string, type: EventPhaseType, now: Date = new Date()): Promise<boolean> {
  const phase = await prisma.eventPhase.findUnique({ where: { eventId_type: { eventId, type } } });
  return phase ? isPhaseOpenAt([phase], type, now) : false;
}

/** Yönetim listesinde görünecek etkinlikler: sistem yöneticisine hepsi, diğerlerine organizatör oldukları. */
export async function listManagedEvents(user: AuthUser) {
  return prisma.event.findMany({
    where: user.isSystemAdmin
      ? {}
      : { roleAssignments: { some: { userId: user.id, role: "ORGANIZER" } } },
    orderBy: [{ year: "desc" }, { createdAt: "desc" }],
    select: { id: true, slug: true, name: true, year: true, status: true },
  });
}

/** Herkese açık etkinlik listesi (yayında ve arşivdekiler). */
export async function listPublicEvents() {
  return prisma.event.findMany({
    where: { status: { in: ["PUBLISHED", "ARCHIVED"] } },
    orderBy: [{ year: "desc" }, { createdAt: "desc" }],
    select: { slug: true, name: true, year: true, status: true, description: true },
  });
}

/** Etkinlik ana sayfası için gereken her şey. */
export async function getEventPageData(eventId: string) {
  const [phases, sponsors, faqs, people] = await Promise.all([
    prisma.eventPhase.findMany({ where: { eventId } }),
    // Sponsorluk tutarları ve katkı türü yönetime özeldir; herkese açık sayfa yalnızca bu alanları alır.
    prisma.eventSponsor.findMany({
      where: { eventId },
      select: { id: true, name: true, url: true, tier: true, logoFileId: true },
      orderBy: [{ order: "asc" }, { createdAt: "asc" }],
    }),
    prisma.eventFaq.findMany({ where: { eventId }, orderBy: [{ order: "asc" }, { createdAt: "asc" }] }),
    prisma.eventRoleAssignment.findMany({
      where: { eventId, role: { in: ["ORGANIZER", "INSTRUCTOR", "ASSISTANT_INSTRUCTOR"] } },
      // Herkese açık sayfada yalnızca ad gösterilir; e-posta gibi kişisel bilgiler seçilmez.
      select: { role: true, user: { select: { id: true, name: true } } },
      orderBy: { createdAt: "asc" },
    }),
  ]);
  return { phases, sponsors, faqs, people };
}

/**
 * Ana sayfa ve üst menüde öne çıkan etkinlik (yayındakiler arasından, featured.ts kuralıyla).
 * Aynı istekte başlık ve ana sayfa birlikte çağırdığı için React cache ile tek sorgu yapılır.
 * Çağıran, önce connection() ya da çerez okuyarak isteği dinamik hale getirmelidir.
 */
export const getFeaturedEvent = cache(async () => {
  const events = await prisma.event.findMany({
    where: { status: "PUBLISHED" },
    select: {
      id: true,
      slug: true,
      name: true,
      year: true,
      createdAt: true,
      phases: { select: { type: true, startsAt: true, endsAt: true } },
      settings: { select: { programmerQuota: true, designerQuota: true } },
      activeTheme: { select: { homeLayout: true } },
    },
  });
  const featured = pickFeatured(events, new Date());
  if (!featured) return null;
  // Takvim bloğu organizatörün seçtiği düzende gizli olabilir; bağlantılar buna göre kurulur.
  return { ...featured, timelineVisible: parseHomeLayout(featured.activeTheme?.homeLayout).includes("timeline") };
});

/** Ana sayfadaki sayılar. Yalnızca toplamlar döner; kişisel veri seçilmez. */
export async function getHomeStats(eventId: string | null) {
  const [participants, teams, staff, publishedGames, archivedEvents] = await Promise.all([
    eventId ? prisma.application.count({ where: { eventId, status: "CONFIRMED" } }) : Promise.resolve(0),
    eventId ? prisma.team.count({ where: { eventId } }) : Promise.resolve(0),
    // Aynı kişi hem jüri hem eğitmen olabilir; kişi bir kez sayılır.
    eventId
      ? prisma.eventRoleAssignment
          .findMany({
            where: { eventId, role: { in: ["JURY", "INSTRUCTOR", "ASSISTANT_INSTRUCTOR"] } },
            distinct: ["userId"],
            select: { userId: true },
          })
          .then((rows) => rows.length)
      : Promise.resolve(0),
    prisma.game.count({ where: { status: "PUBLISHED" } }),
    prisma.event.count({ where: { status: "ARCHIVED" } }),
  ]);
  return { participants, teams, staff, publishedGames, archivedEvents };
}

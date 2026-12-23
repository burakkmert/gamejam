// Arşiv sorguları. Yalnızca herkese açık alanlar seçilir; kişisel veri (öğrenci no, telefon, e-posta,
// transkript, not ortalaması, ücretler) hiçbir zaman okunmaz. Seçim nesneleri birim testte denetlenir.

import { prisma } from "@/lib/db";
import { ARCHIVE_DETAIL_SELECT, ARCHIVE_LIST_SELECT, ARCHIVE_WINNERS_SELECT } from "./selects";

export function listArchivedEvents(filter: { year?: number; q?: string }) {
  return prisma.event.findMany({
    where: {
      status: "ARCHIVED",
      ...(filter.year ? { year: filter.year } : {}),
      ...(filter.q ? { OR: [{ name: { contains: filter.q, mode: "insensitive" } }, { description: { contains: filter.q, mode: "insensitive" } }] } : {}),
    },
    select: ARCHIVE_LIST_SELECT,
    orderBy: [{ year: "desc" }, { name: "asc" }],
  });
}

export async function archiveYears(): Promise<number[]> {
  const rows = await prisma.event.groupBy({ by: ["year"], where: { status: "ARCHIVED" }, orderBy: { year: "desc" } });
  return rows.map((r) => r.year);
}

/** Arşiv rafının toplamları: bütün arşivlenmiş etkinlikler üzerinden sayım. */
export async function archiveShelfTotals() {
  const archived = { event: { status: "ARCHIVED" as const } };
  const [events, games, awards, photos] = await Promise.all([
    prisma.event.count({ where: { status: "ARCHIVED" } }),
    prisma.game.count({ where: { ...archived, status: "PUBLISHED" } }),
    prisma.awardCategory.count({ where: { ...archived, gameId: { not: null } } }),
    prisma.mediaPost.count({ where: { ...archived, status: "VISIBLE", visibility: "PUBLIC" } }),
  ]);
  return { events, games, awards, photos };
}

/** En son arşivlenen ve ödülü dağıtılmış etkinlik; yoksa null. */
export function latestWinners() {
  return prisma.event.findFirst({
    where: { status: "ARCHIVED", awardCategories: { some: { gameId: { not: null } } } },
    orderBy: [{ archivedAt: "desc" }, { year: "desc" }],
    select: ARCHIVE_WINNERS_SELECT,
  });
}

export function archiveDetail(slug: string) {
  return prisma.event.findFirst({ where: { slug, status: "ARCHIVED" }, select: ARCHIVE_DETAIL_SELECT });
}

/** İstatistikler veritabanında toplu sayımlarla hesaplanır. */
export async function archiveStats(eventId: string) {
  const [applications, participants, teams, games, training] = await Promise.all([
    prisma.application.count({ where: { eventId } }),
    prisma.eventRoleAssignment.count({ where: { eventId, role: "PARTICIPANT" } }),
    prisma.team.count({ where: { eventId } }),
    prisma.game.count({ where: { eventId, versions: { some: {} } } }),
    prisma.trainingSession.aggregate({ where: { eventId }, _sum: { plannedMinutes: true } }),
  ]);
  return { applications, participants, teams, games, trainingHours: Math.round((training._sum.plannedMinutes ?? 0) / 60) };
}

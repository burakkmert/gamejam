// Arşivin herkese açık alan seçimleri. Veritabanına bağlanmadan birim testte denetlenir.

import type { Prisma } from "@/generated/prisma/client";

const PERSON = { select: { name: true } } as const;

export const ARCHIVE_LIST_SELECT = {
  slug: true,
  name: true,
  year: true,
  description: true,
  location: true,
  activeTheme: { select: { primaryColor: true, coverFileId: true } },
  _count: {
    select: {
      teams: true,
      games: { where: { status: "PUBLISHED" } },
      mediaPosts: { where: { status: "VISIBLE", visibility: "PUBLIC" } },
    },
  },
} satisfies Prisma.EventSelect;

/** Arşivin vitrinindeki kazananlar kartı: en son arşivlenen etkinliğin ödülleri. */
export const ARCHIVE_WINNERS_SELECT = {
  slug: true,
  name: true,
  year: true,
  activeTheme: { select: { primaryColor: true } },
  awardCategories: {
    where: { gameId: { not: null } },
    select: { name: true, kind: true, rank: true, game: { select: { title: true, slug: true, team: { select: { name: true } } } } },
    orderBy: [{ order: "asc" }, { rank: "asc" }],
  },
} satisfies Prisma.EventSelect;

export const ARCHIVE_DETAIL_SELECT = {
  id: true,
  slug: true,
  name: true,
  year: true,
  description: true,
  location: true,
  archivedAt: true,
  activeThemeId: true,
  activeTheme: { select: { id: true, eventId: true, version: true, primaryColor: true, secondaryColor: true, fontFamily: true, logoFileId: true, coverFileId: true } },
  phases: { select: { type: true, startsAt: true, endsAt: true } },
  sponsors: { select: { name: true, url: true, tier: true }, orderBy: { order: "asc" } },
  roleAssignments: { where: { role: { in: ["ORGANIZER", "INSTRUCTOR", "ASSISTANT_INSTRUCTOR", "JURY"] } }, select: { role: true, user: PERSON } },
  trainings: { select: { title: true, startsAt: true, plannedMinutes: true }, orderBy: { startsAt: "asc" } },
  teams: { select: { name: true, members: { select: { user: PERSON } } }, orderBy: { name: "asc" } },
  jamTheme: { select: { title: true, description: true, revealAt: true } },
  games: { where: { status: "PUBLISHED" }, select: { title: true, slug: true, coverFileId: true, team: { select: { name: true } } } },
} satisfies Prisma.EventSelect;

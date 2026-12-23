// Çalışma alanları (salonlar) ve takımların salonlara atanması. Kurallar: rules.ts.
// Bütün değişiklikler teams.manage izniyle yapılır (çağıran kontrol eder) ve işlem kaydına yazılır.
// Kapasite kontrolü, aynı anda yapılan iki atamanın salonu taşırmaması için satır kilidiyle yapılır.

import type { Prisma } from "@/generated/prisma/client";
import { auditData } from "@/lib/audit";
import type { EventActor } from "@/lib/authz/permissions";
import { prisma } from "@/lib/db";
import { ConflictError, NotFoundError, ValidationError } from "@/lib/errors";
import { distributeTeams, fits, occupancy, type WorkspaceInput } from "./rules";

type Tx = Prisma.TransactionClient;

/** Organizatör sayfası: salonlar (takımları ve doluluğuyla) ve henüz atanmamış takımlar. */
export async function listWorkspaces(eventId: string) {
  const [spaces, teams] = await Promise.all([
    prisma.workspace.findMany({ where: { eventId }, orderBy: { name: "asc" } }),
    prisma.team.findMany({
      where: { eventId },
      orderBy: { name: "asc" },
      select: { id: true, name: true, workspaceId: true, _count: { select: { members: true } } },
    }),
  ]);
  const withSize = teams.map((t) => ({ id: t.id, name: t.name, workspaceId: t.workspaceId, size: t._count.members }));
  const rows = spaces.map((s) => {
    const inside = withSize.filter((t) => t.workspaceId === s.id);
    return { ...s, teams: inside, ...occupancy(s.capacity, inside.map((t) => t.size)) };
  });
  const unassigned = withSize.filter((t) => !t.workspaceId);
  const totalCapacity = spaces.reduce((s, x) => s + x.capacity, 0);
  const totalPeople = withSize.reduce((s, t) => s + t.size, 0);
  return { spaces: rows, teams: withSize, unassigned, totalCapacity, totalPeople };
}

async function lockSpaces(tx: Tx, eventId: string) {
  await tx.$queryRaw`SELECT id FROM "Workspace" WHERE "eventId" = ${eventId} FOR UPDATE`;
}

async function usedSeats(tx: Tx, workspaceId: string, exceptTeamId?: string) {
  const teams = await tx.team.findMany({
    where: { workspaceId, ...(exceptTeamId ? { id: { not: exceptTeamId } } : {}) },
    select: { _count: { select: { members: true } } },
  });
  return teams.reduce((s, t) => s + t._count.members, 0);
}

export async function addWorkspace(actor: EventActor, input: WorkspaceInput) {
  const existing = await prisma.workspace.findFirst({ where: { eventId: actor.eventId, name: input.name }, select: { id: true } });
  if (existing) throw new ValidationError("Bu adla bir salon zaten var.", { name: ["Başka bir ad seçin."] });
  await prisma.$transaction(async (tx) => {
    const space = await tx.workspace.create({ data: { eventId: actor.eventId, ...input } });
    await tx.auditLog.create({
      data: auditData({ actorId: actor.userId, eventId: actor.eventId, action: "workspace.created", entityType: "Workspace", entityId: space.id, after: input }),
    });
  });
}

/** Salonu günceller. Kapasite, salondaki takımların toplam üye sayısının altına indirilemez. */
export async function updateWorkspace(actor: EventActor, workspaceId: string, input: WorkspaceInput) {
  await prisma.$transaction(async (tx) => {
    await lockSpaces(tx, actor.eventId);
    const before = await tx.workspace.findFirst({ where: { id: workspaceId, eventId: actor.eventId } });
    if (!before) throw new NotFoundError("Salon bulunamadı.");
    const clash = await tx.workspace.findFirst({ where: { eventId: actor.eventId, name: input.name, id: { not: workspaceId } }, select: { id: true } });
    if (clash) throw new ValidationError("Bu adla bir salon zaten var.", { name: ["Başka bir ad seçin."] });
    const used = await usedSeats(tx, workspaceId);
    if (input.capacity < used) {
      throw new ValidationError(`Salonda şu an ${used} kişi var; kapasite bunun altına indirilemez.`, {
        capacity: [`En az ${used} olmalı ya da önce bazı takımları başka salona taşıyın.`],
      });
    }
    await tx.workspace.update({ where: { id: workspaceId }, data: input });
    await tx.auditLog.create({
      data: auditData({
        actorId: actor.userId,
        eventId: actor.eventId,
        action: "workspace.updated",
        entityType: "Workspace",
        entityId: workspaceId,
        before: { name: before.name, location: before.location, capacity: before.capacity, notes: before.notes },
        after: input,
      }),
    });
  });
}

/** Salonu siler; içindeki takımlar atanmamış duruma düşer. */
export async function removeWorkspace(actor: EventActor, workspaceId: string) {
  await prisma.$transaction(async (tx) => {
    const space = await tx.workspace.findFirst({ where: { id: workspaceId, eventId: actor.eventId }, include: { _count: { select: { teams: true } } } });
    if (!space) throw new NotFoundError("Salon bulunamadı.");
    await tx.workspace.delete({ where: { id: workspaceId } });
    await tx.auditLog.create({
      data: auditData({
        actorId: actor.userId,
        eventId: actor.eventId,
        action: "workspace.removed",
        entityType: "Workspace",
        entityId: workspaceId,
        before: { name: space.name, capacity: space.capacity, teams: space._count.teams },
      }),
    });
  });
}

/** Takımı bir salona atar ya da salondan çıkarır (workspaceId = null). Kapasite aşılırsa reddedilir. */
export async function assignTeam(actor: EventActor, teamId: string, workspaceId: string | null) {
  await prisma.$transaction(async (tx) => {
    await lockSpaces(tx, actor.eventId);
    const team = await tx.team.findFirst({
      where: { id: teamId, eventId: actor.eventId },
      select: { id: true, name: true, workspaceId: true, _count: { select: { members: true } } },
    });
    if (!team) throw new NotFoundError("Takım bulunamadı.");
    if (team.workspaceId === workspaceId) return;
    let targetName: string | null = null;
    if (workspaceId) {
      const space = await tx.workspace.findFirst({ where: { id: workspaceId, eventId: actor.eventId } });
      if (!space) throw new ValidationError("Salon bulunamadı.", { workspaceId: ["Bu etkinliğin salonlarından birini seçin."] });
      const used = await usedSeats(tx, space.id, team.id);
      if (!fits(space.capacity, used, team._count.members)) {
        throw new ConflictError(`${space.name} salonunda ${space.capacity - used} kişilik yer kaldı; ${team.name} ${team._count.members} kişi.`);
      }
      targetName = space.name;
    }
    await tx.team.update({ where: { id: team.id }, data: { workspaceId } });
    await tx.auditLog.create({
      data: auditData({
        actorId: actor.userId,
        eventId: actor.eventId,
        action: "workspace.team_assigned",
        entityType: "Team",
        entityId: team.id,
        before: { workspaceId: team.workspaceId },
        after: { workspaceId, workspace: targetName },
      }),
    });
  });
}

/** Otomatik dağıtım (bkz. distributeTeams). Sonuç: yerleşen ve hiçbir salona sığmayan takım sayısı. */
export async function autoDistribute(actor: EventActor, keepExisting: boolean) {
  return prisma.$transaction(async (tx) => {
    await lockSpaces(tx, actor.eventId);
    const [spaces, teams] = await Promise.all([
      tx.workspace.findMany({ where: { eventId: actor.eventId }, select: { id: true, capacity: true } }),
      tx.team.findMany({ where: { eventId: actor.eventId }, select: { id: true, workspaceId: true, _count: { select: { members: true } } } }),
    ]);
    if (spaces.length === 0) throw new ValidationError("Önce en az bir salon ekleyin.");
    const slots = teams.map((t) => ({ id: t.id, size: t._count.members, workspaceId: t.workspaceId }));
    const { placement, unplaced } = distributeTeams(slots, spaces, keepExisting);

    let moved = 0;
    for (const t of slots) {
      const target = placement.get(t.id) ?? null;
      if (target === t.workspaceId) continue;
      await tx.team.update({ where: { id: t.id }, data: { workspaceId: target } });
      moved++;
    }
    await tx.auditLog.create({
      data: auditData({
        actorId: actor.userId,
        eventId: actor.eventId,
        action: "workspace.auto_distributed",
        entityType: "Event",
        entityId: actor.eventId,
        after: { keepExisting, placed: placement.size, unplaced: unplaced.length, moved },
      }),
    });
    return { placed: placement.size, unplaced: unplaced.length, moved };
  });
}

/** Takım sayfası için: takımın salonu (yoksa null). */
export function teamWorkspace(teamId: string) {
  return prisma.team
    .findUnique({ where: { id: teamId }, select: { workspace: { select: { name: true, location: true, notes: true } } } })
    .then((t) => t?.workspace ?? null);
}

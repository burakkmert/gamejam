// Takım oluşturma, elle değişiklik ve takım çalışma alanı (sunucu).

import type { Prisma } from "@/generated/prisma/client";
import { audit, auditData } from "@/lib/audit";
import type { EventActor } from "@/lib/authz/permissions";
import { prisma } from "@/lib/db";
import { ConflictError, ForbiddenError, NotFoundError, ValidationError } from "@/lib/errors";
import { isFilled, storeUpload } from "@/lib/storage/files";
import { attendanceOverview } from "@/modules/trainings/service";
import { canAccessTeam, canEditTeam } from "./access";
import {
  generateTeams,
  type Candidate,
  type GeneratedTeam,
  type Rng,
  type TeamSettings,
} from "./rules";

const isUniqueViolation = (err: unknown) => (err as { code?: string } | null)?.code === "P2002";

export async function getTeamSettings(eventId: string): Promise<TeamSettings> {
  const s = await prisma.eventSettings.findUniqueOrThrow({
    where: { eventId },
    select: { teamCount: true, programmersPerTeam: true, designersPerTeam: true, maxTeamSize: true },
  });
  return s;
}

export async function saveTeamSettings(actor: EventActor, input: TeamSettings) {
  const before = await getTeamSettings(actor.eventId);
  await prisma.eventSettings.update({ where: { eventId: actor.eventId }, data: input });
  await audit({
    actorId: actor.userId,
    eventId: actor.eventId,
    action: "teams.settings_updated",
    entityType: "EventSettings",
    entityId: actor.eventId,
    before,
    after: input,
  });
}

/**
 * Takıma girebilecek katılımcılar: katılımı onaylanmış (CONFIRMED) ve devam koşulunu sağlayanlar.
 * Uygun olmayanlar gerekçesiyle ayrıca döner ki organizatör nedenini görsün.
 */
export async function teamCandidates(eventId: string) {
  const [{ rows }, confirmed] = await Promise.all([
    attendanceOverview(eventId),
    prisma.application.findMany({
      where: { eventId, status: "CONFIRMED" },
      select: { userId: true, category: true },
    }),
  ]);
  const categoryOf = new Map(confirmed.map((a) => [a.userId, a.category]));
  const eligible: Candidate[] = [];
  const excluded: { userId: string; name: string; reason: string }[] = [];
  for (const r of rows) {
    const category = categoryOf.get(r.user.id);
    if (!category) excluded.push({ userId: r.user.id, name: r.user.name, reason: "Katılım onayı (başvuru) yok" });
    else if (!r.summary.meetsThreshold)
      excluded.push({ userId: r.user.id, name: r.user.name, reason: `Devam %${Math.round(r.summary.rate * 100)}, eşiğin altında` });
    else eligible.push({ userId: r.user.id, name: r.user.name, category });
  }
  return { eligible, excluded };
}

const cryptoRng: Rng = () => crypto.getRandomValues(new Uint32Array(1))[0] / 4294967296;

/** Önizleme üretir ve deneme olarak saklar. Kural sağlanamıyorsa hiçbir şey kaydetmeden hata verir. */
export async function createPreviewRun(actor: EventActor, rng: Rng = cryptoRng) {
  if (await prisma.team.count({ where: { eventId: actor.eventId } })) {
    throw new ConflictError("Takımlar zaten kuruldu. Değişiklik için üye taşıma ve çıkarma işlemlerini kullanın.");
  }
  const [settings, { eligible }] = await Promise.all([getTeamSettings(actor.eventId), teamCandidates(actor.eventId)]);
  const result = generateTeams(eligible, settings, rng);
  if (!result.ok) throw new ValidationError(result.error);

  const run = await prisma.teamGenerationRun.create({
    data: {
      eventId: actor.eventId,
      settings: settings as unknown as Prisma.InputJsonValue,
      result: result.teams as unknown as Prisma.InputJsonValue,
      createdById: actor.userId,
    },
  });
  await audit({
    actorId: actor.userId,
    eventId: actor.eventId,
    action: "teams.preview_created",
    entityType: "TeamGenerationRun",
    entityId: run.id,
    after: { settings, teams: result.teams.length, people: eligible.length },
  });
  return run;
}

export async function listRuns(eventId: string) {
  const runs = await prisma.teamGenerationRun.findMany({
    where: { eventId },
    include: { createdBy: { select: { name: true } } },
    orderBy: { createdAt: "desc" },
    take: 20,
  });
  return runs.map((r) => ({ ...r, teams: r.result as unknown as GeneratedTeam[] }));
}

/** Önizlemeyi onaylar: takımlar kurulur, diğer önizlemeler geçersiz olur. */
export async function applyRun(actor: EventActor, runId: string): Promise<number> {
  return prisma.$transaction(async (tx) => {
    if (await tx.team.count({ where: { eventId: actor.eventId } })) {
      throw new ConflictError("Takımlar zaten kuruldu.");
    }
    const claimed = await tx.teamGenerationRun.updateMany({
      where: { id: runId, eventId: actor.eventId, status: "PREVIEW" },
      data: { status: "APPLIED", appliedAt: new Date() },
    });
    if (claimed.count !== 1) throw new ConflictError("Bu önizleme artık geçerli değil. Yeni bir önizleme oluşturun.");
    await tx.teamGenerationRun.updateMany({
      where: { eventId: actor.eventId, status: "PREVIEW" },
      data: { status: "DISCARDED" },
    });

    const run = await tx.teamGenerationRun.findUniqueOrThrow({ where: { id: runId } });
    const teams = run.result as unknown as GeneratedTeam[];
    for (const t of teams) {
      await tx.team.create({
        data: {
          eventId: actor.eventId,
          name: t.name,
          runId: run.id,
          members: {
            create: t.members.map((m) => ({ eventId: actor.eventId, userId: m.userId, category: m.category })),
          },
        },
      });
    }
    await tx.auditLog.create({
      data: auditData({
        actorId: actor.userId,
        eventId: actor.eventId,
        action: "teams.applied",
        entityType: "TeamGenerationRun",
        entityId: run.id,
        after: { teams: teams.map((t) => ({ name: t.name, members: t.members.map((m) => m.userId) })) },
      }),
    });
    return teams.length;
  });
}

export function listTeams(eventId: string) {
  return prisma.team.findMany({
    where: { eventId },
    include: {
      members: { include: { user: { select: { id: true, name: true, email: true } } }, orderBy: { joinedAt: "asc" } },
    },
    orderBy: { createdAt: "asc" },
  });
}

export function listTeamChanges(eventId: string) {
  return prisma.teamChangeLog.findMany({
    where: { eventId },
    include: { user: { select: { name: true } }, changedBy: { select: { name: true } } },
    orderBy: { createdAt: "desc" },
    take: 50,
  });
}

async function findTeam(tx: Prisma.TransactionClient, eventId: string, teamId: string) {
  const team = await tx.team.findFirst({ where: { id: teamId, eventId }, include: { _count: { select: { members: true } } } });
  if (!team) throw new NotFoundError("Takım bulunamadı.");
  return team;
}

/** Üyeyi başka takıma taşır. Gerekçe zorunlu; değişiklik kaydına yazılır. */
export async function moveMember(actor: EventActor, input: { userId: string; toTeamId: string; reason: string }) {
  await prisma.$transaction(async (tx) => {
    const member = await tx.teamMember.findUnique({
      where: { eventId_userId: { eventId: actor.eventId, userId: input.userId } },
      include: { team: true },
    });
    if (!member) throw new NotFoundError("Bu kişi bir takımda değil.");
    const target = await findTeam(tx, actor.eventId, input.toTeamId);
    if (target.id === member.teamId) throw new ValidationError("Kişi zaten bu takımda.", { toTeamId: ["Başka bir takım seçin."] });
    const { maxTeamSize } = await tx.eventSettings.findUniqueOrThrow({ where: { eventId: actor.eventId } });
    if (target._count.members >= maxTeamSize) {
      throw new ConflictError(`${target.name} dolu (en fazla ${maxTeamSize} kişi).`);
    }
    await tx.teamMember.update({ where: { id: member.id }, data: { teamId: target.id } });
    // Eski takımdaki görevleri artık onun üzerinde durmasın.
    await tx.teamTask.updateMany({ where: { teamId: member.teamId, assigneeId: input.userId }, data: { assigneeId: null } });
    await tx.teamChangeLog.create({
      data: {
        eventId: actor.eventId,
        userId: input.userId,
        action: "MOVED",
        fromTeamName: member.team.name,
        toTeamName: target.name,
        reason: input.reason,
        changedById: actor.userId,
      },
    });
    await tx.auditLog.create({
      data: auditData({
        actorId: actor.userId,
        eventId: actor.eventId,
        action: "teams.member_moved",
        entityType: "TeamMember",
        entityId: member.id,
        before: { team: member.team.name },
        after: { team: target.name, reason: input.reason },
      }),
    });
  });
}

/**
 * Katılımcı ayrılırsa takımdan çıkarılır (kabul testi 12). Üyelik kaydı silindiği için
 * takım alanına ve dosyalarına erişimi bir sonraki istekte kapanır; önbellek yoktur.
 */
export async function removeMember(actor: EventActor, input: { userId: string; reason: string }) {
  await prisma.$transaction(async (tx) => {
    const member = await tx.teamMember.findUnique({
      where: { eventId_userId: { eventId: actor.eventId, userId: input.userId } },
      include: { team: true },
    });
    if (!member) throw new NotFoundError("Bu kişi bir takımda değil.");
    await tx.teamMember.delete({ where: { id: member.id } });
    await tx.teamTask.updateMany({ where: { teamId: member.teamId, assigneeId: input.userId }, data: { assigneeId: null } });
    await tx.teamChangeLog.create({
      data: {
        eventId: actor.eventId,
        userId: input.userId,
        action: "REMOVED",
        fromTeamName: member.team.name,
        reason: input.reason,
        changedById: actor.userId,
      },
    });
    await tx.auditLog.create({
      data: auditData({
        actorId: actor.userId,
        eventId: actor.eventId,
        action: "teams.member_removed",
        entityType: "TeamMember",
        entityId: member.id,
        before: { team: member.team.name },
        after: { reason: input.reason },
      }),
    });
  });
}

/** Takımı olmayan uygun bir katılımcıyı takıma ekler. */
export async function addMember(actor: EventActor, input: { userId: string; toTeamId: string; reason: string }) {
  const { eligible } = await teamCandidates(actor.eventId);
  const candidate = eligible.find((c) => c.userId === input.userId);
  if (!candidate) throw new ValidationError("Bu kişi takıma eklenemez (katılım onayı ya da devam koşulu yok).");
  try {
    await prisma.$transaction(async (tx) => {
      const target = await findTeam(tx, actor.eventId, input.toTeamId);
      const { maxTeamSize } = await tx.eventSettings.findUniqueOrThrow({ where: { eventId: actor.eventId } });
      if (target._count.members >= maxTeamSize) throw new ConflictError(`${target.name} dolu (en fazla ${maxTeamSize} kişi).`);
      const member = await tx.teamMember.create({
        data: { teamId: target.id, eventId: actor.eventId, userId: candidate.userId, category: candidate.category },
      });
      await tx.teamChangeLog.create({
        data: {
          eventId: actor.eventId,
          userId: candidate.userId,
          action: "ADDED",
          toTeamName: target.name,
          reason: input.reason,
          changedById: actor.userId,
        },
      });
      await tx.auditLog.create({
        data: auditData({
          actorId: actor.userId,
          eventId: actor.eventId,
          action: "teams.member_added",
          entityType: "TeamMember",
          entityId: member.id,
          after: { team: target.name, reason: input.reason },
        }),
      });
    });
  } catch (err) {
    if (isUniqueViolation(err)) throw new ConflictError("Bu kişi zaten bir takımda.");
    throw err;
  }
}

/** Kişinin bu etkinlikteki takımı (her istekte veritabanından okunur). */
export function findMyTeamId(eventId: string, userId: string) {
  return prisma.teamMember
    .findUnique({ where: { eventId_userId: { eventId, userId } }, select: { teamId: true } })
    .then((m) => m?.teamId ?? null);
}

/** Takım alanı. Üye değilse ve yetkisi yoksa 404 (takımın varlığı sızmaz). */
export async function loadTeamWorkspace(actor: EventActor, teamId: string) {
  const team = await prisma.team.findFirst({
    where: { id: teamId, eventId: actor.eventId },
    include: {
      members: { include: { user: { select: { id: true, name: true } } }, orderBy: { joinedAt: "asc" } },
      tasks: { include: { assignee: { select: { id: true, name: true } } }, orderBy: { createdAt: "asc" } },
      devlogs: { include: { author: { select: { name: true } } }, orderBy: { createdAt: "desc" } },
      tickets: { include: { claimedBy: { select: { name: true } }, openedBy: { select: { name: true } } }, orderBy: { createdAt: "desc" } },
    },
  });
  if (!team) throw new NotFoundError("Takım bulunamadı.");
  const memberIds = team.members.map((m) => m.userId);
  if (!canAccessTeam(actor, memberIds)) throw new NotFoundError("Takım bulunamadı.");
  return { team, memberIds, isMember: memberIds.includes(actor.userId), canEdit: canEditTeam(actor, memberIds) };
}

/** Değişiklik yapan kişinin güncel üye olduğunu doğrular. */
async function requireTeamEditor(actor: EventActor, teamId: string) {
  const team = await prisma.team.findFirst({
    where: { id: teamId, eventId: actor.eventId },
    include: { members: { select: { userId: true } } },
  });
  if (!team) throw new NotFoundError("Takım bulunamadı.");
  const memberIds = team.members.map((m) => m.userId);
  if (!canAccessTeam(actor, memberIds)) throw new NotFoundError("Takım bulunamadı.");
  if (!canEditTeam(actor, memberIds)) throw new ForbiddenError("Bu takımda değişiklik yapamazsınız.");
  return { team, memberIds };
}

export async function updateTeamProfile(
  actor: EventActor,
  teamId: string,
  input: { name: string; githubUrl: string },
  logo: FormDataEntryValue | null,
) {
  const { team } = await requireTeamEditor(actor, teamId);
  let logoFileId = team.logoFileId;
  if (isFilled(logo)) {
    const file = await storeUpload({ file: logo, kind: "image", bucket: "PUBLIC", field: "logo", uploadedById: actor.userId, eventId: actor.eventId });
    logoFileId = file.id;
  }
  try {
    await prisma.team.update({
      where: { id: team.id },
      data: { name: input.name, githubUrl: input.githubUrl || null, logoFileId },
    });
  } catch (err) {
    if (isUniqueViolation(err)) throw new ValidationError("Bu adla başka bir takım var.", { name: ["Başka bir ad seçin."] });
    throw err;
  }
  await audit({
    actorId: actor.userId,
    eventId: actor.eventId,
    action: "teams.profile_updated",
    entityType: "Team",
    entityId: team.id,
    before: { name: team.name, githubUrl: team.githubUrl },
    after: { name: input.name, githubUrl: input.githubUrl, logoChanged: logoFileId !== team.logoFileId },
  });
}

export async function addTask(actor: EventActor, teamId: string, input: { title: string; assigneeId: string }) {
  const { memberIds } = await requireTeamEditor(actor, teamId);
  if (input.assigneeId && !memberIds.includes(input.assigneeId)) {
    throw new ValidationError("Görev yalnızca takım üyesine atanabilir.", { assigneeId: ["Takım üyesi seçin."] });
  }
  await prisma.teamTask.create({
    data: { teamId, title: input.title, assigneeId: input.assigneeId || null, createdById: actor.userId },
  });
}

async function findTask(actor: EventActor, taskId: string) {
  const task = await prisma.teamTask.findFirst({ where: { id: taskId, team: { eventId: actor.eventId } } });
  if (!task) throw new NotFoundError("Görev bulunamadı.");
  return task;
}

export async function setTaskStatus(actor: EventActor, taskId: string, status: "TODO" | "DOING" | "DONE") {
  const task = await findTask(actor, taskId);
  await requireTeamEditor(actor, task.teamId);
  await prisma.teamTask.update({ where: { id: task.id }, data: { status } });
}

export async function assignTask(actor: EventActor, taskId: string, assigneeId: string) {
  const task = await findTask(actor, taskId);
  const { memberIds } = await requireTeamEditor(actor, task.teamId);
  if (assigneeId && !memberIds.includes(assigneeId)) throw new ValidationError("Görev yalnızca takım üyesine atanabilir.");
  await prisma.teamTask.update({ where: { id: task.id }, data: { assigneeId: assigneeId || null } });
}

export async function addDevlog(actor: EventActor, teamId: string, input: { title: string; body: string }) {
  await requireTeamEditor(actor, teamId);
  await prisma.devlog.create({ data: { teamId, authorId: actor.userId, ...input } });
}

/** Organizatör paneli: hangi takım ne durumda. */
export async function teamStatusBoard(eventId: string) {
  const teams = await prisma.team.findMany({
    where: { eventId },
    include: {
      _count: { select: { members: true, devlogs: true } },
      tasks: { select: { status: true } },
      tickets: { select: { status: true } },
      devlogs: { select: { createdAt: true }, orderBy: { createdAt: "desc" }, take: 1 },
      game: { select: { title: true, status: true, _count: { select: { versions: true } } } },
    },
    orderBy: { createdAt: "asc" },
  });
  return teams.map((t) => ({
    id: t.id,
    name: t.name,
    githubUrl: t.githubUrl,
    members: t._count.members,
    devlogs: t._count.devlogs,
    lastDevlogAt: t.devlogs[0]?.createdAt ?? null,
    tasks: {
      todo: t.tasks.filter((x) => x.status === "TODO").length,
      doing: t.tasks.filter((x) => x.status === "DOING").length,
      done: t.tasks.filter((x) => x.status === "DONE").length,
    },
    openTickets: t.tickets.filter((x) => x.status !== "RESOLVED").length,
    game: t.game ? { title: t.game.title, status: t.game.status, versions: t.game._count.versions } : null,
  }));
}

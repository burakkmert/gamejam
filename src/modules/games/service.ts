// Oyun teslimi, sürümler, kesinleştirme ve yayın (sunucu).

import { randomBytes } from "node:crypto";
import { audit, auditData } from "@/lib/audit";
import { can, type EventActor } from "@/lib/authz/permissions";
import type { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/db";
import { ConflictError, ForbiddenError, NotFoundError, ValidationError } from "@/lib/errors";
import { isFilled, storeUpload } from "@/lib/storage/files";
import { validateUpload } from "@/lib/storage/validate";
import { assertClean } from "@/lib/storage/virus-scan";
import { slugify } from "@/modules/events/slug";
import { getJamTiming } from "@/modules/jam/service";
import { canAccessTeam } from "@/modules/teams/access";
import { extractHtml5Game, ZipRejectedError, type ExtractedGame } from "./extract";
import { effectiveFinalVersion, isLocked, submissionWindow } from "./rules";

const MAX_SCREENSHOTS = 6;

export async function submissionState(eventId: string, now: Date = new Date(), db: Prisma.TransactionClient = prisma) {
  const timing = await getJamTiming(eventId, db);
  return { timing, window: submissionWindow(timing.startsAt, timing.deadline, now) };
}

/** Takım üyesi mi, teslim izni var mı, süre açık mı? Hepsi sunucu tarafında ve sunucu saatiyle. */
async function requireSubmitter(actor: EventActor, teamId: string) {
  const team = await prisma.team.findFirst({
    where: { id: teamId, eventId: actor.eventId },
    include: { members: { select: { userId: true } }, game: true },
  });
  if (!team) throw new NotFoundError("Takım bulunamadı.");
  const memberIds = team.members.map((m) => m.userId);
  if (!canAccessTeam(actor, memberIds)) throw new NotFoundError("Takım bulunamadı.");
  if (!memberIds.includes(actor.userId) || !can(actor, "submissions.submit")) {
    throw new ForbiddenError("Teslimi yalnızca takım üyeleri yapabilir.");
  }
  const { window } = await submissionState(actor.eventId);
  if (!window.open) throw new ConflictError(window.message);
  if (team.game && isLocked(team.game.status)) {
    throw new ConflictError("Jüriye gidecek sürüm kesinleşti; oyun artık değiştirilemez.");
  }
  return { team, memberIds };
}

export async function loadTeamGame(actor: EventActor, teamId: string) {
  const team = await prisma.team.findFirst({
    where: { id: teamId, eventId: actor.eventId },
    include: {
      members: { include: { user: { select: { id: true, name: true } } }, orderBy: { joinedAt: "asc" } },
      game: {
        include: {
          versions: { include: { createdBy: { select: { name: true } } }, orderBy: { number: "desc" } },
          screenshots: { orderBy: { order: "asc" } },
          credits: true,
        },
      },
    },
  });
  if (!team) throw new NotFoundError("Takım bulunamadı.");
  const memberIds = team.members.map((m) => m.userId);
  if (!canAccessTeam(actor, memberIds)) throw new NotFoundError("Takım bulunamadı.");
  const state = await submissionState(actor.eventId);
  const isMember = memberIds.includes(actor.userId);
  const canSubmit = isMember && can(actor, "submissions.submit") && state.window.open && !(team.game && isLocked(team.game.status));
  return { team, game: team.game, isMember, canSubmit, ...state };
}

async function uniqueSlug(title: string): Promise<string> {
  const base = slugify(title) || "oyun";
  if (!(await prisma.game.findUnique({ where: { slug: base } }))) return base;
  for (let i = 0; i < 5; i++) {
    const candidate = `${base.slice(0, 52)}-${randomBytes(3).toString("hex")}`;
    if (!(await prisma.game.findUnique({ where: { slug: candidate } }))) return candidate;
  }
  throw new ConflictError("Oyun adresi üretilemedi; lütfen tekrar deneyin.");
}

export interface GameInput {
  title: string;
  description: string;
  genre: string;
  engine: string;
  technologies: string;
  howToPlay: string;
  videoUrl: string;
  githubUrl: string;
  downloadUrl: string;
}

/** Oyun bilgilerini kaydeder (ilk kayıtta oyun oluşturulur ve kalıcı adresi belirlenir). */
export async function saveGame(
  actor: EventActor,
  teamId: string,
  input: GameInput,
  credits: { userId: string; role: string }[],
  files: { cover: FormDataEntryValue | null; screenshots: FormDataEntryValue[] },
) {
  const { team } = await requireSubmitter(actor, teamId);
  const screenshots = files.screenshots.filter(isFilled);
  const existingShots = team.game ? await prisma.gameScreenshot.count({ where: { gameId: team.game.id } }) : 0;
  if (existingShots + screenshots.length > MAX_SCREENSHOTS) {
    throw new ValidationError(`En fazla ${MAX_SCREENSHOTS} ekran görüntüsü eklenebilir.`, { screenshots: ["Daha az görsel seçin."] });
  }

  const cover = isFilled(files.cover)
    ? await storeUpload({ file: files.cover, kind: "image", bucket: "PUBLIC", field: "cover", uploadedById: actor.userId, eventId: actor.eventId })
    : null;
  const shotFiles: { id: string }[] = [];
  for (const shot of screenshots) {
    shotFiles.push(await storeUpload({ file: shot, kind: "image", bucket: "PUBLIC", field: "screenshots", uploadedById: actor.userId, eventId: actor.eventId }));
  }

  const data = {
    title: input.title,
    description: input.description,
    genre: input.genre,
    engine: input.engine,
    technologies: input.technologies,
    howToPlay: input.howToPlay,
    videoUrl: input.videoUrl || null,
    githubUrl: input.githubUrl || null,
    downloadUrl: input.downloadUrl || null,
    ...(cover ? { coverFileId: cover.id } : {}),
  };
  const slug = team.game ? team.game.slug : await uniqueSlug(input.title);

  const game = await prisma.$transaction(async (tx) => {
    const game = team.game
      ? await tx.game.update({ where: { id: team.game.id }, data })
      : await tx.game.create({ data: { ...data, slug, eventId: actor.eventId, teamId: team.id } });
    await tx.gameCredit.deleteMany({ where: { gameId: game.id } });
    if (credits.length) await tx.gameCredit.createMany({ data: credits.map((c) => ({ ...c, gameId: game.id })) });
    for (const [i, f] of shotFiles.entries()) {
      await tx.gameScreenshot.create({ data: { gameId: game.id, fileId: f.id, order: existingShots + i } });
    }
    await tx.auditLog.create({
      data: auditData({
        actorId: actor.userId,
        eventId: actor.eventId,
        action: team.game ? "game.updated" : "game.created",
        entityType: "Game",
        entityId: game.id,
        after: { title: input.title, slug },
      }),
    });
    return game;
  });
  return game;
}

/**
 * Yeni sürümü ekler. Sürüm numarası oyun satırı kilitlenerek verilir; aynı anda iki yükleme
 * aynı numarayı alamaz. Süre ve kilit kontrolü kilit altında bir kez daha yapılır.
 */
async function createVersion(
  actor: EventActor,
  gameId: string,
  data: { kind: "HTML5" | "LINK"; zipFileId?: string; storagePrefix?: string; entryPath?: string; fileCount?: number; totalBytes?: number; linkUrl?: string; note: string },
) {
  return prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "Game" WHERE id = ${gameId} FOR UPDATE`;
    const game = await tx.game.findUniqueOrThrow({ where: { id: gameId } });
    if (isLocked(game.status)) throw new ConflictError("Jüriye gidecek sürüm kesinleşti; yeni sürüm eklenemez.");
    // Süre, kilidi tutan işlemin kendi bağlantısıyla yeniden okunur.
    const { window } = await submissionState(actor.eventId, new Date(), tx);
    if (!window.open) throw new ConflictError(window.message);
    const last = await tx.gameVersion.findFirst({ where: { gameId }, orderBy: { number: "desc" }, select: { number: true } });
    const version = await tx.gameVersion.create({
      data: { gameId, number: (last?.number ?? 0) + 1, createdById: actor.userId, ...data },
    });
    await tx.auditLog.create({
      data: auditData({
        actorId: actor.userId,
        eventId: actor.eventId,
        action: "game.version_added",
        entityType: "GameVersion",
        entityId: version.id,
        after: { number: version.number, kind: data.kind, note: data.note },
      }),
    });
    return version;
  });
}

export async function addHtml5Version(actor: EventActor, teamId: string, zip: FormDataEntryValue | null, note: string) {
  const { team } = await requireSubmitter(actor, teamId);
  if (!team.game) throw new ValidationError("Önce oyun bilgilerini kaydedin.");
  if (!isFilled(zip)) throw new ValidationError("Zip dosyası seçin.", { zip: ["Zip dosyası seçin."] });

  const bytes = new Uint8Array(await zip.arrayBuffer());
  validateUpload("game", { name: zip.name, size: zip.size, bytes }, "zip");
  // Zip açılmadan önce taranır; ClamAV arşivin içindeki dosyalara da bakar (kabul testi 19).
  await assertClean(bytes, "zip");
  let extracted: ExtractedGame;
  try {
    extracted = await extractHtml5Game(bytes);
  } catch (err) {
    if (err instanceof ZipRejectedError) throw new ValidationError(err.message, { zip: [err.message] });
    throw err;
  }
  const original = await storeUpload({ file: zip, kind: "game", bucket: "PRIVATE", field: "zip", uploadedById: actor.userId, eventId: actor.eventId, alreadyScanned: true });
  return createVersion(actor, team.game.id, { kind: "HTML5", zipFileId: original.id, note, ...extracted });
}

export async function addLinkVersion(actor: EventActor, teamId: string, input: { linkUrl: string; note: string }) {
  const { team } = await requireSubmitter(actor, teamId);
  if (!team.game) throw new ValidationError("Önce oyun bilgilerini kaydedin.");
  return createVersion(actor, team.game.id, { kind: "LINK", linkUrl: input.linkUrl, note: input.note });
}

/** Takım jüriye gidecek sürümü seçer; oyun ve sürümler kilitlenir. */
export async function finalizeGame(actor: EventActor, teamId: string, versionId: string) {
  const { team } = await requireSubmitter(actor, teamId);
  if (!team.game) throw new ValidationError("Önce oyun bilgilerini kaydedin.");
  const version = await prisma.gameVersion.findFirst({ where: { id: versionId, gameId: team.game.id } });
  if (!version) throw new NotFoundError("Sürüm bulunamadı.");
  const result = await prisma.game.updateMany({
    where: { id: team.game.id, status: "DRAFT" },
    data: { status: "FINALIZED", finalVersionId: version.id, finalizedAt: new Date(), finalizedById: actor.userId },
  });
  if (result.count !== 1) throw new ConflictError("Oyun zaten kesinleşmiş.");
  await audit({
    actorId: actor.userId,
    eventId: actor.eventId,
    action: "game.finalized",
    entityType: "Game",
    entityId: team.game.id,
    after: { version: version.number },
  });
}

/**
 * Organizatör onayıyla yayın. Takım kesinleştirmemişse ancak süre dolduktan sonra,
 * son tarihten önceki en son sürümle yayınlanabilir.
 */
export async function publishGame(actor: EventActor, gameId: string) {
  const game = await prisma.game.findFirst({
    where: { id: gameId, eventId: actor.eventId },
    include: { versions: { select: { id: true, number: true } } },
  });
  if (!game) throw new NotFoundError("Oyun bulunamadı.");
  if (game.status === "PUBLISHED") throw new ConflictError("Oyun zaten yayında.");
  const final = effectiveFinalVersion(game.finalVersionId, game.versions);
  if (!final) throw new ConflictError("Oyunun hiç sürümü yok.");
  if (game.status === "DRAFT") {
    const { window } = await submissionState(actor.eventId);
    if (window.open) throw new ConflictError("Takım henüz sürümü kesinleştirmedi ve teslim süresi devam ediyor.");
  }
  const result = await prisma.game.updateMany({
    where: { id: game.id, status: { in: ["DRAFT", "FINALIZED"] } },
    data: {
      status: "PUBLISHED",
      finalVersionId: final.id,
      finalizedAt: game.finalizedAt ?? new Date(),
      publishedAt: new Date(),
      publishedById: actor.userId,
    },
  });
  if (result.count !== 1) throw new ConflictError("Oyun bu sırada değişti.");
  await audit({
    actorId: actor.userId,
    eventId: actor.eventId,
    action: "game.published",
    entityType: "Game",
    entityId: game.id,
    after: { version: final.number, slug: game.slug },
  });
}

/** Organizatör paneli: kim teslim etti, kim etmedi. */
export async function listSubmissions(eventId: string) {
  const teams = await prisma.team.findMany({
    where: { eventId },
    include: {
      game: {
        include: {
          versions: { select: { id: true, number: true, kind: true, createdAt: true }, orderBy: { number: "desc" } },
        },
      },
    },
    orderBy: { createdAt: "asc" },
  });
  return teams.map((t) => {
    const versions = t.game?.versions ?? [];
    return {
      team: { id: t.id, name: t.name },
      game: t.game,
      versionCount: versions.length,
      lastSubmittedAt: versions[0]?.createdAt ?? null,
      final: t.game ? effectiveFinalVersion(t.game.finalVersionId, versions) : null,
    };
  });
}

export function listPublishedGames() {
  return prisma.game.findMany({
    where: { status: "PUBLISHED" },
    include: { event: { select: { name: true, year: true } }, team: { select: { name: true } } },
    orderBy: { publishedAt: "desc" },
  });
}

export function getPublishedGame(slug: string) {
  return prisma.game.findFirst({
    where: { slug, status: "PUBLISHED" },
    include: {
      event: { select: { id: true, name: true, slug: true, year: true } },
      team: { select: { name: true, members: { include: { user: { select: { id: true, name: true } } } } } },
      credits: { include: { user: { select: { name: true } } } },
      screenshots: { orderBy: { order: "asc" } },
      finalVersion: true,
    },
  });
}

export function findVersionForServing(versionId: string) {
  return prisma.gameVersion.findUnique({
    where: { id: versionId },
    select: { id: true, kind: true, storagePrefix: true, entryPath: true },
  });
}

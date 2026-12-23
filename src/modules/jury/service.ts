// Jüri kriterleri, atamalar, değerlendirme, sonuçlar ve ödüller (sunucu).

import { audit, auditData } from "@/lib/audit";
import type { EventActor } from "@/lib/authz/permissions";
import { prisma } from "@/lib/db";
import { ConflictError, NotFoundError, ValidationError } from "@/lib/errors";
import { effectiveFinalVersion } from "@/modules/games/rules";
import { submissionState } from "@/modules/games/service";
import { rankGames, validateCriteria, validateScores, type CriterionInput } from "./rules";

export function listCriteria(eventId: string) {
  return prisma.juryCriterion.findMany({ where: { eventId }, orderBy: { order: "asc" } });
}

/** Sonuçların açıklanma zamanı: takvimdeki "Sonuçlar" aşamasının başlangıcı. */
export async function resultsAt(eventId: string): Promise<Date | null> {
  const phase = await prisma.eventPhase.findUnique({ where: { eventId_type: { eventId, type: "RESULTS" } } });
  return phase?.startsAt ?? null;
}

/**
 * Kriter kümesini kaydeder (kabul testi 15). Onaylanmış değerlendirme varsa kriterler değiştirilemez;
 * aksi hâlde aynı oyunlar farklı kriterlerle puanlanmış olurdu.
 */
export async function saveCriteria(actor: EventActor, rows: { index: number; input: CriterionInput }[]) {
  const { errors, formError } = validateCriteria(rows);
  if (formError || Object.keys(errors).length > 0) throw new ValidationError(formError ?? "Lütfen işaretli alanları düzeltin.", errors);

  await prisma.$transaction(async (tx) => {
    const submitted = await tx.juryEvaluation.count({ where: { eventId: actor.eventId, status: "SUBMITTED" } });
    if (submitted > 0) throw new ConflictError("Onaylanmış değerlendirme var; kriterler artık değiştirilemez.");
    await tx.juryScore.deleteMany({ where: { evaluation: { eventId: actor.eventId } } });
    await tx.juryCriterion.deleteMany({ where: { eventId: actor.eventId } });
    for (const [order, { input }] of rows.entries()) {
      await tx.juryCriterion.create({ data: { eventId: actor.eventId, order, ...input } });
    }
    await tx.eventSettings.update({ where: { eventId: actor.eventId }, data: { tieBreakCriterionId: null } });
    await tx.auditLog.create({
      data: auditData({
        actorId: actor.userId,
        eventId: actor.eventId,
        action: "jury.criteria_saved",
        entityType: "JuryCriterion",
        entityId: actor.eventId,
        after: rows.map((r) => r.input),
      }),
    });
  });
}

export async function setTieBreak(actor: EventActor, criterionId: string) {
  if (criterionId && !(await prisma.juryCriterion.findFirst({ where: { id: criterionId, eventId: actor.eventId } }))) {
    throw new NotFoundError("Kriter bulunamadı.");
  }
  await prisma.eventSettings.update({ where: { eventId: actor.eventId }, data: { tieBreakCriterionId: criterionId || null } });
  await audit({ actorId: actor.userId, eventId: actor.eventId, action: "jury.tiebreak_set", entityType: "EventSettings", entityId: actor.eventId, after: { criterionId } });
}

/** Değerlendirilebilecek oyunlar: en az bir sürümü olanlar. */
export async function judgeableGames(eventId: string) {
  const games = await prisma.game.findMany({
    where: { eventId, versions: { some: {} } },
    include: { team: { select: { name: true } }, versions: { select: { id: true, number: true, createdAt: true, kind: true, entryPath: true } } },
    orderBy: { createdAt: "asc" },
  });
  return games.map((g) => ({ ...g, final: effectiveFinalVersion(g.finalVersionId, g.versions) }));
}

export async function juryMembers(eventId: string) {
  const rows = await prisma.eventRoleAssignment.findMany({
    where: { eventId, role: "JURY" },
    include: { user: { select: { id: true, name: true } } },
    orderBy: { createdAt: "asc" },
  });
  return rows.map((r) => r.user);
}

export function listAssignments(eventId: string) {
  return prisma.juryAssignment.findMany({ where: { eventId }, select: { gameId: true, juryUserId: true } });
}

/** Bütün jürileri değerlendirilebilecek bütün oyunlara atar (var olan atamalar korunur). */
export async function assignAll(actor: EventActor): Promise<number> {
  const [games, jurors] = await Promise.all([judgeableGames(actor.eventId), juryMembers(actor.eventId)]);
  const result = await prisma.juryAssignment.createMany({
    data: games.flatMap((g) => jurors.map((j) => ({ eventId: actor.eventId, gameId: g.id, juryUserId: j.id }))),
    skipDuplicates: true,
  });
  await audit({ actorId: actor.userId, eventId: actor.eventId, action: "jury.assigned_all", entityType: "JuryAssignment", entityId: actor.eventId, after: { created: result.count } });
  return result.count;
}

/** Bir jürinin atamalarını formdaki seçime göre günceller. Değerlendirmeye başlanmış atama kaldırılamaz. */
export async function setJuryAssignments(actor: EventActor, juryUserId: string, gameIds: string[]) {
  const jurors = await juryMembers(actor.eventId);
  if (!jurors.some((j) => j.id === juryUserId)) throw new NotFoundError("Jüri üyesi bulunamadı.");
  const games = await judgeableGames(actor.eventId);
  const valid = new Set(games.map((g) => g.id));
  const wanted = gameIds.filter((id) => valid.has(id));

  await prisma.$transaction(async (tx) => {
    const current = await tx.juryAssignment.findMany({ where: { eventId: actor.eventId, juryUserId } });
    const toRemove = current.filter((a) => !wanted.includes(a.gameId));
    if (toRemove.length) {
      const started = await tx.juryEvaluation.count({ where: { juryUserId, gameId: { in: toRemove.map((a) => a.gameId) } } });
      if (started) throw new ConflictError("Değerlendirmeye başlanmış bir oyunun ataması kaldırılamaz.");
      await tx.juryAssignment.deleteMany({ where: { id: { in: toRemove.map((a) => a.id) } } });
    }
    await tx.juryAssignment.createMany({
      data: wanted.map((gameId) => ({ eventId: actor.eventId, gameId, juryUserId })),
      skipDuplicates: true,
    });
    await tx.auditLog.create({
      data: auditData({ actorId: actor.userId, eventId: actor.eventId, action: "jury.assignments_set", entityType: "JuryAssignment", entityId: juryUserId, after: { gameIds: wanted } }),
    });
  });
}

/** Jüri için atanmış oyunlar ve değerlendirme durumu. Atanmamış oyun hiç okunmaz. */
export async function myAssignments(actor: EventActor) {
  const assignments = await prisma.juryAssignment.findMany({
    where: { eventId: actor.eventId, juryUserId: actor.userId },
    include: { game: { select: { id: true, title: true, team: { select: { name: true } } } } },
    orderBy: { createdAt: "asc" },
  });
  const evaluations = await prisma.juryEvaluation.findMany({
    where: { eventId: actor.eventId, juryUserId: actor.userId },
    select: { gameId: true, status: true },
  });
  return assignments.map((a) => ({ game: a.game, status: evaluations.find((e) => e.gameId === a.gameId)?.status ?? null }));
}

/** Değerlendirme yapılabilir mi? Oyun kesinleştiyse ya da teslim süresi dolduysa. */
async function evaluationOpen(eventId: string, gameStatus: string) {
  if (gameStatus !== "DRAFT") return { open: true as const };
  const { window } = await submissionState(eventId);
  return window.open
    ? { open: false as const, message: "Takım sürümü kesinleştirmedi ve teslim süresi devam ediyor; değerlendirme süre dolunca açılır." }
    : { open: true as const };
}

/** Jürinin değerlendirme sayfası. Atanmamışsa 404 (kabul testi 14: jüri yalnızca atandığı oyunu görür). */
export async function loadEvaluation(actor: EventActor, gameId: string) {
  const assignment = await prisma.juryAssignment.findUnique({ where: { gameId_juryUserId: { gameId, juryUserId: actor.userId } } });
  if (!assignment || assignment.eventId !== actor.eventId) throw new NotFoundError("Oyun bulunamadı.");
  const [game, criteria, evaluation] = await Promise.all([
    prisma.game.findUniqueOrThrow({
      where: { id: gameId },
      include: { team: { select: { name: true } }, versions: { orderBy: { number: "desc" } } },
    }),
    listCriteria(actor.eventId),
    prisma.juryEvaluation.findUnique({
      where: { gameId_juryUserId: { gameId, juryUserId: actor.userId } },
      include: { scores: true },
    }),
  ]);
  const state = await evaluationOpen(actor.eventId, game.status);
  return { game, final: effectiveFinalVersion(game.finalVersionId, game.versions), criteria, evaluation, state };
}

/**
 * Taslak kaydı ya da onay. Değerlendirme her zaman (oyun, işlemi yapan jüri) anahtarıyla bulunur;
 * başka jürinin kaydına erişmenin yolu yoktur. Onaylanmış kayıt değiştirilemez (veritabanı da zorlar).
 */
export async function saveEvaluation(
  actor: EventActor,
  gameId: string,
  input: { read: (criterionId: string) => string | null; comment: string; mode: "draft" | "submit" },
) {
  const { game, criteria, evaluation, state } = await loadEvaluation(actor, gameId);
  if (!state.open) throw new ConflictError(state.message);
  if (criteria.length === 0) throw new ConflictError("Organizatör henüz kriterleri belirlemedi.");
  if (evaluation?.status === "SUBMITTED") throw new ConflictError("Bu değerlendirmeyi onayladınız; artık değiştirilemez.");

  const { scores, errors } = validateScores(criteria, input.read, input.mode);
  if (input.mode === "submit" && input.comment.trim().length < 10) errors.comment = ["Onaylamadan önce en az 10 karakterlik geri bildirim yazın."];
  if (Object.keys(errors).length > 0) throw new ValidationError("Lütfen işaretli alanları düzeltin.", errors);

  await prisma.$transaction(async (tx) => {
    const ev = await tx.juryEvaluation.upsert({
      where: { gameId_juryUserId: { gameId, juryUserId: actor.userId } },
      update: { comment: input.comment },
      create: { eventId: actor.eventId, gameId, juryUserId: actor.userId, comment: input.comment },
    });
    if (ev.status !== "DRAFT") throw new ConflictError("Bu değerlendirmeyi onayladınız; artık değiştirilemez.");
    await tx.juryScore.deleteMany({ where: { evaluationId: ev.id } });
    if (scores.length) await tx.juryScore.createMany({ data: scores.map((s) => ({ ...s, evaluationId: ev.id })) });
    if (input.mode === "submit") {
      const done = await tx.juryEvaluation.updateMany({
        where: { id: ev.id, status: "DRAFT" },
        data: { status: "SUBMITTED", submittedAt: new Date() },
      });
      if (done.count !== 1) throw new ConflictError("Değerlendirme bu sırada onaylanmış.");
      await tx.auditLog.create({
        data: auditData({
          actorId: actor.userId,
          eventId: actor.eventId,
          action: "jury.evaluation_submitted",
          entityType: "JuryEvaluation",
          entityId: ev.id,
          after: { game: game.title, scores },
        }),
      });
    }
  });
}

/** Organizatör: kim hangi oyunu henüz değerlendirmedi (onaylanmamış atamalar). */
export async function missingEvaluations(eventId: string) {
  const [assignments, evaluations] = await Promise.all([
    prisma.juryAssignment.findMany({
      where: { eventId },
      include: { juryUser: { select: { name: true } }, game: { select: { title: true } } },
    }),
    prisma.juryEvaluation.findMany({ where: { eventId }, select: { gameId: true, juryUserId: true, status: true } }),
  ]);
  return assignments
    .map((a) => ({ ...a, status: evaluations.find((e) => e.gameId === a.gameId && e.juryUserId === a.juryUserId)?.status ?? null }))
    .filter((a) => a.status !== "SUBMITTED");
}

/** Sıralama, halk oyları ve ödüller. Görünürlük kontrolü çağıran tarafta yapılır. */
export async function computeResults(eventId: string) {
  const [criteria, settings, games, evaluations, votes, awards] = await Promise.all([
    listCriteria(eventId),
    prisma.eventSettings.findUnique({ where: { eventId }, select: { tieBreakCriterionId: true } }),
    judgeableGames(eventId),
    prisma.juryEvaluation.findMany({ where: { eventId, status: "SUBMITTED" }, include: { scores: true } }),
    prisma.publicVote.groupBy({ by: ["gameId"], where: { eventId }, _count: { _all: true } }),
    prisma.awardCategory.findMany({ where: { eventId }, include: { game: { select: { title: true, slug: true, status: true } } }, orderBy: { order: "asc" } }),
  ]);
  const ranking = rankGames(
    criteria,
    games.map((g) => ({
      gameId: g.id,
      title: g.title,
      teamName: g.team.name,
      submittedAt: g.final?.createdAt ?? null,
      evaluations: evaluations.filter((e) => e.gameId === g.id).map((e) => ({ scores: e.scores })),
    })),
    settings?.tieBreakCriterionId ?? null,
  );
  const voteCount = new Map(votes.map((v) => [v.gameId, v._count._all]));
  const voteRanking = games
    .map((g) => ({ gameId: g.id, title: g.title, teamName: g.team.name, votes: voteCount.get(g.id) ?? 0 }))
    .sort((a, b) => b.votes - a.votes);

  const winners = awards.map((a) => {
    if (a.kind === "JURY_RANK") {
      const r = ranking.find((x) => x.rank === a.rank);
      return { award: a, winner: r ? { gameId: r.gameId, title: r.title, teamName: r.teamName } : null };
    }
    if (a.kind === "PUBLIC_VOTE") {
      const top = voteRanking[0];
      return { award: a, winner: top && top.votes > 0 ? { gameId: top.gameId, title: top.title, teamName: top.teamName } : null };
    }
    const g = games.find((x) => x.id === a.gameId);
    return { award: a, winner: g ? { gameId: g.id, title: g.title, teamName: g.team.name } : null };
  });
  const slugOf = new Map(games.map((g) => [g.id, g.status === "PUBLISHED" ? g.slug : null]));
  return { criteria, ranking, voteRanking, winners, slugOf, tieBreakCriterionId: settings?.tieBreakCriterionId ?? null };
}

export async function addAwardCategory(actor: EventActor, input: { name: string; kind: "JURY_RANK" | "PUBLIC_VOTE" | "MANUAL"; rank: number | null }) {
  const count = await prisma.awardCategory.count({ where: { eventId: actor.eventId } });
  const award = await prisma.awardCategory.create({
    data: { eventId: actor.eventId, name: input.name, kind: input.kind, rank: input.kind === "JURY_RANK" ? input.rank : null, order: count },
  });
  await audit({ actorId: actor.userId, eventId: actor.eventId, action: "awards.category_added", entityType: "AwardCategory", entityId: award.id, after: input });
}

export async function setManualWinner(actor: EventActor, awardId: string, gameId: string) {
  const award = await prisma.awardCategory.findFirst({ where: { id: awardId, eventId: actor.eventId } });
  if (!award) throw new NotFoundError("Ödül bulunamadı.");
  if (award.kind !== "MANUAL") throw new ValidationError("Bu ödülün kazananı otomatik belirlenir.");
  if (gameId && !(await prisma.game.findFirst({ where: { id: gameId, eventId: actor.eventId } }))) throw new NotFoundError("Oyun bulunamadı.");
  await prisma.awardCategory.update({ where: { id: award.id }, data: { gameId: gameId || null } });
  await audit({ actorId: actor.userId, eventId: actor.eventId, action: "awards.winner_set", entityType: "AwardCategory", entityId: award.id, after: { gameId } });
}

export async function deleteAwardCategory(actor: EventActor, awardId: string) {
  const result = await prisma.awardCategory.deleteMany({ where: { id: awardId, eventId: actor.eventId } });
  if (result.count !== 1) throw new NotFoundError("Ödül bulunamadı.");
  await audit({ actorId: actor.userId, eventId: actor.eventId, action: "awards.category_deleted", entityType: "AwardCategory", entityId: awardId });
}

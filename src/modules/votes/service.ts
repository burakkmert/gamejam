// Halkın favorisi oylaması (kabul testi 24).
// - Giriş yapmış kullanıcı etkinlik başına bir oy verir: veritabanında (eventId, userId) tekil.
// - Aynı anda gelen iki oydan yalnızca biri kaydedilir; ikincisi tekil kısıta takılır. Sayım
//   her zaman kayıtlardan yapıldığı için tutarlıdır (ayrı bir sayaç alanı yoktur).
// - Oy denemeleri hız sınırına tabidir; kendi takımının oyununa oy verilemez.

import { audit } from "@/lib/audit";
import { prisma } from "@/lib/db";
import { ConflictError, NotFoundError } from "@/lib/errors";
import { consumeRateLimit } from "@/lib/rate-limit";
import { resultsAt } from "@/modules/jury/service";
import { voteEligibility } from "@/modules/jury/rules";

const isUniqueViolation = (err: unknown) => (err as { code?: string } | null)?.code === "P2002";

export async function voteState(gameId: string, userId: string | null, now: Date = new Date()) {
  const game = await prisma.game.findUnique({ where: { id: gameId }, select: { id: true, eventId: true, teamId: true, status: true } });
  if (!game) throw new NotFoundError("Oyun bulunamadı.");
  const [announceAt, membership, myVote, total] = await Promise.all([
    resultsAt(game.eventId),
    userId ? prisma.teamMember.findUnique({ where: { eventId_userId: { eventId: game.eventId, userId } }, select: { teamId: true } }) : null,
    userId ? prisma.publicVote.findUnique({ where: { eventId_userId: { eventId: game.eventId, userId } }, select: { gameId: true } }) : null,
    prisma.publicVote.count({ where: { gameId } }),
  ]);
  const eligibility = voteEligibility({
    loggedIn: userId !== null,
    gamePublished: game.status === "PUBLISHED",
    voterTeamId: membership?.teamId ?? null,
    gameTeamId: game.teamId,
    alreadyVoted: myVote !== null,
    resultsAt: announceAt,
    now,
  });
  return { game, eligibility, votedThis: myVote?.gameId === gameId, total, resultsVisible: announceAt !== null && now >= announceAt };
}

export async function castVote(userId: string, gameId: string, ip: string | null) {
  await consumeRateLimit(`vote:user:${userId}`, { limit: 10, windowMs: 10 * 60 * 1000 });
  if (ip) await consumeRateLimit(`vote:ip:${ip}`, { limit: 30, windowMs: 10 * 60 * 1000 });

  const { game, eligibility } = await voteState(gameId, userId);
  if (!eligibility.ok) throw new ConflictError(eligibility.message);
  try {
    await prisma.publicVote.create({ data: { eventId: game.eventId, gameId: game.id, userId } });
  } catch (err) {
    if (isUniqueViolation(err)) throw new ConflictError("Bu etkinlikte oyunuzu zaten kullandınız.");
    throw err;
  }
  await audit({ actorId: userId, eventId: game.eventId, action: "vote.cast", entityType: "PublicVote", entityId: game.id });
}

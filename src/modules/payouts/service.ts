// Ücret tarifeleri, hakediş ve ödeme raporları (sunucu).
//
// Kabul testleri:
// 16 — Onayda tarife değeri hakedişe kopyalanır; tarife sonradan değişse de onaylı tutar değişmez.
// 17 — Onaylı hakediş düzenlenemez; düzeltme ayrı kayıtla yapılır. Veritabanı tetikleyicisi de bunu zorlar.
// 18 — Eğitmen yalnızca kendi hakedişini görür; sorgular kullanıcıya göre filtrelenir.

import { audit, auditData } from "@/lib/audit";
import { authorizeResource, can, type EventActor } from "@/lib/authz/permissions";
import { prisma } from "@/lib/db";
import { ConflictError, NotFoundError, ValidationError } from "@/lib/errors";
import { canTransition, effectiveAmount, isEditable, payoutAmount, resolveRate } from "./rules";

const num = (d: { toString(): string } | null | undefined) => (d === null || d === undefined ? null : Number(d.toString()));

export async function listRateCards(eventId: string) {
  return prisma.rateCard.findMany({
    where: { eventId },
    include: { user: { select: { name: true } }, session: { select: { title: true } } },
    orderBy: [{ role: "asc" }, { createdAt: "desc" }],
  });
}

export async function addRateCard(
  actor: EventActor,
  input: { role: "INSTRUCTOR" | "ASSISTANT"; userId: string; sessionId: string; hourlyRate: number; note: string },
) {
  if (input.sessionId) {
    const session = await prisma.trainingSession.findFirst({ where: { id: input.sessionId, eventId: actor.eventId } });
    if (!session) throw new NotFoundError("Oturum bulunamadı.");
  }
  if (input.userId) {
    const member = await prisma.eventRoleAssignment.findFirst({
      where: { eventId: actor.eventId, userId: input.userId, role: { in: ["INSTRUCTOR", "ASSISTANT_INSTRUCTOR"] } },
    });
    if (!member) throw new NotFoundError("Eğitmen bulunamadı.");
  }
  // Tarifeler değiştirilmez; yeni tarife eklenir ve en yenisi geçerli olur. Eski tarifeler geçmiş olarak kalır.
  const card = await prisma.rateCard.create({
    data: {
      eventId: actor.eventId,
      role: input.role,
      userId: input.userId || null,
      sessionId: input.sessionId || null,
      hourlyRate: input.hourlyRate,
      note: input.note,
    },
  });
  await audit({ actorId: actor.userId, eventId: actor.eventId, action: "payout.rate_added", entityType: "RateCard", entityId: card.id, after: input });
}

/** Gerçekleşen süreyi kaydeder; oturumun her eğitmeni için onay bekleyen hakediş oluşur ya da güncellenir. */
export async function recordActualMinutes(actor: EventActor, sessionId: string, minutes: number) {
  const session = await prisma.trainingSession.findFirst({
    where: { id: sessionId, eventId: actor.eventId },
    include: { staff: true, payouts: true },
  });
  if (!session) throw new NotFoundError("Oturum bulunamadı.");
  if (session.staff.length === 0) throw new ValidationError("Bu oturuma eğitmen atanmamış.");
  if (session.endsAt > new Date()) throw new ConflictError("Oturum bitmeden gerçekleşen süre girilemez.");
  if (session.payouts.some((p) => !isEditable(p.status))) {
    throw new ConflictError("Bu oturumun hakedişi onaylandı; süre artık değiştirilemez. Gerekirse düzeltme kaydı ekleyin.");
  }

  await prisma.$transaction(async (tx) => {
    await tx.trainingSession.update({ where: { id: session.id }, data: { actualMinutes: minutes } });
    for (const s of session.staff) {
      await tx.payout.upsert({
        where: { sessionId_userId: { sessionId: session.id, userId: s.userId } },
        update: { minutes, role: s.role },
        create: { eventId: actor.eventId, sessionId: session.id, userId: s.userId, role: s.role, minutes },
      });
    }
    await tx.auditLog.create({
      data: auditData({
        actorId: actor.userId,
        eventId: actor.eventId,
        action: "payout.actual_recorded",
        entityType: "TrainingSession",
        entityId: session.id,
        before: { actualMinutes: session.actualMinutes },
        after: { actualMinutes: minutes, planned: session.plannedMinutes },
      }),
    });
  });
}

/**
 * Onay: o anki tarife bulunur, tutar hesaplanır ve ikisi de hakedişe yazılır.
 * Koşullu güncelleme sayesinde aynı hakediş iki kez onaylanamaz.
 */
export async function approveSessionPayouts(actor: EventActor, sessionId: string): Promise<number> {
  const pending = await prisma.payout.findMany({ where: { sessionId, eventId: actor.eventId, status: "PENDING" } });
  if (pending.length === 0) throw new ConflictError("Onay bekleyen hakediş yok.");
  const cards = (await prisma.rateCard.findMany({ where: { eventId: actor.eventId } })).map((c) => ({
    role: c.role,
    userId: c.userId,
    sessionId: c.sessionId,
    hourlyRate: Number(c.hourlyRate),
    createdAt: c.createdAt,
  }));

  const missing = pending.filter((p) => resolveRate(cards, p) === null);
  if (missing.length > 0) {
    throw new ValidationError("Bazı eğitmenler için tarife tanımlı değil. Önce tarife ekleyin.");
  }

  const now = new Date();
  let approved = 0;
  await prisma.$transaction(async (tx) => {
    for (const p of pending) {
      const rate = resolveRate(cards, p)!;
      const result = await tx.payout.updateMany({
        where: { id: p.id, status: "PENDING" },
        data: {
          status: "APPROVED",
          hourlyRate: rate,
          amount: payoutAmount(p.minutes, rate),
          approvedAt: now,
          approvedById: actor.userId,
        },
      });
      approved += result.count;
      await tx.auditLog.create({
        data: auditData({
          actorId: actor.userId,
          eventId: actor.eventId,
          action: "payout.approved",
          entityType: "Payout",
          entityId: p.id,
          after: { minutes: p.minutes, hourlyRate: rate, amount: payoutAmount(p.minutes, rate) },
        }),
      });
    }
  });
  return approved;
}

async function findPayout(actor: EventActor, payoutId: string) {
  const payout = await prisma.payout.findFirst({ where: { id: payoutId, eventId: actor.eventId } });
  if (!payout) throw new NotFoundError("Hakediş bulunamadı.");
  return payout;
}

export async function markPaid(actor: EventActor, payoutId: string, note: string) {
  const payout = await findPayout(actor, payoutId);
  if (!canTransition(payout.status, "PAID")) throw new ConflictError("Yalnızca onaylı hakediş ödendi olarak işaretlenebilir.");
  const result = await prisma.payout.updateMany({
    where: { id: payout.id, status: "APPROVED" },
    data: { status: "PAID", paidAt: new Date(), paymentNote: note },
  });
  if (result.count !== 1) throw new ConflictError("Hakediş bu sırada değişti. Sayfayı yenileyin.");
  await audit({ actorId: actor.userId, eventId: actor.eventId, action: "payout.paid", entityType: "Payout", entityId: payout.id, after: { note } });
}

/** Onaylı hakediş düzeltmesi: tutar değişmez, ayrı bir kayıt eklenir. */
export async function addAdjustment(actor: EventActor, payoutId: string, input: { amountDelta: number; reason: string }) {
  const payout = await findPayout(actor, payoutId);
  if (payout.status === "PENDING") {
    throw new ConflictError("Onay bekleyen hakedişte düzeltme gerekmez; gerçekleşen süreyi değiştirin.");
  }
  const adjustment = await prisma.payoutAdjustment.create({
    data: { payoutId: payout.id, amountDelta: input.amountDelta, reason: input.reason, createdById: actor.userId },
  });
  await audit({
    actorId: actor.userId,
    eventId: actor.eventId,
    action: "payout.adjusted",
    entityType: "PayoutAdjustment",
    entityId: adjustment.id,
    after: { payoutId: payout.id, ...input },
  });
}

/**
 * Hakediş listesi. Ödeme yönetme izni olan herkesinkini, diğerleri (eğitmen) yalnızca kendisininkini görür.
 * Filtre sorguda uygulanır; başkasının kaydı hiç veritabanından okunmaz (kabul testi 18).
 */
export async function listPayouts(actor: EventActor) {
  // Raporları görebilen (organizatör) herkesinkini görür; arşivlenmiş etkinlikte de okunabilir.
  const seeAll = can(actor, "reports.view");
  if (!seeAll && !can(actor, "payouts.view.own")) return [];
  const rows = await prisma.payout.findMany({
    where: { eventId: actor.eventId, ...(seeAll ? {} : { userId: actor.userId }) },
    include: {
      user: { select: { id: true, name: true } },
      session: { select: { title: true, startsAt: true, plannedMinutes: true } },
      adjustments: { include: { createdBy: { select: { name: true } } }, orderBy: { createdAt: "asc" } },
    },
    orderBy: [{ session: { startsAt: "asc" } }, { role: "asc" }],
  });
  return rows.map((p) => ({
    ...p,
    hourlyRateNumber: num(p.hourlyRate),
    amountNumber: num(p.amount),
    total: effectiveAmount(
      num(p.amount),
      p.adjustments.map((a) => ({ amountDelta: Number(a.amountDelta) })),
    ),
  }));
}

/** Tek hakediş (API için). Sahibi ya da ödeme yöneticisi değilse 404. */
export async function getPayoutFor(actor: EventActor, payoutId: string) {
  const payout = await prisma.payout.findFirst({
    where: { id: payoutId, eventId: actor.eventId },
    include: { adjustments: true, session: { select: { title: true } } },
  });
  if (!payout) throw new NotFoundError("Hakediş bulunamadı.");
  authorizeResource(actor, { ownerIds: [payout.userId] }, { ownPermission: "payouts.view.own", anyPermission: "reports.view" });
  return {
    id: payout.id,
    session: payout.session.title,
    role: payout.role,
    minutes: payout.minutes,
    hourlyRate: num(payout.hourlyRate),
    amount: num(payout.amount),
    status: payout.status,
    adjustments: payout.adjustments.map((a) => ({ amountDelta: Number(a.amountDelta), reason: a.reason, at: a.createdAt })),
    total: effectiveAmount(num(payout.amount), payout.adjustments.map((a) => ({ amountDelta: Number(a.amountDelta) }))),
  };
}

/** Kişi bazında toplam süre ve tutar, etkinliğin toplam eğitim maliyeti. Onay bekleyenler tutara girmez. */
export function payoutReport(rows: Awaited<ReturnType<typeof listPayouts>>) {
  const byPerson = new Map<string, { name: string; minutes: number; approved: number; paid: number; pendingMinutes: number }>();
  for (const r of rows) {
    const entry = byPerson.get(r.userId) ?? { name: r.user.name, minutes: 0, approved: 0, paid: 0, pendingMinutes: 0 };
    if (r.status === "PENDING") entry.pendingMinutes += r.minutes;
    else {
      entry.minutes += r.minutes;
      entry.approved += r.total;
      if (r.status === "PAID") entry.paid += r.total;
    }
    byPerson.set(r.userId, entry);
  }
  const people = [...byPerson.entries()].map(([userId, v]) => ({ userId, ...v }));
  const totalCost = Math.round(people.reduce((s, p) => s + p.approved, 0) * 100) / 100;
  return { people, totalCost };
}

// Game Jam süreci: tema açıklama, teslim süresi, destek talepleri (sunucu).

import { audit } from "@/lib/audit";
import { can, type EventActor } from "@/lib/authz/permissions";
import { formatDateTime } from "@/lib/datetime";
import { prisma } from "@/lib/db";
import type { Prisma } from "@/generated/prisma/client";
import { ConflictError, ForbiddenError, NotFoundError, ValidationError } from "@/lib/errors";
import { escapeHtml } from "@/lib/mail/mailer";
import { emailData } from "@/lib/mail/queue";
import { effectiveDeadline, themeForViewer } from "./rules";

/**
 * Jam başlangıcı ve geçerli son tarih. İşlem (transaction) içinden çağrılırken işlemin kendi istemcisi verilir;
 * kilit tutan bir işlem havuzdan ikinci bir bağlantı beklemesin (yük altında havuz tükenir).
 */
export async function getJamTiming(eventId: string, db: Prisma.TransactionClient = prisma) {
  const competition = await db.eventPhase.findUnique({ where: { eventId_type: { eventId, type: "COMPETITION" } } });
  const settings = await db.eventSettings.findUnique({ where: { eventId }, select: { extendedDeadline: true } });
  const extended = settings?.extendedDeadline ?? null;
  return {
    startsAt: competition?.startsAt ?? null,
    endsAt: competition?.endsAt ?? null,
    extended,
    deadline: effectiveDeadline(competition?.endsAt ?? null, extended),
  };
}

/** Görüntüleyen kişiye göre tema. Açıklanmadan önce başlık ve açıklama veritabanından okunsa da dışarı verilmez. */
export async function themeFor(eventId: string, actor: EventActor | null, now: Date = new Date()) {
  const theme = await prisma.jamTheme.findUnique({ where: { eventId } });
  return themeForViewer(theme, now, actor ? can(actor, "jam.manage") : false);
}

export async function getJamThemeForManager(eventId: string) {
  return prisma.jamTheme.findUnique({ where: { eventId }, include: { updatedBy: { select: { name: true } } } });
}

export async function saveJamTheme(actor: EventActor, input: { title: string; description: string; revealAt: Date }) {
  const before = await prisma.jamTheme.findUnique({ where: { eventId: actor.eventId } });
  const now = new Date();
  // Açıklanma zamanı ileriye alınırsa bildirim yeniden gönderilecek.
  const notifiedAt = before?.notifiedAt && input.revealAt <= now ? before.notifiedAt : null;
  await prisma.jamTheme.upsert({
    where: { eventId: actor.eventId },
    update: { ...input, notifiedAt, updatedById: actor.userId },
    create: { eventId: actor.eventId, ...input, updatedById: actor.userId },
  });
  await audit({
    actorId: actor.userId,
    eventId: actor.eventId,
    action: "jam.theme_saved",
    entityType: "JamTheme",
    entityId: actor.eventId,
    before: before ? { title: before.title, revealAt: before.revealAt } : undefined,
    after: { title: input.title, revealAt: input.revealAt },
  });
}

/** Süre uzatma: yalnızca ileri alınabilir, gerekçe zorunlu ve denetim kaydına yazılır. */
export async function extendDeadline(actor: EventActor, input: { deadline: Date; reason: string }) {
  const timing = await getJamTiming(actor.eventId);
  if (!timing.deadline) throw new ValidationError("Önce takvimde yarışma aşamasını tanımlayın.");
  if (input.deadline <= timing.deadline) {
    throw new ValidationError("Yeni son tarih mevcut son tarihten sonra olmalı.", {
      deadline: [`Şu anki son tarih: ${formatDateTime(timing.deadline)}`],
    });
  }
  await prisma.eventSettings.update({ where: { eventId: actor.eventId }, data: { extendedDeadline: input.deadline } });
  await audit({
    actorId: actor.userId,
    eventId: actor.eventId,
    action: "jam.deadline_extended",
    entityType: "EventSettings",
    entityId: actor.eventId,
    before: { deadline: timing.deadline },
    after: { deadline: input.deadline, reason: input.reason },
  });
}

/**
 * Zamanlanmış iş: açıklanma zamanı gelen temalar için katılımcılara e-posta.
 * Koşullu güncelleme sayesinde iki iş aynı anda çalışsa da e-posta bir kez gider.
 */
export async function notifyRevealedThemes(appUrl: string, now: Date = new Date()): Promise<number> {
  const due = await prisma.jamTheme.findMany({
    where: { revealAt: { lte: now }, notifiedAt: null },
    include: { event: { select: { name: true, slug: true } } },
  });
  let notified = 0;
  for (const theme of due) {
    await prisma.$transaction(async (tx) => {
      const claimed = await tx.jamTheme.updateMany({ where: { eventId: theme.eventId, notifiedAt: null }, data: { notifiedAt: now } });
      if (claimed.count !== 1) return;
      const people = await tx.user.findMany({
        where: { isActive: true, roleAssignments: { some: { eventId: theme.eventId, role: "PARTICIPANT" } } },
        select: { email: true, name: true },
      });
      const link = `${appUrl}/etkinlik/${theme.event.slug}/jam`;
      for (const p of people) {
        await tx.emailMessage.create({
          data: emailData({
            kind: "jam.theme_revealed",
            eventId: theme.eventId,
            to: p.email,
            subject: `${theme.event.name}: Jam teması açıklandı!`,
            text: `Merhaba ${p.name},\n\nJam teması: ${theme.title}\n\nAyrıntılar ve geri sayım: ${link}`,
            html: `<p>Merhaba ${escapeHtml(p.name)},</p><p>Jam teması: <strong>${escapeHtml(theme.title)}</strong></p><p><a href="${link}">Ayrıntılar ve geri sayım</a></p>`,
          }),
        });
      }
      notified += people.length;
    });
  }
  return notified;
}

// ── Destek talepleri ────────────────────────────────────────────

export async function openTicket(actor: EventActor, teamId: string, input: { title: string; body: string }) {
  const member = await prisma.teamMember.findUnique({
    where: { eventId_userId: { eventId: actor.eventId, userId: actor.userId } },
  });
  if (!member || member.teamId !== teamId) throw new ForbiddenError("Yalnızca kendi takımınız adına talep açabilirsiniz.");
  await prisma.supportTicket.create({
    data: { eventId: actor.eventId, teamId, openedById: actor.userId, title: input.title, body: input.body },
  });
}

export function listTickets(eventId: string) {
  return prisma.supportTicket.findMany({
    where: { eventId },
    include: {
      team: { select: { id: true, name: true } },
      openedBy: { select: { name: true } },
      claimedBy: { select: { id: true, name: true } },
    },
    orderBy: [{ status: "asc" }, { createdAt: "asc" }],
  });
}

/** Talebi üstlenir. Aynı anda iki eğitmen üstlenmeye çalışırsa yalnızca biri başarılı olur. */
export async function claimTicket(actor: EventActor, ticketId: string) {
  const result = await prisma.supportTicket.updateMany({
    where: { id: ticketId, eventId: actor.eventId, status: "OPEN" },
    data: { status: "CLAIMED", claimedById: actor.userId, claimedAt: new Date() },
  });
  if (result.count !== 1) throw new ConflictError("Bu talep başka biri tarafından üstlenilmiş ya da kapanmış.");
  await audit({ actorId: actor.userId, eventId: actor.eventId, action: "support.claimed", entityType: "SupportTicket", entityId: ticketId });
}

export async function resolveTicket(actor: EventActor, ticketId: string, resolution: string) {
  const ticket = await prisma.supportTicket.findFirst({ where: { id: ticketId, eventId: actor.eventId } });
  if (!ticket) throw new NotFoundError("Talep bulunamadı.");
  if (ticket.status !== "CLAIMED") throw new ConflictError("Önce talebi üstlenin.");
  if (ticket.claimedById !== actor.userId && !can(actor, "teams.manage")) {
    throw new ForbiddenError("Talebi yalnızca üstlenen kişi kapatabilir.");
  }
  const result = await prisma.supportTicket.updateMany({
    where: { id: ticket.id, status: "CLAIMED" },
    data: { status: "RESOLVED", resolvedAt: new Date(), resolution },
  });
  if (result.count !== 1) throw new ConflictError("Talep bu sırada değişti.");
  await audit({
    actorId: actor.userId,
    eventId: actor.eventId,
    action: "support.resolved",
    entityType: "SupportTicket",
    entityId: ticket.id,
    after: { resolution },
  });
}

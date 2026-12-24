// Davetle hesap açma (öğrenci olmayanlar: eğitmen, yardımcı eğitmen, jüri, organizatör).
//
// - Sistem yöneticisi Kullanıcılar sayfasından, organizatör etkinliğin Roller sayfasından davet eder.
// - Hesap açma, rol ataması, davet e-postasının kuyruğa yazılması ve işlem kaydı tek transaction'dadır.
// - Davet edilen hesabın şifresi yoktur; kişi e-postadaki tek kullanımlık bağlantıda (72 saat) şifresini
//   belirleyene kadar giriş yapamaz. Şifre belirlenince e-postası doğrulanmış sayılır.
// - Bağlantının kendisi hiçbir yerde saklanmaz ve ekranda gösterilmez; gönderim anında üretilir
//   (invite-send.ts), veritabanında yalnızca özeti durur.
// - Davet hiçbir zaman sistem yöneticisi oluşturmaz; atanabilen roller ASSIGNABLE_ROLES ile sınırlıdır.

import { auditData } from "@/lib/audit";
import { hashPassword } from "@/lib/auth/password";
import { hashToken } from "@/lib/auth/tokens";
import { appUrl } from "@/lib/app-url";
import { authorize, authorizeSystem, type EventActor, type SystemActor } from "@/lib/authz/permissions";
import { prisma } from "@/lib/db";
import { ConflictError, NotFoundError, RateLimitError, ValidationError } from "@/lib/errors";
import { emailData } from "@/lib/mail/queue";
import type { EventRole, Prisma } from "@/generated/prisma/client";
import { ASSIGNABLE_ROLES } from "@/modules/events/event.schema";
import { assignRole } from "@/modules/events/service";
import {
  canSendInvite,
  EMAIL_TAKEN,
  INVALID_INVITE_LINK,
  INVITE_MAIL_KIND,
  INVITE_RATE_LIMITED,
  inviteMail,
  inviteTokenProblem,
  isAssignableRole,
  isInvitePending,
  nameForNewAccount,
  type AssignableRole,
  type InviteInput,
} from "./invite-rules";

type Assignment = { eventId: string; eventName: string; role: AssignableRole };

async function invitesSentSince(email: string, since: Date): Promise<number> {
  return prisma.emailMessage.count({ where: { kind: INVITE_MAIL_KIND, to: email, createdAt: { gt: since } } });
}

async function assertCanSend(email: string): Promise<void> {
  if (!canSendInvite(await invitesSentSince(email, new Date(Date.now() - 3_600_000)))) throw new RateLimitError(INVITE_RATE_LIMITED);
}

/** Hesap, (varsa) rol, davet e-postası ve işlem kayıtları tek transaction'da. */
async function createInvitedAccount(actorId: string, name: string, email: string, assignment: Assignment | null): Promise<{ userId: string }> {
  await assertCanSend(email);
  try {
    const userId = await prisma.$transaction(async (tx) => {
      const user = await tx.user.create({ data: { email, name } });
      if (assignment) {
        const ra = await tx.eventRoleAssignment.create({
          data: { eventId: assignment.eventId, userId: user.id, role: assignment.role, createdById: actorId },
        });
        await tx.auditLog.create({
          data: auditData({
            actorId,
            eventId: assignment.eventId,
            action: "event.role_assigned",
            entityType: "EventRoleAssignment",
            entityId: ra.id,
            after: { userId: user.id, role: assignment.role },
          }),
        });
      }
      await tx.emailMessage.create({
        data: emailData(
          inviteMail({
            to: email,
            name,
            appUrl: appUrl(),
            eventId: assignment?.eventId ?? null,
            event: assignment ? { name: assignment.eventName, role: assignment.role } : null,
          }),
        ),
      });
      await tx.auditLog.create({
        data: auditData({
          actorId,
          eventId: assignment?.eventId ?? null,
          action: "user.invited",
          entityType: "User",
          entityId: user.id,
          after: { email, role: assignment?.role ?? null },
        }),
      });
      return user.id;
    });
    return { userId };
  } catch (err) {
    // Aynı adrese iki davet aynı anda gelirse benzersizlik kuralı ikincisini durdurur.
    if ((err as { code?: string }).code === "P2002") throw new ConflictError(EMAIL_TAKEN);
    throw err;
  }
}

/** Kullanıcılar sayfası: sistem yöneticisi kişi davet eder; isterse bir etkinliğe rolle ekler. */
export async function inviteUser(actor: SystemActor, input: InviteInput): Promise<{ userId: string }> {
  authorizeSystem(actor, "system.users.manage");
  let assignment: Assignment | null = null;
  if (input.assignment) {
    const event = await prisma.event.findUnique({ where: { id: input.assignment.eventId }, select: { id: true, name: true, status: true } });
    if (!event) throw new ValidationError("Etkinlik bulunamadı.", { eventId: ["Listeden bir etkinlik seçin."] });
    if (event.status === "ARCHIVED") throw new ValidationError("Arşivlenmiş etkinliğe rol atanamaz.", { eventId: ["Arşivlenmiş etkinliğe rol atanamaz."] });
    if (!isAssignableRole(input.assignment.role)) throw new ValidationError("Bu rol davetle verilemez.", { role: ["Listeden bir rol seçin."] });
    assignment = { eventId: event.id, eventName: event.name, role: input.assignment.role };
  }
  if (await prisma.user.findUnique({ where: { email: input.email }, select: { id: true } })) {
    throw new ConflictError(EMAIL_TAKEN);
  }
  return createInvitedAccount(actor.userId, input.name, input.email, assignment);
}

/**
 * Etkinliğin Roller sayfası. Hesap varsa bugünkü gibi yalnızca rol atanır; yoksa ad soyad zorunludur,
 * hesap açılır, rol verilir ve davet gider.
 */
export async function assignRoleOrInvite(
  actor: EventActor,
  input: { email: string; role: EventRole; name: string },
): Promise<"assigned" | "invited"> {
  authorize(actor, "event.roles.assign");
  if (!isAssignableRole(input.role)) throw new ValidationError("Bu rol buradan verilemez.", { role: ["Listeden bir rol seçin."] });

  if (await prisma.user.findUnique({ where: { email: input.email }, select: { id: true } })) {
    await assignRole(actor, input.email, input.role);
    return "assigned";
  }
  const name = nameForNewAccount(input.name);
  if (!name) {
    throw new ValidationError("Bu e-postayla bir hesap yok. Davet göndermek için kişinin adını ve soyadını girin.", {
      name: ["Hesap yok: davet için ad ve soyadı girin."],
    });
  }
  const event = await prisma.event.findUniqueOrThrow({ where: { id: actor.eventId }, select: { name: true } });
  await createInvitedAccount(actor.userId, name, input.email, { eventId: actor.eventId, eventName: event.name, role: input.role });
  return "invited";
}

/** Bekleyen daveti yeniden gönderir: eski bağlantılar hemen geçersiz olur. */
async function resend(actorId: string, userId: string, eventId: string | null): Promise<void> {
  const user = await prisma.user.findUnique({ where: { id: userId }, select: { id: true, email: true, name: true, passwordHash: true, isActive: true } });
  if (!user) throw new NotFoundError("Kullanıcı bulunamadı.");
  if (!isInvitePending(user)) throw new ConflictError("Bu kişinin bekleyen daveti yok: şifresini belirlemiş ya da hesabı pasif.");
  await assertCanSend(user.email);

  const ra = await prisma.eventRoleAssignment.findFirst({
    where: { userId, ...(eventId ? { eventId } : {}), role: { in: [...ASSIGNABLE_ROLES] } },
    orderBy: { createdAt: "desc" },
    select: { eventId: true, role: true, event: { select: { name: true } } },
  });
  const now = new Date();
  await prisma.$transaction([
    prisma.authToken.updateMany({ where: { userId, type: "ACTIVATION", usedAt: null }, data: { usedAt: now } }),
    prisma.emailMessage.create({
      data: emailData(
        inviteMail({
          to: user.email,
          name: user.name,
          appUrl: appUrl(),
          eventId: ra?.eventId ?? eventId,
          event: ra ? { name: ra.event.name, role: ra.role } : null,
        }),
      ),
    }),
    prisma.auditLog.create({
      data: auditData({ actorId, eventId, action: "user.invite_resent", entityType: "User", entityId: userId }),
    }),
  ]);
}

export async function resendInviteAsAdmin(actor: SystemActor, userId: string): Promise<void> {
  authorizeSystem(actor, "system.users.manage");
  await resend(actor.userId, userId, null);
}

/** Organizatör yalnızca kendi etkinliğinde rolü olan kişinin davetini yeniden gönderebilir. */
export async function resendInviteForEvent(actor: EventActor, userId: string): Promise<void> {
  authorize(actor, "event.roles.assign");
  const inEvent = await prisma.eventRoleAssignment.count({ where: { eventId: actor.eventId, userId } });
  if (inEvent === 0) throw new NotFoundError("Kullanıcı bulunamadı.");
  await resend(actor.userId, userId, actor.eventId);
}

async function findInviteToken(token: string) {
  const row = await prisma.authToken.findUnique({
    where: { tokenHash: hashToken(token) },
    select: { id: true, userId: true, type: true, usedAt: true, expiresAt: true, user: { select: { isActive: true, passwordHash: true } } },
  });
  return row
    ? { id: row.id, userId: row.userId, type: row.type, usedAt: row.usedAt, expiresAt: row.expiresAt, userActive: row.user.isActive, hasPassword: row.user.passwordHash !== null }
    : null;
}

/** Sayfa açılırken: bağlantı geçerliyse form gösterilir; değilse neden ayrıntısız söylenir. */
export async function inviteLinkIsUsable(token: string, now: Date = new Date()): Promise<boolean> {
  return inviteTokenProblem(await findInviteToken(token), now) === null;
}

class AlreadyActive extends Error {}

/** Davet bağlantısında şifre belirleme. Bağlantı yalnızca bir kez kullanılır. */
export async function acceptInvite(input: { token: string; newPassword: string; ipAddress?: string | null }): Promise<void> {
  const now = new Date();
  const record = await findInviteToken(input.token);
  if (inviteTokenProblem(record, now) !== null || !record) throw new ValidationError(INVALID_INVITE_LINK);

  const passwordHash = await hashPassword(input.newPassword);
  try {
    await prisma.$transaction(async (tx: Prisma.TransactionClient) => {
      // "usedAt: null" şartı: aynı bağlantı aynı anda iki kez gönderilse bile yalnızca biri geçer.
      const consumed = await tx.authToken.updateMany({
        where: { id: record.id, type: "ACTIVATION", usedAt: null, expiresAt: { gt: now } },
        data: { usedAt: now },
      });
      if (consumed.count !== 1) throw new AlreadyActive();
      const updated = await tx.user.updateMany({
        where: { id: record.userId, passwordHash: null, isActive: true },
        data: { passwordHash, emailVerifiedAt: now, mustChangePassword: false },
      });
      if (updated.count !== 1) throw new AlreadyActive();
      await tx.auditLog.create({
        data: { ...auditData({ actorId: record.userId, action: "user.invite_accepted", entityType: "User", entityId: record.userId }), ipAddress: input.ipAddress ?? null },
      });
    });
  } catch (err) {
    if (err instanceof AlreadyActive) throw new ValidationError(INVALID_INVITE_LINK);
    throw err;
  }
}


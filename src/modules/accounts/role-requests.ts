// Rol isteklerinin listelenmesi ve karara bağlanması (onay / ret).
//
// Onayda rol ataması, isteğin durumu, işlem kayıtları ve kişiye gidecek e-posta tek transaction'dadır.
// İstek, durumu hâlâ PENDING ise güncellenir; iki kişi aynı anda karar verirse yalnızca biri geçer.

import { auditData } from "@/lib/audit";
import { authorize, authorizeSystem, type EventActor, type SystemActor } from "@/lib/authz/permissions";
import { prisma } from "@/lib/db";
import { ConflictError, ForbiddenError, NotFoundError } from "@/lib/errors";
import { emailData } from "@/lib/mail/queue";
import {
  canDecideRoleRequest,
  ORGANIZER_ONLY_ADMIN,
  REQUEST_ALREADY_DECIDED,
  roleDecisionMail,
  roleRequestProblem,
  type RoleDecision,
} from "./role-request-rules";

const requestSelect = {
  id: true,
  role: true,
  status: true,
  createdAt: true,
  event: { select: { id: true, name: true, slug: true } },
  user: { select: { id: true, name: true, email: true, emailVerifiedAt: true, isActive: true } },
} as const;

/** Sistem yöneticisi için bütün etkinliklerdeki bekleyen istekler. */
export async function listPendingRoleRequests(actor: SystemActor) {
  authorizeSystem(actor, "system.users.manage");
  return prisma.roleRequest.findMany({ where: { status: "PENDING" }, select: requestSelect, orderBy: { createdAt: "asc" } });
}

/** Etkinliğin Roller sayfası için o etkinliğe gelen bekleyen istekler. */
export async function listEventRoleRequests(actor: EventActor) {
  authorize(actor, "event.roles.assign");
  return prisma.roleRequest.findMany({
    where: { eventId: actor.eventId, status: "PENDING" },
    select: requestSelect,
    orderBy: { createdAt: "asc" },
  });
}

/** Kişinin kendi istekleri (panelde durumu görünsün diye). */
export async function myRoleRequests(userId: string) {
  return prisma.roleRequest.findMany({
    where: { userId },
    select: { id: true, role: true, status: true, createdAt: true, event: { select: { name: true, slug: true } } },
    orderBy: { createdAt: "desc" },
  });
}

export async function decideRoleRequestAsAdmin(actor: SystemActor, requestId: string, decision: RoleDecision, appUrl: string) {
  authorizeSystem(actor, "system.users.manage");
  return decide(actor.userId, requestId, decision, appUrl, null);
}

/** Organizatör yalnızca kendi etkinliğindeki isteklere karar verir; organizatör rolü isteğine veremez. */
export async function decideRoleRequestForEvent(actor: EventActor, requestId: string, decision: RoleDecision, appUrl: string) {
  authorize(actor, "event.roles.assign");
  const request = await prisma.roleRequest.findFirst({ where: { id: requestId, eventId: actor.eventId }, select: { role: true } });
  if (!request) throw new NotFoundError("İstek bulunamadı.");
  const organizesEvent = actor.roles.includes("ORGANIZER");
  if (!canDecideRoleRequest({ isSystemAdmin: actor.isSystemAdmin, organizesEvent }, request.role)) {
    throw new ForbiddenError(ORGANIZER_ONLY_ADMIN);
  }
  return decide(actor.userId, requestId, decision, appUrl, actor.eventId);
}

async function decide(actorId: string, requestId: string, decision: RoleDecision, appUrl: string, eventId: string | null) {
  const now = new Date();
  return prisma.$transaction(async (tx) => {
    const request = await tx.roleRequest.findFirst({
      where: { id: requestId, ...(eventId ? { eventId } : {}) },
      select: {
        id: true,
        role: true,
        status: true,
        userId: true,
        eventId: true,
        event: { select: { name: true, status: true } },
        user: { select: { name: true, email: true, emailVerifiedAt: true, isActive: true } },
      },
    });
    if (!request) throw new NotFoundError("İstek bulunamadı.");
    const problem = roleRequestProblem(request, request.user, request.event, decision);
    if (problem) throw new ConflictError(problem);

    const approved = decision === "approve";
    const updated = await tx.roleRequest.updateMany({
      where: { id: request.id, status: "PENDING" },
      data: { status: approved ? "APPROVED" : "REJECTED", decidedById: actorId, decidedAt: now },
    });
    if (updated.count !== 1) throw new ConflictError(REQUEST_ALREADY_DECIDED);

    if (approved) {
      // Organizatör rolü aynı kişiye elle de atanmış olabilir; o zaman yeni atama yapılmaz.
      const assignment = await tx.eventRoleAssignment.upsert({
        where: { eventId_userId_role: { eventId: request.eventId, userId: request.userId, role: request.role } },
        create: { eventId: request.eventId, userId: request.userId, role: request.role, createdById: actorId },
        update: {},
      });
      await tx.auditLog.create({
        data: auditData({
          actorId,
          eventId: request.eventId,
          action: "event.role_assigned",
          entityType: "EventRoleAssignment",
          entityId: assignment.id,
          after: { userId: request.userId, role: request.role, roleRequestId: request.id },
        }),
      });
    }
    await tx.auditLog.create({
      data: auditData({
        actorId,
        eventId: request.eventId,
        action: approved ? "role_request.approved" : "role_request.rejected",
        entityType: "RoleRequest",
        entityId: request.id,
        before: { status: "PENDING" },
        after: { status: approved ? "APPROVED" : "REJECTED", role: request.role, userId: request.userId },
      }),
    });
    await tx.emailMessage.create({
      data: emailData(
        roleDecisionMail({
          to: request.user.email,
          name: request.user.name,
          eventName: request.event.name,
          role: request.role,
          approved,
          appUrl,
        }),
      ),
    });
    return { approved, userId: request.userId };
  });
}

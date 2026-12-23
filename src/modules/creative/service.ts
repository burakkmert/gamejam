// Yaratıcı girdiler (sunucu).

import { audit } from "@/lib/audit";
import type { EventActor } from "@/lib/authz/permissions";
import { prisma } from "@/lib/db";
import { ConflictError, ForbiddenError, ValidationError } from "@/lib/errors";
import { completion, DEFAULT_CREATIVE_TYPES, isEditableUntil, validateCreativeInputs } from "./rules";

/** Etkinliğin girdi türleri; hiç tanımlanmamışsa varsayılanlar oluşturulur. */
export async function ensureCreativeTypes(eventId: string) {
  const existing = await prisma.creativeInputType.findMany({ where: { eventId }, orderBy: { order: "asc" } });
  if (existing.length > 0) return existing;
  await prisma.creativeInputType.createMany({ data: DEFAULT_CREATIVE_TYPES.map((t) => ({ ...t, eventId })) });
  return prisma.creativeInputType.findMany({ where: { eventId }, orderBy: { order: "asc" } });
}

/** Son düzenleme zamanı: ayarda verilmişse o, yoksa yarışma aşamasının başlangıcı. */
export async function creativeDeadline(eventId: string): Promise<Date | null> {
  const settings = await prisma.eventSettings.findUnique({ where: { eventId }, select: { creativeDeadline: true } });
  if (settings?.creativeDeadline) return settings.creativeDeadline;
  const competition = await prisma.eventPhase.findUnique({ where: { eventId_type: { eventId, type: "COMPETITION" } } });
  return competition?.startsAt ?? null;
}

/**
 * Görüntüleyen kişinin girdilerini görebileceği kişiler: kendisi ve takım arkadaşları.
 * Takımı yoksa (ya da takımdan çıkarıldıysa) yalnızca kendisi. Organizatör de dahil başka kimse görmez.
 */
export async function visibleOwnerIds(eventId: string, viewerId: string): Promise<string[]> {
  const membership = await prisma.teamMember.findUnique({
    where: { eventId_userId: { eventId, userId: viewerId } },
    select: { team: { select: { members: { select: { userId: true } } } } },
  });
  const teammates = membership?.team.members.map((m) => m.userId) ?? [];
  return [...new Set([viewerId, ...teammates])];
}

/** Takım arkadaşlarının girdileri (yalnızca takım üyesi olan görüntüleyen için). */
export async function teamCreativeInputs(eventId: string, viewerId: string) {
  const owners = await visibleOwnerIds(eventId, viewerId);
  return prisma.creativeInput.findMany({
    where: { eventId, userId: { in: owners } },
    include: { user: { select: { id: true, name: true } }, type: { select: { kind: true, label: true, count: true } } },
    orderBy: [{ userId: "asc" }, { type: { order: "asc" } }, { position: "asc" }],
  });
}

export async function loadMyCreativeInputs(actor: EventActor) {
  const [types, deadline, owners] = await Promise.all([
    ensureCreativeTypes(actor.eventId),
    creativeDeadline(actor.eventId),
    visibleOwnerIds(actor.eventId, actor.userId),
  ]);
  // Gizlilik sorguda uygulanır: yalnızca görülebilir kişilerin girdileri veritabanından okunur.
  const inputs = await prisma.creativeInput.findMany({
    where: { eventId: actor.eventId, userId: { in: owners } },
    orderBy: [{ typeId: "asc" }, { position: "asc" }],
  });
  const mine = inputs.filter((i) => i.userId === actor.userId);
  return { types, deadline, mine, editable: isEditableUntil(deadline, new Date()), progress: completion(types, mine) };
}

export async function saveCreativeInputs(actor: EventActor, formData: FormData) {
  if (!actor.roles.includes("PARTICIPANT")) throw new ForbiddenError("Yalnızca katılımcılar yaratıcı girdi gönderebilir.");
  const [types, deadline] = await Promise.all([ensureCreativeTypes(actor.eventId), creativeDeadline(actor.eventId)]);
  if (!isEditableUntil(deadline, new Date())) throw new ConflictError("Yaratıcı girdi süresi doldu; artık değiştirilemez.");

  const { values, errors } = validateCreativeInputs(types, (name) => {
    const v = formData.get(name);
    return typeof v === "string" ? v : null;
  });
  if (Object.keys(errors).length > 0) throw new ValidationError("Lütfen işaretli alanları düzeltin.", errors);

  await prisma.$transaction(async (tx) => {
    // Boş bırakılan alanlar silinir; doldurulanlar yazılır.
    await tx.creativeInput.deleteMany({ where: { eventId: actor.eventId, userId: actor.userId } });
    if (values.length > 0) {
      await tx.creativeInput.createMany({
        data: values.map((v) => ({ ...v, eventId: actor.eventId, userId: actor.userId })),
      });
    }
  });
  await audit({
    actorId: actor.userId,
    eventId: actor.eventId,
    action: "creative.saved",
    entityType: "CreativeInput",
    entityId: actor.userId,
    after: { count: values.length },
  });
  return completion(types, values);
}

/** Organizatör için: eksik girdisi olan katılımcılar. İçerik değil yalnızca sayılar gösterilir. */
export async function creativeCompletionList(eventId: string) {
  const [types, participants, inputs] = await Promise.all([
    ensureCreativeTypes(eventId),
    prisma.eventRoleAssignment.findMany({
      where: { eventId, role: "PARTICIPANT" },
      include: { user: { select: { id: true, name: true, email: true } } },
    }),
    prisma.creativeInput.findMany({ where: { eventId }, select: { userId: true, typeId: true, position: true } }),
  ]);
  return participants.map((p) => ({
    user: p.user,
    ...completion(types, inputs.filter((i) => i.userId === p.user.id)),
  }));
}

export async function saveCreativeTypes(
  actor: EventActor,
  input: { concept: number; color: number; sentence: number; deadline: Date | null },
) {
  const types = await ensureCreativeTypes(actor.eventId);
  const counts = { CONCEPT: input.concept, COLOR: input.color, SENTENCE: input.sentence } as const;
  await prisma.$transaction([
    ...types.map((t) => prisma.creativeInputType.update({ where: { id: t.id }, data: { count: counts[t.kind] } })),
    prisma.eventSettings.update({ where: { eventId: actor.eventId }, data: { creativeDeadline: input.deadline } }),
  ]);
  await audit({
    actorId: actor.userId,
    eventId: actor.eventId,
    action: "creative.types_updated",
    entityType: "EventSettings",
    entityId: actor.eventId,
    after: input,
  });
}

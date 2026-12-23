// Bütçe, sponsorluk tutarları, envanter ve tahsisler, ikram planı, organizatör görevleri
// ve maliyet raporu. Yetki kontrolü çağıran tarafta (server action / route) yapılır;
// burada her sorgu etkinlik kimliğiyle sınırlanır, başka etkinliğin kaydına dokunulamaz.

import { audit, auditData } from "@/lib/audit";
import type { EventActor } from "@/lib/authz/permissions";
import { prisma } from "@/lib/db";
import { ConflictError, NotFoundError, ValidationError } from "@/lib/errors";
import { isFilled, storeUpload } from "@/lib/storage/files";
import { listPayouts } from "@/modules/payouts/service";
import type { z } from "zod";
import {
  availableQuantity,
  canSetQuantity,
  completedAtFor,
  costReport,
  suggestedHeadcount,
  type assignmentSchema,
  type budgetItemSchema,
  type cateringSchema,
  type equipmentSchema,
  type organizerTaskSchema,
  type sponsorFinanceSchema,
} from "./rules";

const num = (d: { toString(): string } | null) => (d === null ? null : Number(d.toString()));

/* ======================= Bütçe kalemleri ======================= */

export async function listBudgetItems(eventId: string) {
  const rows = await prisma.budgetItem.findMany({
    where: { eventId },
    include: { createdBy: { select: { name: true } } },
    orderBy: [{ occurredOn: "desc" }, { createdAt: "desc" }],
  });
  return rows.map((r) => ({ ...r, amountNumber: Number(r.amount) }));
}

export async function addBudgetItem(actor: EventActor, input: z.infer<typeof budgetItemSchema>) {
  const item = await prisma.budgetItem.create({
    data: { eventId: actor.eventId, createdById: actor.userId, ...input },
  });
  await audit({
    actorId: actor.userId,
    eventId: actor.eventId,
    action: "budget.item_added",
    entityType: "BudgetItem",
    entityId: item.id,
    after: { ...input, occurredOn: input.occurredOn.toISOString().slice(0, 10) },
  });
}

export async function removeBudgetItem(actor: EventActor, itemId: string) {
  const item = await prisma.budgetItem.findFirst({ where: { id: itemId, eventId: actor.eventId } });
  if (!item) throw new NotFoundError("Bütçe kalemi bulunamadı.");
  await prisma.$transaction([
    prisma.budgetItem.delete({ where: { id: item.id } }),
    prisma.auditLog.create({
      data: auditData({
        actorId: actor.userId,
        eventId: actor.eventId,
        action: "budget.item_removed",
        entityType: "BudgetItem",
        entityId: item.id,
        before: { kind: item.kind, category: item.category, description: item.description, amount: Number(item.amount) },
      }),
    }),
  ]);
}

/* ======================= Sponsorluk tutarları ve logo ======================= */

export async function updateSponsorFinance(
  actor: EventActor,
  sponsorId: string,
  input: z.infer<typeof sponsorFinanceSchema>,
  logo: FormDataEntryValue | null,
) {
  const sponsor = await prisma.eventSponsor.findFirst({ where: { id: sponsorId, eventId: actor.eventId } });
  if (!sponsor) throw new NotFoundError("Sponsor bulunamadı.");
  if (input.contribution === "CASH" && (input.amount === null || input.amount <= 0)) {
    throw new ValidationError("Nakdi sponsorlukta tutar girilmelidir.", { amount: ["Tutarı girin."] });
  }
  let logoFileId = sponsor.logoFileId;
  if (isFilled(logo)) {
    const file = await storeUpload({ file: logo, kind: "image", bucket: "PUBLIC", field: "logo", uploadedById: actor.userId, eventId: actor.eventId });
    logoFileId = file.id;
  }
  const inKindNote = input.contribution === "IN_KIND" ? input.inKindNote : "";
  await prisma.eventSponsor.update({
    where: { id: sponsor.id },
    data: { contribution: input.contribution, amount: input.amount, inKindNote, logoFileId },
  });
  await audit({
    actorId: actor.userId,
    eventId: actor.eventId,
    action: "budget.sponsor_updated",
    entityType: "EventSponsor",
    entityId: sponsor.id,
    before: { contribution: sponsor.contribution, amount: num(sponsor.amount), inKindNote: sponsor.inKindNote },
    after: { contribution: input.contribution, amount: input.amount, inKindNote, logoChanged: logoFileId !== sponsor.logoFileId },
  });
}

export async function listSponsorsWithFinance(eventId: string) {
  const rows = await prisma.eventSponsor.findMany({
    where: { eventId },
    orderBy: [{ order: "asc" }, { createdAt: "asc" }],
  });
  return rows.map((s) => ({ ...s, amountNumber: num(s.amount) }));
}

/* ======================= Envanter ve tahsis ======================= */

export async function listEquipment(eventId: string) {
  const rows = await prisma.equipmentItem.findMany({
    where: { eventId },
    include: {
      assignments: {
        include: { team: { select: { id: true, name: true } }, assignedBy: { select: { name: true } } },
        orderBy: [{ returnedAt: { sort: "asc", nulls: "first" } }, { assignedAt: "desc" }],
      },
    },
    orderBy: [{ category: "asc" }, { name: "asc" }],
  });
  return rows.map((item) => ({
    ...item,
    unitCostNumber: num(item.unitCost),
    available: availableQuantity(item.quantity, item.assignments),
  }));
}

export async function addEquipment(actor: EventActor, input: z.infer<typeof equipmentSchema>) {
  const item = await prisma.equipmentItem.create({ data: { eventId: actor.eventId, ...input } });
  await audit({
    actorId: actor.userId,
    eventId: actor.eventId,
    action: "equipment.added",
    entityType: "EquipmentItem",
    entityId: item.id,
    after: input,
  });
}

export async function updateEquipmentQuantity(actor: EventActor, itemId: string, quantity: number) {
  await prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "EquipmentItem" WHERE id = ${itemId} AND "eventId" = ${actor.eventId} FOR UPDATE`;
    const item = await tx.equipmentItem.findFirst({ where: { id: itemId, eventId: actor.eventId }, include: { assignments: true } });
    if (!item) throw new NotFoundError("Ekipman bulunamadı.");
    if (!canSetQuantity(quantity, item.assignments)) {
      const out = item.quantity - availableQuantity(item.quantity, item.assignments);
      throw new ValidationError(`Şu an ${out} adet takımlarda; adet bunun altına düşürülemez.`, {
        quantity: [`En az ${out} olmalı.`],
      });
    }
    await tx.equipmentItem.update({ where: { id: item.id }, data: { quantity } });
    await tx.auditLog.create({
      data: auditData({
        actorId: actor.userId,
        eventId: actor.eventId,
        action: "equipment.quantity_changed",
        entityType: "EquipmentItem",
        entityId: item.id,
        before: { quantity: item.quantity },
        after: { quantity },
      }),
    });
  });
}

export async function removeEquipment(actor: EventActor, itemId: string) {
  const item = await prisma.equipmentItem.findFirst({ where: { id: itemId, eventId: actor.eventId }, include: { assignments: true } });
  if (!item) throw new NotFoundError("Ekipman bulunamadı.");
  if (item.assignments.some((a) => a.returnedAt === null)) {
    throw new ConflictError("Bu ekipman hâlâ bir takımda. Önce iade alın.");
  }
  await prisma.$transaction([
    prisma.equipmentItem.delete({ where: { id: item.id } }),
    prisma.auditLog.create({
      data: auditData({
        actorId: actor.userId,
        eventId: actor.eventId,
        action: "equipment.removed",
        entityType: "EquipmentItem",
        entityId: item.id,
        before: { name: item.name, quantity: item.quantity },
      }),
    }),
  ]);
}

/**
 * Ekipmanı takıma tahsis eder. Ekipman satırı kilitlenir ve boştaki adet kilitten sonra hesaplanır:
 * iki organizatör aynı anda son adetleri farklı takımlara veremez.
 */
export async function assignEquipment(actor: EventActor, input: z.infer<typeof assignmentSchema>) {
  await prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "EquipmentItem" WHERE id = ${input.itemId} AND "eventId" = ${actor.eventId} FOR UPDATE`;
    const item = await tx.equipmentItem.findFirst({ where: { id: input.itemId, eventId: actor.eventId }, include: { assignments: true } });
    if (!item) throw new NotFoundError("Ekipman bulunamadı.");
    const team = await tx.team.findFirst({ where: { id: input.teamId, eventId: actor.eventId }, select: { id: true, name: true } });
    if (!team) throw new ValidationError("Takım bulunamadı.", { teamId: ["Bu etkinliğin takımlarından birini seçin."] });
    const free = availableQuantity(item.quantity, item.assignments);
    if (input.quantity > free) {
      throw new ConflictError(free === 0 ? `${item.name} için boşta adet kalmadı.` : `${item.name} için boşta yalnızca ${free} adet var.`);
    }
    const assignment = await tx.equipmentAssignment.create({
      data: { itemId: item.id, teamId: team.id, quantity: input.quantity, note: input.note, assignedById: actor.userId },
    });
    await tx.auditLog.create({
      data: auditData({
        actorId: actor.userId,
        eventId: actor.eventId,
        action: "equipment.assigned",
        entityType: "EquipmentAssignment",
        entityId: assignment.id,
        after: { item: item.name, team: team.name, quantity: input.quantity },
      }),
    });
  });
}

export async function returnEquipment(actor: EventActor, assignmentId: string) {
  const assignment = await prisma.equipmentAssignment.findFirst({
    where: { id: assignmentId, item: { eventId: actor.eventId } },
    include: { item: { select: { name: true } }, team: { select: { name: true } } },
  });
  if (!assignment) throw new NotFoundError("Tahsis bulunamadı.");
  if (assignment.returnedAt) throw new ConflictError("Bu ekipman zaten iade alınmış.");
  await prisma.$transaction([
    prisma.equipmentAssignment.update({ where: { id: assignment.id }, data: { returnedAt: new Date() } }),
    prisma.auditLog.create({
      data: auditData({
        actorId: actor.userId,
        eventId: actor.eventId,
        action: "equipment.returned",
        entityType: "EquipmentAssignment",
        entityId: assignment.id,
        after: { item: assignment.item.name, team: assignment.team.name, quantity: assignment.quantity },
      }),
    }),
  ]);
}

export async function listTeamsForAssignment(eventId: string) {
  return prisma.team.findMany({ where: { eventId }, select: { id: true, name: true }, orderBy: { name: "asc" } });
}

/* ======================= İkram planı ======================= */

export async function listCatering(eventId: string) {
  const rows = await prisma.cateringMeal.findMany({ where: { eventId }, orderBy: [{ day: "asc" }, { meal: "asc" }] });
  return rows.map((m) => ({ ...m, unitCostNumber: Number(m.unitCost) }));
}

/** Aynı gün ve öğün için tek plan satırı tutulur; yeniden kaydetmek günceller. */
export async function saveCateringMeal(actor: EventActor, input: z.infer<typeof cateringSchema>) {
  const existing = await prisma.cateringMeal.findUnique({
    where: { eventId_day_meal: { eventId: actor.eventId, day: input.day, meal: input.meal } },
  });
  const meal = await prisma.cateringMeal.upsert({
    where: { eventId_day_meal: { eventId: actor.eventId, day: input.day, meal: input.meal } },
    create: { eventId: actor.eventId, ...input },
    update: { headcount: input.headcount, unitCost: input.unitCost, supplier: input.supplier, note: input.note },
  });
  await audit({
    actorId: actor.userId,
    eventId: actor.eventId,
    action: existing ? "catering.updated" : "catering.added",
    entityType: "CateringMeal",
    entityId: meal.id,
    before: existing ? { headcount: existing.headcount, unitCost: Number(existing.unitCost) } : undefined,
    after: { ...input, day: input.day.toISOString().slice(0, 10) },
  });
}

export async function removeCateringMeal(actor: EventActor, mealId: string) {
  const meal = await prisma.cateringMeal.findFirst({ where: { id: mealId, eventId: actor.eventId } });
  if (!meal) throw new NotFoundError("Öğün bulunamadı.");
  await prisma.$transaction([
    prisma.cateringMeal.delete({ where: { id: meal.id } }),
    prisma.auditLog.create({
      data: auditData({
        actorId: actor.userId,
        eventId: actor.eventId,
        action: "catering.removed",
        entityType: "CateringMeal",
        entityId: meal.id,
        before: { day: meal.day.toISOString().slice(0, 10), meal: meal.meal, headcount: meal.headcount },
      }),
    }),
  ]);
}

/** İkram planı formunda kişi sayısı önerisi: onaylı katılımcılar + etkinlikte görevli herkes. */
export async function cateringHeadcountSuggestion(eventId: string) {
  const [participants, staff] = await Promise.all([
    prisma.application.count({ where: { eventId, status: "CONFIRMED" } }),
    prisma.eventRoleAssignment
      .findMany({
        where: { eventId, role: { in: ["ORGANIZER", "INSTRUCTOR", "ASSISTANT_INSTRUCTOR", "JURY"] } },
        distinct: ["userId"],
        select: { userId: true },
      })
      .then((r) => r.length),
  ]);
  return { participants, staff, suggested: suggestedHeadcount(participants, staff) };
}

/* ======================= Organizatör görevleri ======================= */

export async function listOrganizerTasks(eventId: string) {
  return prisma.organizerTask.findMany({
    where: { eventId },
    include: { assignee: { select: { id: true, name: true } }, createdBy: { select: { name: true } } },
    orderBy: [{ status: "asc" }, { dueAt: { sort: "asc", nulls: "last" } }, { createdAt: "asc" }],
  });
}

/** Görev atanabilecek kişiler: etkinlikte organizatör rolü olanlar. */
export async function listOrganizers(eventId: string) {
  const rows = await prisma.eventRoleAssignment.findMany({
    where: { eventId, role: "ORGANIZER" },
    select: { user: { select: { id: true, name: true } } },
    orderBy: { user: { name: "asc" } },
  });
  return rows.map((r) => r.user);
}

async function assertAssignee(eventId: string, assigneeId: string | null) {
  if (!assigneeId) return;
  const ok = await prisma.eventRoleAssignment.findFirst({ where: { eventId, userId: assigneeId, role: "ORGANIZER" } });
  if (!ok) throw new ValidationError("Görev yalnızca bu etkinliğin organizatörlerine atanabilir.", { assigneeId: ["Listeden seçin."] });
}

export async function addOrganizerTask(actor: EventActor, input: z.infer<typeof organizerTaskSchema>) {
  await assertAssignee(actor.eventId, input.assigneeId);
  const task = await prisma.organizerTask.create({ data: { eventId: actor.eventId, createdById: actor.userId, ...input } });
  await audit({
    actorId: actor.userId,
    eventId: actor.eventId,
    action: "tasks.added",
    entityType: "OrganizerTask",
    entityId: task.id,
    after: { title: input.title, assigneeId: input.assigneeId, dueAt: input.dueAt?.toISOString().slice(0, 10) ?? null },
  });
}

export async function setOrganizerTaskStatus(actor: EventActor, taskId: string, status: "TODO" | "IN_PROGRESS" | "DONE") {
  const task = await prisma.organizerTask.findFirst({ where: { id: taskId, eventId: actor.eventId } });
  if (!task) throw new NotFoundError("Görev bulunamadı.");
  if (task.status === status) return;
  await prisma.$transaction([
    prisma.organizerTask.update({
      where: { id: task.id },
      data: { status, completedAt: completedAtFor(status, task.completedAt, new Date()) },
    }),
    prisma.auditLog.create({
      data: auditData({
        actorId: actor.userId,
        eventId: actor.eventId,
        action: "tasks.status_changed",
        entityType: "OrganizerTask",
        entityId: task.id,
        before: { status: task.status },
        after: { status },
      }),
    }),
  ]);
}

export async function removeOrganizerTask(actor: EventActor, taskId: string) {
  const task = await prisma.organizerTask.findFirst({ where: { id: taskId, eventId: actor.eventId } });
  if (!task) throw new NotFoundError("Görev bulunamadı.");
  await prisma.$transaction([
    prisma.organizerTask.delete({ where: { id: task.id } }),
    prisma.auditLog.create({
      data: auditData({
        actorId: actor.userId,
        eventId: actor.eventId,
        action: "tasks.removed",
        entityType: "OrganizerTask",
        entityId: task.id,
        before: { title: task.title, status: task.status },
      }),
    }),
  ]);
}

/* ======================= Maliyet raporu ======================= */

/**
 * Etkinliğin maliyet raporu. Hakedişler, ikram planı, ekipman alımı ve nakdi sponsorluklar
 * rapor anında hesaplanır (bkz. rules.ts). Çağıranın reports.view izni olmalıdır.
 */
export async function loadCostReport(actor: EventActor) {
  const [items, sponsors, catering, equipment, payouts] = await Promise.all([
    prisma.budgetItem.findMany({ where: { eventId: actor.eventId }, select: { kind: true, category: true, amount: true } }),
    prisma.eventSponsor.findMany({
      where: { eventId: actor.eventId },
      select: { name: true, contribution: true, amount: true, inKindNote: true },
      orderBy: { order: "asc" },
    }),
    prisma.cateringMeal.findMany({ where: { eventId: actor.eventId }, select: { headcount: true, unitCost: true } }),
    prisma.equipmentItem.findMany({ where: { eventId: actor.eventId }, select: { quantity: true, unitCost: true } }),
    listPayouts(actor),
  ]);
  return costReport({
    items: items.map((i) => ({ kind: i.kind, category: i.category, amount: Number(i.amount) })),
    sponsors: sponsors.map((s) => ({ name: s.name, contribution: s.contribution, amount: num(s.amount), inKindNote: s.inKindNote })),
    catering: catering.map((m) => ({ headcount: m.headcount, unitCost: Number(m.unitCost) })),
    equipment: equipment.map((e) => ({ quantity: e.quantity, unitCost: num(e.unitCost) })),
    approvedPayouts: payouts.filter((p) => p.status !== "PENDING").map((p) => p.total),
  });
}


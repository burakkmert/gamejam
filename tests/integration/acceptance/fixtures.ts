// Kabul testleri için ortak kurulum: gerçek veritabanında etkinlik, kullanıcı, başvuru, takım ve oyun.
// Her test dosyası kendi kayıtlarını oluşturur; `cleanup()` hepsini siler.

import { randomUUID } from "node:crypto";
import type { ApplicationCategory, ApplicationStatus, EventPhaseType, EventRole, EventStatus } from "@/generated/prisma/client";
import type { EventActor } from "@/lib/authz/permissions";
import { createUser, db } from "../helpers";

const created = { events: [] as string[], users: [] as string[], files: [] as string[], faculties: [] as string[] };

const H = 3_600_000;
export const hoursFromNow = (h: number) => new Date(Date.now() + h * H);

export function tag() {
  return randomUUID().slice(0, 8);
}

export async function user(overrides: Parameters<typeof createUser>[0] = {}) {
  const u = await createUser(overrides);
  created.users.push(u.id);
  return u;
}

type PhaseWindows = Partial<Record<EventPhaseType, [Date, Date]>>;

/** Yayında bir etkinlik. Aşamalar verilmezse başvuru şu an açık, diğerleri sonra. */
export async function event(opts: { status?: EventStatus; year?: number; phases?: PhaseWindows; settings?: Record<string, unknown> } = {}) {
  const prisma = await db();
  const { DEFAULT_SCORING_CONFIG } = await import("@/modules/applications/scoring/types");
  const t = tag();
  const phases: PhaseWindows = opts.phases ?? {
    APPLICATION: [hoursFromNow(-24), hoursFromNow(24)],
    TRAINING: [hoursFromNow(48), hoursFromNow(96)],
    COMPETITION: [hoursFromNow(120), hoursFromNow(168)],
    RESULTS: [hoursFromNow(170), hoursFromNow(400)],
  };
  const e = await prisma.event.create({
    data: {
      slug: `kt-${t}`,
      name: `Kabul Testi ${t}`,
      year: opts.year ?? 2027,
      status: opts.status ?? "PUBLISHED",
      settings: {
        create: { allowedEmailDomain: "int.gamejam.local", scoringWeights: DEFAULT_SCORING_CONFIG.weights, ...(opts.settings ?? {}) },
      },
      phases: { create: Object.entries(phases).map(([type, [startsAt, endsAt]]) => ({ type: type as EventPhaseType, startsAt, endsAt })) },
    },
  });
  created.events.push(e.id);
  return e;
}

export async function role(eventId: string, userId: string, r: EventRole) {
  const prisma = await db();
  await prisma.eventRoleAssignment.create({ data: { eventId, userId, role: r } });
}

/** Servislerin beklediği yetkili kişi nesnesi (oturum katmanı olmadan, rolleri veritabanından okunur). */
export async function actorFor(eventId: string, userId: string): Promise<EventActor> {
  const prisma = await db();
  const [e, u, roles] = await Promise.all([
    prisma.event.findUniqueOrThrow({ where: { id: eventId }, select: { status: true } }),
    prisma.user.findUniqueOrThrow({ where: { id: userId }, select: { isSystemAdmin: true } }),
    prisma.eventRoleAssignment.findMany({ where: { eventId, userId }, select: { role: true } }),
  ]);
  return { userId, isSystemAdmin: u.isSystemAdmin, eventId, eventStatus: e.status, roles: roles.map((r) => r.role) };
}

/** Rolüyle birlikte yeni kullanıcı ve onun yetkili kişi nesnesi. */
export async function member(eventId: string, r: EventRole, overrides: Parameters<typeof createUser>[0] = {}) {
  const u = await user(overrides);
  await role(eventId, u.id, r);
  return { user: u, actor: await actorFor(eventId, u.id) };
}

async function department() {
  const prisma = await db();
  const faculty = await prisma.faculty.create({ data: { name: `KT Fakültesi ${tag()}` } });
  created.faculties.push(faculty.id);
  return prisma.department.create({ data: { name: "KT Bölümü", facultyId: faculty.id } });
}

let dept: Awaited<ReturnType<typeof department>> | null = null;

export async function file(uploadedById: string) {
  const prisma = await db();
  const f = await prisma.fileObject.create({
    data: { bucket: "PRIVATE", storageKey: `kt/${randomUUID()}`, originalName: "transkript.pdf", mimeType: "application/pdf", sizeBytes: 10, sha256: "x", uploadedById },
  });
  created.files.push(f.id);
  return f;
}

/** Doğrudan veritabanına başvuru (başvuru formu ayrı testte). */
export async function application(eventId: string, opts: { userId?: string; category?: ApplicationCategory; status?: ApplicationStatus; studentNumber?: string; gpa?: number } = {}) {
  const prisma = await db();
  dept ??= await department();
  const u = opts.userId ? await prisma.user.findUniqueOrThrow({ where: { id: opts.userId } }) : await user();
  const f = await file(u.id);
  const app = await prisma.application.create({
    data: {
      eventId,
      userId: u.id,
      category: opts.category ?? "PROGRAMMER",
      status: opts.status ?? "SUBMITTED",
      fullName: u.name,
      studentNumber: opts.studentNumber ?? String(Math.floor(1e9 + Math.random() * 8e9)),
      phone: "05320000000",
      facultyId: dept.facultyId,
      departmentId: dept.id,
      grade: 2,
      gpa: opts.gpa ?? 3,
      transcriptFileId: f.id,
      motivation: "Oyun geliştirmeyi öğrenmek ve takım çalışması deneyimi kazanmak istiyorum.",
    },
  });
  await prisma.eventRoleAssignment.upsert({
    where: { eventId_userId_role: { eventId, userId: u.id, role: "APPLICANT" } },
    update: {},
    create: { eventId, userId: u.id, role: "APPLICANT" },
  });
  return { application: app, user: u };
}

export async function team(eventId: string, name: string, members: { userId: string; category?: ApplicationCategory }[]) {
  const prisma = await db();
  const t = await prisma.team.create({ data: { eventId, name } });
  for (const m of members) await prisma.teamMember.create({ data: { teamId: t.id, eventId, userId: m.userId, category: m.category ?? "PROGRAMMER" } });
  return t;
}

/** Oyun ve (istenirse) bağlantı türünde ilk sürümü. Sürüm, oyun taslakken eklenir (veritabanı kuralı). */
export async function game(eventId: string, teamId: string, status: "DRAFT" | "FINALIZED" | "PUBLISHED" = "PUBLISHED", opts: { withVersionBy?: string } = {}) {
  const prisma = await db();
  const t = tag();
  const g = await prisma.game.create({ data: { eventId, teamId, slug: `kt-oyun-${t}`, title: `Oyun ${t}`, status: "DRAFT" } });
  if (opts.withVersionBy) {
    await prisma.gameVersion.create({ data: { gameId: g.id, number: 1, kind: "LINK", linkUrl: "https://example.org/oyun", createdById: opts.withVersionBy } });
  }
  return status === "DRAFT" ? g : prisma.game.update({ where: { id: g.id }, data: { status } });
}

const GUARDED_TABLES = ["GameVersion", "Game", "JuryEvaluation", "JuryScore", "Payout", "PayoutAdjustment"];

export async function cleanup() {
  const prisma = await db();
  const events = created.events.splice(0);
  if (events.length) {
    // Teslim edilen oyun sürümleri, onaylı jüri puanları ve hakedişler veritabanı tetikleyicileriyle
    // değiştirilemez ve silinemez (bilinçli güvence). Yalnızca test veritabanının temizliğinde, yalnızca bu
    // işlem süresince bu kullanıcı tetikleyicileri kapatılır. Yabancı anahtar kuralları ve zincirleme silme
    // açık kalır; işlem bitince (ya da geri alınınca) tetikleyiciler kendiliğinden yeniden açılır.
    await prisma.$transaction(async (tx) => {
      for (const table of GUARDED_TABLES) await tx.$executeRawUnsafe(`ALTER TABLE "${table}" DISABLE TRIGGER USER`);
      await tx.publicVote.deleteMany({ where: { eventId: { in: events } } });
      await tx.juryScore.deleteMany({ where: { evaluation: { eventId: { in: events } } } });
      await tx.juryEvaluation.deleteMany({ where: { eventId: { in: events } } });
      await tx.payoutAdjustment.deleteMany({ where: { payout: { eventId: { in: events } } } });
      await tx.game.updateMany({ where: { eventId: { in: events } }, data: { finalVersionId: null } });
      await tx.gameVersion.deleteMany({ where: { game: { eventId: { in: events } } } });
      await tx.game.deleteMany({ where: { eventId: { in: events } } });
      await tx.emailMessage.deleteMany({ where: { eventId: { in: events } } });
      await tx.event.deleteMany({ where: { id: { in: events } } });
      for (const table of GUARDED_TABLES) await tx.$executeRawUnsafe(`ALTER TABLE "${table}" ENABLE TRIGGER USER`);
    });
  }
  const files = created.files.splice(0);
  if (files.length) await prisma.fileObject.deleteMany({ where: { id: { in: files } } });
  const users = created.users.splice(0);
  if (users.length) {
    await prisma.authToken.deleteMany({ where: { userId: { in: users } } });
    await prisma.session.deleteMany({ where: { userId: { in: users } } });
    await prisma.notification.deleteMany({ where: { userId: { in: users } } });
    await prisma.auditLog.deleteMany({ where: { OR: [{ actorId: { in: users } }, { entityId: { in: users } }] } });
    await prisma.user.deleteMany({ where: { id: { in: users } } });
  }
  if (dept) {
    await prisma.department.deleteMany({ where: { facultyId: { in: created.faculties } } });
    await prisma.faculty.deleteMany({ where: { id: { in: created.faculties.splice(0) } } });
    dept = null;
  }
}

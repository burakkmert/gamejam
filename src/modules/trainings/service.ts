// Eğitim oturumları, materyaller, soru-cevap, değerlendirme ve yoklama (sunucu).

import type { AttendanceStatus, Prisma, TrainingStaffRole } from "@/generated/prisma/client";
import { audit, auditData } from "@/lib/audit";
import { can, type EventActor } from "@/lib/authz/permissions";
import { getEventActor } from "@/lib/authz/server";
import { formatDateTime } from "@/lib/datetime";
import { prisma } from "@/lib/db";
import { ConflictError, ForbiddenError, NotFoundError, ValidationError } from "@/lib/errors";
import { escapeHtml } from "@/lib/mail/mailer";
import { emailData } from "@/lib/mail/queue";
import { storeUpload } from "@/lib/storage/files";
import { verifyQrToken } from "./qr-token";
import { attendanceRisk, attendanceRiskMessage, DEFAULT_CHECK_IN, isCheckInOpen, isLate, summarizeAttendance, type CheckInSettings, type SessionInput } from "./rules";

type Tx = Prisma.TransactionClient;
const isUniqueViolation = (err: unknown) => (err as { code?: string } | null)?.code === "P2002";

async function findSession(eventId: string, sessionId: string) {
  // Başka etkinliğin oturumuna erişim "bulunamadı" ile karşılanır.
  const session = await prisma.trainingSession.findFirst({ where: { id: sessionId, eventId } });
  if (!session) throw new NotFoundError("Eğitim oturumu bulunamadı.");
  return session;
}

/** Etkinliğe oturum atanabilecek eğitmenler (etkinlikte eğitmen ya da yardımcı eğitmen rolü olanlar). */
export async function listStaffCandidates(eventId: string) {
  const rows = await prisma.eventRoleAssignment.findMany({
    where: { eventId, role: { in: ["INSTRUCTOR", "ASSISTANT_INSTRUCTOR"] } },
    include: { user: { select: { id: true, name: true } } },
    orderBy: { createdAt: "asc" },
  });
  return rows.map((r) => ({
    userId: r.user.id,
    name: r.user.name,
    role: (r.role === "INSTRUCTOR" ? "INSTRUCTOR" : "ASSISTANT") as TrainingStaffRole,
  }));
}

export function listSessions(eventId: string) {
  return prisma.trainingSession.findMany({
    where: { eventId },
    include: {
      staff: { include: { user: { select: { id: true, name: true } } } },
      _count: { select: { materials: true, questions: true, attendance: true } },
    },
    orderBy: { startsAt: "asc" },
  });
}

async function participantEmails(tx: Tx, eventId: string, extraUserIds: string[]) {
  const users = await tx.user.findMany({
    where: {
      OR: [
        { roleAssignments: { some: { eventId, role: "PARTICIPANT" } } },
        { id: { in: extraUserIds } },
      ],
      isActive: true,
    },
    select: { email: true, name: true },
  });
  return users;
}

function changeMail(to: { email: string; name: string }, eventName: string, title: string, text: string, eventId: string) {
  return emailData({
    kind: "training.changed",
    eventId,
    to: to.email,
    subject: `${eventName}: eğitim programı değişti`,
    text: `Merhaba ${to.name},\n\n"${title}" oturumunda değişiklik var: ${text}\n\nGüncel programı etkinlik sayfasından görebilirsiniz.`,
    html: `<p>Merhaba ${escapeHtml(to.name)},</p><p><strong>${escapeHtml(title)}</strong> oturumunda değişiklik var: ${escapeHtml(text)}</p>`,
  });
}

/** Oturum oluşturur ya da günceller. Saat ya da yer değişirse katılımcılara ve eğitmenlere e-posta gider. */
export async function saveSession(
  actor: EventActor,
  sessionId: string | null,
  input: SessionInput,
  staffUserIds: string[],
): Promise<{ notified: number }> {
  const candidates = await listStaffCandidates(actor.eventId);
  const staff = candidates.filter((c) => staffUserIds.includes(c.userId));
  const before = sessionId ? await findSession(actor.eventId, sessionId) : null;
  const event = await prisma.event.findUniqueOrThrow({ where: { id: actor.eventId }, select: { name: true } });

  return prisma.$transaction(async (tx) => {
    const data = {
      title: input.title,
      description: input.description,
      location: input.location,
      startsAt: input.startsAt,
      endsAt: input.endsAt,
      plannedMinutes: input.plannedMinutes,
    };
    const session = before
      ? await tx.trainingSession.update({ where: { id: before.id }, data })
      : await tx.trainingSession.create({ data: { ...data, eventId: actor.eventId } });

    await tx.trainingStaff.deleteMany({ where: { sessionId: session.id } });
    if (staff.length > 0) {
      await tx.trainingStaff.createMany({
        data: staff.map((s) => ({ sessionId: session.id, userId: s.userId, role: s.role })),
      });
    }

    let notified = 0;
    const changed =
      before &&
      (before.startsAt.getTime() !== input.startsAt.getTime() ||
        before.endsAt.getTime() !== input.endsAt.getTime() ||
        before.location !== input.location);
    if (changed) {
      const text = `yeni zaman ${formatDateTime(input.startsAt)} – ${formatDateTime(input.endsAt)}${
        input.location ? `, yer: ${input.location}` : ""
      }`;
      const recipients = await participantEmails(tx, actor.eventId, staff.map((s) => s.userId));
      for (const r of recipients) {
        await tx.emailMessage.create({ data: changeMail(r, event.name, input.title, text, actor.eventId) });
      }
      notified = recipients.length;
    }

    await tx.auditLog.create({
      data: auditData({
        actorId: actor.userId,
        eventId: actor.eventId,
        action: before ? "training.updated" : "training.created",
        entityType: "TrainingSession",
        entityId: session.id,
        before: before ? { startsAt: before.startsAt, endsAt: before.endsAt, location: before.location } : undefined,
        after: { ...data, staff: staff.map((s) => s.userId) },
      }),
    });
    return { notified };
  });
}

export async function deleteSession(actor: EventActor, sessionId: string): Promise<void> {
  await findSession(actor.eventId, sessionId);
  if (await prisma.attendanceRecord.count({ where: { sessionId } })) {
    throw new ConflictError("Yoklaması alınmış oturum silinemez.");
  }
  if (await prisma.payout.count({ where: { sessionId } })) {
    throw new ConflictError("Hakedişi oluşmuş oturum silinemez.");
  }
  await prisma.trainingSession.delete({ where: { id: sessionId } });
  await audit({ actorId: actor.userId, eventId: actor.eventId, action: "training.deleted", entityType: "TrainingSession", entityId: sessionId });
}

export async function addMaterial(
  actor: EventActor,
  sessionId: string,
  input: { title: string; url: string; file: File | null },
): Promise<void> {
  await findSession(actor.eventId, sessionId);
  if (!input.file && !input.url) {
    throw new ValidationError("Dosya seçin ya da bağlantı girin.", { file: ["Dosya seçin ya da bağlantı girin."] });
  }
  const stored = input.file
    ? await storeUpload({
        file: input.file,
        kind: "material",
        bucket: "PRIVATE",
        field: "file",
        uploadedById: actor.userId,
        eventId: actor.eventId,
      })
    : null;
  const material = await prisma.trainingMaterial.create({
    data: { sessionId, title: input.title, fileId: stored?.id ?? null, url: input.url || null, uploadedById: actor.userId },
  });
  await audit({
    actorId: actor.userId,
    eventId: actor.eventId,
    action: "training.material_added",
    entityType: "TrainingMaterial",
    entityId: material.id,
    after: { title: input.title, file: stored?.originalName ?? null, url: input.url || null },
  });
}

export async function askQuestion(actor: EventActor, sessionId: string, body: string): Promise<void> {
  await findSession(actor.eventId, sessionId);
  await prisma.trainingQuestion.create({ data: { sessionId, askedById: actor.userId, body } });
}

export async function answerQuestion(actor: EventActor, questionId: string, answer: string): Promise<void> {
  const question = await prisma.trainingQuestion.findFirst({
    where: { id: questionId, session: { eventId: actor.eventId } },
  });
  if (!question) throw new NotFoundError("Soru bulunamadı.");
  await prisma.trainingQuestion.update({
    where: { id: question.id },
    data: { answer, answeredById: actor.userId, answeredAt: new Date() },
  });
}

/** Katılımcı her oturumu bir kez, oturum başladıktan sonra puanlar. */
export async function rateSession(actor: EventActor, sessionId: string, input: { score: number; comment: string }) {
  const session = await findSession(actor.eventId, sessionId);
  if (!actor.roles.includes("PARTICIPANT")) throw new ForbiddenError("Yalnızca katılımcılar oturumları puanlayabilir.");
  if (session.startsAt > new Date()) throw new ConflictError("Oturum başlamadan puan verilemez.");
  try {
    await prisma.trainingRating.create({ data: { sessionId, userId: actor.userId, ...input } });
  } catch (err) {
    if (isUniqueViolation(err)) throw new ConflictError("Bu oturumu zaten puanladınız.");
    throw err;
  }
}

async function isParticipant(eventId: string, userId: string) {
  return Boolean(
    await prisma.eventRoleAssignment.findUnique({
      where: { eventId_userId_role: { eventId, userId, role: "PARTICIPANT" } },
      select: { id: true },
    }),
  );
}

/** Eğitmen ya da organizatörün elle yoklaması. Her değişiklik eski ve yeni değerle kaydedilir. */
export async function setAttendance(
  actor: EventActor,
  sessionId: string,
  userId: string,
  status: AttendanceStatus,
): Promise<void> {
  await findSession(actor.eventId, sessionId);
  if (!(await isParticipant(actor.eventId, userId))) throw new NotFoundError("Katılımcı bulunamadı.");

  await prisma.$transaction(async (tx) => {
    const existing = await tx.attendanceRecord.findUnique({ where: { sessionId_userId: { sessionId, userId } } });
    if (existing?.status === status) return;
    const record = existing
      ? await tx.attendanceRecord.update({
          where: { id: existing.id },
          data: { status, method: "MANUAL", recordedById: actor.userId },
        })
      : await tx.attendanceRecord.create({
          data: { sessionId, userId, status, method: "MANUAL", recordedById: actor.userId },
        });
    await tx.attendanceChangeLog.create({
      data: { recordId: record.id, oldStatus: existing?.status ?? null, newStatus: status, method: "MANUAL", changedById: actor.userId },
    });
  });
}

export const QR_MESSAGES = {
  malformed: "QR kodu okunamadı. Ekrandaki güncel kodu tekrar okutun.",
  bad_signature: "QR kodu geçersiz.",
  expired: "QR kodunun süresi doldu. Ekrandaki güncel kodu okutun.",
} as const;

/** Etkinliğin yoklama süreleri (madde 20: panelden değiştirilir). */
export async function checkInSettings(eventId: string): Promise<CheckInSettings> {
  const settings = await prisma.eventSettings.findUnique({
    where: { eventId },
    select: { lateAfterMinutes: true, checkInBeforeMinutes: true, checkInAfterMinutes: true },
  });
  return settings ?? DEFAULT_CHECK_IN;
}

/**
 * QR ile yoklama (kabul testleri 08–09). Kontroller: token imzası ve süresi, oturumun var olması
 * ve yoklamaya açık olması, kişinin o etkinliğin katılımcısı olması. Aynı oturuma ikinci kayıt
 * veritabanındaki benzersizlik kuralıyla engellenir.
 */
export async function checkInWithQr(
  user: { id: string },
  token: string,
  secret: string,
  now: Date = new Date(),
): Promise<{ sessionTitle: string; late: boolean }> {
  const check = verifyQrToken(secret, token, now);
  if (!check.ok) throw new ValidationError(QR_MESSAGES[check.reason]);

  const session = await prisma.trainingSession.findUnique({ where: { id: check.sessionId } });
  if (!session) throw new ValidationError(QR_MESSAGES.bad_signature);
  const settings = await checkInSettings(session.eventId);
  if (!isCheckInOpen(session, settings, now)) throw new ConflictError("Bu oturum şu an yoklamaya açık değil.");

  let actor: EventActor;
  try {
    actor = await getEventActor(session.eventId);
  } catch {
    throw new ForbiddenError("Bu oturumun etkinliğine katılımcı olarak kayıtlı değilsiniz.");
  }
  if (!actor.roles.includes("PARTICIPANT") || !can(actor, "trainings.view")) {
    throw new ForbiddenError("Bu oturumun etkinliğine katılımcı olarak kayıtlı değilsiniz.");
  }

  const late = isLate(session, settings, now);
  const status: AttendanceStatus = late ? "LATE" : "PRESENT";
  try {
    await prisma.$transaction(async (tx) => {
      const record = await tx.attendanceRecord.create({
        data: { sessionId: session.id, userId: user.id, status, method: "QR" },
      });
      await tx.attendanceChangeLog.create({
        data: { recordId: record.id, oldStatus: null, newStatus: status, method: "QR", changedById: user.id },
      });
    });
  } catch (err) {
    if (isUniqueViolation(err)) throw new ConflictError("Bu oturum için yoklamanız zaten alınmış.");
    throw err;
  }
  return { sessionTitle: session.title, late };
}

/** Katılımcıların devam durumu. Eşik etkinlik ayarlarından okunur. */
export async function attendanceOverview(eventId: string, now: Date = new Date()) {
  const [settings, sessions, participants, records] = await Promise.all([
    prisma.eventSettings.findUnique({ where: { eventId }, select: { attendanceThreshold: true } }),
    prisma.trainingSession.findMany({ where: { eventId }, select: { id: true, endsAt: true, title: true, startsAt: true }, orderBy: { startsAt: "asc" } }),
    prisma.eventRoleAssignment.findMany({
      where: { eventId, role: "PARTICIPANT" },
      include: { user: { select: { id: true, name: true, email: true } } },
    }),
    prisma.attendanceRecord.findMany({ where: { session: { eventId } }, select: { sessionId: true, userId: true, status: true } }),
  ]);
  const threshold = settings ? Number(settings.attendanceThreshold) : 0.7;
  const upcoming = sessions.filter((x) => x.endsAt > now).length;
  const rows = participants.map((p) => {
    const summary = summarizeAttendance(
      sessions,
      records.filter((r) => r.userId === p.user.id),
      threshold,
      now,
    );
    return { user: p.user, summary, risk: attendanceRisk(summary, upcoming, threshold) };
  });
  return { threshold, sessions, rows, records, upcoming };
}

/** Kullanıcının katılımcı olduğu etkinliklerdeki kendi devam durumu (panelde gösterilir). */
export async function myAttendance(userId: string, now: Date = new Date()) {
  const roles = await prisma.eventRoleAssignment.findMany({
    // Yalnızca yayındaki etkinlikler: arşivlenmiş etkinliğin devam durumu artık değiştirilemez.
    where: { userId, role: "PARTICIPANT", event: { status: "PUBLISHED", trainings: { some: {} } } },
    select: {
      event: {
        select: {
          id: true,
          slug: true,
          name: true,
          settings: { select: { attendanceThreshold: true } },
          trainings: { select: { id: true, endsAt: true } },
        },
      },
    },
  });
  if (roles.length === 0) return [];
  const records = await prisma.attendanceRecord.findMany({
    where: { userId, session: { eventId: { in: roles.map((r) => r.event.id) } } },
    select: { sessionId: true, status: true },
  });
  return roles.map(({ event }) => {
    const threshold = event.settings ? Number(event.settings.attendanceThreshold) : 0.7;
    const ids = new Set(event.trainings.map((x) => x.id));
    const summary = summarizeAttendance(event.trainings, records.filter((r) => ids.has(r.sessionId)), threshold, now);
    const upcoming = event.trainings.filter((x) => x.endsAt > now).length;
    const risk = attendanceRisk(summary, upcoming, threshold);
    return { event: { slug: event.slug, name: event.name }, threshold, summary, risk, message: attendanceRiskMessage(risk, summary, threshold) };
  });
}

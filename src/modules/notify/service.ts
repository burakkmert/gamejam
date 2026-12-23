// Uygulama içi bildirimler, şablonlu e-postalar ve duyurular (sunucu).

import type { EventRole, Prisma } from "@/generated/prisma/client";
import { audit } from "@/lib/audit";
import type { EventActor } from "@/lib/authz/permissions";
import { prisma } from "@/lib/db";
import { pageWindow } from "@/lib/pagination";
import { NotFoundError, ValidationError } from "@/lib/errors";
import { emailData } from "@/lib/mail/queue";
import { renderEmail, TEMPLATE_DEFAULTS, unknownVariables, type TemplateKey, type TemplateValues } from "./template";

type Db = Prisma.TransactionClient;

// ── Bildirimler ─────────────────────────────────────────────────

export async function notify(
  db: Db,
  userIds: readonly string[],
  message: { eventId?: string | null; title: string; body?: string; link?: string | null },
): Promise<number> {
  const unique = [...new Set(userIds)];
  if (unique.length === 0) return 0;
  const result = await db.notification.createMany({
    data: unique.map((userId) => ({
      userId,
      eventId: message.eventId ?? null,
      title: message.title.slice(0, 200),
      body: (message.body ?? "").slice(0, 2000),
      link: message.link ?? null,
    })),
  });
  return result.count;
}

export function unreadCount(userId: string) {
  return prisma.notification.count({ where: { userId, readAt: null } });
}

export const NOTIFICATIONS_PAGE_SIZE = 30;

/** Kullanıcının bildirimleri, en yeniler önce, sayfa sayfa. Okunmamış sayısı bütün bildirimler üzerinden. */
export async function listNotifications(userId: string, page = 1) {
  const [total, unread] = await Promise.all([
    prisma.notification.count({ where: { userId } }),
    prisma.notification.count({ where: { userId, readAt: null } }),
  ]);
  const win = pageWindow(total, page, NOTIFICATIONS_PAGE_SIZE);
  const items = await prisma.notification.findMany({
    where: { userId },
    include: { event: { select: { name: true } } },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    skip: win.skip,
    take: win.take,
  });
  return { items, total, unread, page: win.current, pages: win.pages };
}

/** Yalnızca kendi bildirimini okundu yapabilir (başkasının bildirimi kimliğiyle bile değişmez). */
export async function markRead(userId: string, notificationId: string | null) {
  await prisma.notification.updateMany({
    where: { userId, readAt: null, ...(notificationId ? { id: notificationId } : {}) },
    data: { readAt: new Date() },
  });
}

// ── E-posta şablonları ──────────────────────────────────────────

export async function loadTemplate(db: Db, eventId: string | null, key: TemplateKey) {
  const custom = eventId ? await db.emailTemplate.findUnique({ where: { eventId_key: { eventId, key } } }) : null;
  return custom ?? TEMPLATE_DEFAULTS[key];
}

export async function listTemplates(eventId: string) {
  const custom = await prisma.emailTemplate.findMany({ where: { eventId } });
  return (Object.keys(TEMPLATE_DEFAULTS) as TemplateKey[]).map((key) => {
    const c = custom.find((t) => t.key === key);
    return { key, label: TEMPLATE_DEFAULTS[key].label, subject: c?.subject ?? TEMPLATE_DEFAULTS[key].subject, body: c?.body ?? TEMPLATE_DEFAULTS[key].body, customized: Boolean(c) };
  });
}

export async function saveTemplate(actor: EventActor, key: TemplateKey, input: { subject: string; body: string }) {
  const unknown = [...unknownVariables(input.subject), ...unknownVariables(input.body)];
  if (unknown.length) {
    throw new ValidationError(`Tanınmayan değişken: ${unknown.map((v) => `{{${v}}}`).join(", ")}`, { body: ["Yalnızca listedeki değişkenler kullanılabilir."] });
  }
  await prisma.emailTemplate.upsert({
    where: { eventId_key: { eventId: actor.eventId, key } },
    update: input,
    create: { eventId: actor.eventId, key, ...input },
  });
  await audit({ actorId: actor.userId, eventId: actor.eventId, action: "email.template_saved", entityType: "EmailTemplate", entityId: key, after: input });
}

export async function resetTemplate(actor: EventActor, key: TemplateKey) {
  await prisma.emailTemplate.deleteMany({ where: { eventId: actor.eventId, key } });
  await audit({ actorId: actor.userId, eventId: actor.eventId, action: "email.template_reset", entityType: "EmailTemplate", entityId: key });
}

/** Şablonlu e-postayı kuyruğa ekler (gönderim kuyruktan, yeniden denemeli). */
export async function queueTemplatedEmail(
  db: Db,
  eventId: string | null,
  key: TemplateKey,
  to: { email: string; name: string },
  values: TemplateValues,
) {
  const template = await loadTemplate(db, eventId, key);
  const mail = renderEmail(template, { ad: to.name, ...values });
  await db.emailMessage.create({ data: emailData({ kind: key, eventId, to: to.email, ...mail }) });
}

// ── Duyurular ───────────────────────────────────────────────────

export async function createAnnouncement(
  actor: EventActor,
  input: { title: string; body: string; audience: EventRole[]; sendEmail: boolean; publishAt: Date | null },
) {
  const announcement = await prisma.announcement.create({
    data: {
      eventId: actor.eventId,
      title: input.title,
      body: input.body,
      audience: input.audience,
      sendEmail: input.sendEmail,
      publishAt: input.publishAt ?? new Date(),
      createdById: actor.userId,
    },
  });
  await audit({
    actorId: actor.userId,
    eventId: actor.eventId,
    action: "announcement.created",
    entityType: "Announcement",
    entityId: announcement.id,
    after: { title: input.title, audience: input.audience, publishAt: announcement.publishAt },
  });
  return announcement;
}

export async function cancelAnnouncement(actor: EventActor, id: string) {
  const result = await prisma.announcement.deleteMany({ where: { id, eventId: actor.eventId, publishedAt: null } });
  if (result.count !== 1) throw new NotFoundError("Yayınlanmamış duyuru bulunamadı.");
  await audit({ actorId: actor.userId, eventId: actor.eventId, action: "announcement.cancelled", entityType: "Announcement", entityId: id });
}

export function listAnnouncements(eventId: string) {
  return prisma.announcement.findMany({ where: { eventId }, include: { createdBy: { select: { name: true } } }, orderBy: { publishAt: "desc" } });
}

/** Etkinlikte, hedef rollerden birine sahip aktif kullanıcılar (rol listesi boşsa herkes). */
async function audienceOf(db: Db, eventId: string, audience: EventRole[]) {
  return db.user.findMany({
    where: {
      isActive: true,
      roleAssignments: { some: { eventId, ...(audience.length ? { role: { in: audience } } : {}) } },
    },
    select: { id: true, email: true, name: true },
  });
}

/**
 * Zamanı gelen duyuruları yayınlar: bildirim + (seçildiyse) e-posta.
 * Koşullu güncelleme sayesinde iki iş aynı anda çalışsa da her duyuru bir kez yayınlanır.
 */
export async function publishDueAnnouncements(appUrl: string, now: Date = new Date()): Promise<number> {
  const due = await prisma.announcement.findMany({
    where: { publishedAt: null, publishAt: { lte: now } },
    include: { event: { select: { name: true, slug: true } } },
    take: 20,
  });
  let published = 0;
  for (const a of due) {
    await prisma.$transaction(async (tx) => {
      const claimed = await tx.announcement.updateMany({ where: { id: a.id, publishedAt: null }, data: { publishedAt: now } });
      if (claimed.count !== 1) return;
      const people = await audienceOf(tx, a.eventId, a.audience);
      const link = `${appUrl}/bildirimler`;
      await notify(tx, people.map((p) => p.id), { eventId: a.eventId, title: a.title, body: a.body, link: "/bildirimler" });
      if (a.sendEmail) {
        for (const p of people) {
          await queueTemplatedEmail(tx, a.eventId, "announcement", p, { etkinlik: a.event.name, baslik: a.title, mesaj: a.body, baglanti: link });
        }
      }
      await tx.announcement.update({ where: { id: a.id }, data: { recipientCount: people.length } });
      published++;
    });
  }
  return published;
}

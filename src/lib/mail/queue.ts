// E-posta kuyruğu (kabul testi 04).
//
// İş kaydı ile e-posta gönderimi birbirinden ayrıdır: işlem önce veritabanına yazılır,
// e-posta da aynı transaction içinde EmailMessage tablosuna PENDING olarak eklenir.
// Gönderim ayrı bir adımda yapılır; başarısız olursa kayıt korunur, e-posta FAILED olur
// ve artan bekleme süreleriyle yeniden denenir.

import { appUrl } from "@/lib/app-url";
import { prisma } from "@/lib/db";
import { INVITE_MAIL_KIND } from "@/modules/accounts/invite-rules";
import { prepareInviteMail } from "@/modules/accounts/invite-send";
import type { EmailStatus, Prisma } from "@/generated/prisma/client";
import { DEMO_ADDRESS_NOT_SENT, isDemoAddress } from "./demo-address";
import type { Mailer } from "./mailer";
import { MAX_EMAIL_ATTEMPTS, processEmailQueue, type QueuedEmail, type QueueStore } from "./queue-core";

export { MAX_EMAIL_ATTEMPTS, type QueuedEmail };

/** Transaction içinde kullanılabilir: tx.emailMessage.create({ data: emailData(...) }). */
export function emailData(email: QueuedEmail): Prisma.EmailMessageUncheckedCreateInput {
  return {
    kind: email.kind,
    eventId: email.eventId ?? null,
    to: email.to,
    subject: email.subject,
    text: email.text,
    html: email.html ?? null,
  };
}

export async function enqueueEmail(email: QueuedEmail): Promise<void> {
  await prisma.emailMessage.create({ data: emailData(email) });
}

export const prismaQueueStore: QueueStore = {
  findDue(now, limit) {
    return prisma.emailMessage.findMany({
      // SENDING durumunda sendAfter, gönderimin yarım kalmış sayılacağı zamandır.
      where: { status: { in: ["PENDING", "FAILED", "SENDING"] }, attempts: { lt: MAX_EMAIL_ATTEMPTS }, sendAfter: { lte: now } },
      orderBy: { createdAt: "asc" },
      take: limit,
    });
  },
  async claim(row, staleAt) {
    const result = await prisma.emailMessage.updateMany({
      where: { id: row.id, status: row.status, attempts: row.attempts },
      data: { status: "SENDING", attempts: row.attempts + 1, sendAfter: staleAt },
    });
    return result.count === 1;
  },
  async markSent(id, attempts, at) {
    await prisma.emailMessage.update({ where: { id }, data: { status: "SENT", sentAt: at, attempts, lastError: null } });
  },
  prepare(row) {
    // Davet bağlantısı kuyrukta saklanmaz; gönderim anında üretilir (modules/accounts/invite-send.ts).
    if (row.kind === INVITE_MAIL_KIND) return prepareInviteMail(row, appUrl());
    return Promise.resolve({ text: row.text, html: row.html });
  },
  skipReason(row) {
    return isDemoAddress(row.to, appUrl()) ? DEMO_ADDRESS_NOT_SENT : null;
  },
  async markFailed(id, attempts, error, retryAt) {
    // Bu arada başka bir işlem e-postayı devraldıysa onun sonucunun üzerine yazılmaz.
    await prisma.emailMessage.updateMany({
      where: { id, status: "SENDING", attempts },
      data: { status: "FAILED", attempts, lastError: error, sendAfter: retryAt },
    });
  },
};

export function sendQueuedEmails(mailer: Mailer, options: { limit?: number } = {}) {
  return processEmailQueue(mailer, prismaQueueStore, options);
}

/** Organizatör yeniden gönderebilir mi? Sıradaki ve şu an gönderilmekte olan e-posta için hayır. */
export function canResendEmail(email: { status: EmailStatus; sendAfter: Date }, now: Date = new Date()): boolean {
  return email.status === "FAILED" || email.status === "SENT" || (email.status === "SENDING" && email.sendAfter <= now);
}

/** Organizatörün "yeniden gönder" düğmesi: deneme sayacını sıfırlar ve hemen sıraya alır. */
export async function resendEmail(emailId: string, eventId: string): Promise<boolean> {
  const now = new Date();
  const result = await prisma.emailMessage.updateMany({
    where: {
      id: emailId,
      eventId,
      OR: [{ status: { in: ["FAILED", "SENT"] } }, { status: "SENDING", sendAfter: { lte: now } }],
    },
    data: { status: "PENDING", attempts: 0, sendAfter: now, lastError: null },
  });
  return result.count === 1;
}

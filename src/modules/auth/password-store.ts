// Şifre servisinin Prisma ile çalışan deposu ve hazır servis örneği.

import { prisma } from "@/lib/db";
import { env } from "@/lib/env";
import { hashPassword, verifyPassword } from "@/lib/auth/password";
import { sessions } from "@/lib/auth/server";
import { queueMailer } from "@/lib/mail/queue";
import { createPasswordService, type PasswordStore } from "./password";

const store: PasswordStore = {
  findUserById(id) {
    return prisma.user.findUnique({ where: { id }, select: { id: true, passwordHash: true } });
  },

  findUserByEmail(email) {
    return prisma.user.findUnique({
      where: { email },
      select: { id: true, email: true, name: true, isActive: true },
    });
  },

  async setPassword(userId, passwordHash) {
    await prisma.user.update({ where: { id: userId }, data: { passwordHash, mustChangePassword: false } });
  },

  countResetTokensSince(userId, since) {
    return prisma.authToken.count({
      where: { userId, type: "PASSWORD_RESET", createdAt: { gt: since } },
    });
  },

  async createResetToken({ userId, tokenHash, expiresAt }) {
    const now = new Date();
    await prisma.$transaction([
      // Önceki kullanılmamış bağlantılar geçersiz olur; yalnızca en son gönderilen çalışır.
      prisma.authToken.updateMany({
        where: { userId, type: "PASSWORD_RESET", usedAt: null },
        data: { usedAt: now },
      }),
      prisma.authToken.create({ data: { userId, type: "PASSWORD_RESET", tokenHash, expiresAt } }),
    ]);
  },

  async findResetToken(tokenHash) {
    const row = await prisma.authToken.findUnique({
      where: { tokenHash },
      select: {
        id: true,
        userId: true,
        type: true,
        expiresAt: true,
        usedAt: true,
        user: { select: { isActive: true } },
      },
    });
    if (!row || row.type !== "PASSWORD_RESET") return null;
    return {
      id: row.id,
      userId: row.userId,
      expiresAt: row.expiresAt,
      usedAt: row.usedAt,
      userActive: row.user.isActive,
    };
  },

  consumeResetToken(tokenId, userId, passwordHash, now) {
    return prisma.$transaction(async (tx) => {
      // "usedAt: null" şartı sayesinde aynı bağlantı aynı anda iki kez gönderilse bile
      // yalnızca biri başarılı olur (yarış durumu koruması).
      const result = await tx.authToken.updateMany({
        where: { id: tokenId, usedAt: null, expiresAt: { gt: now } },
        data: { usedAt: now },
      });
      if (result.count !== 1) return false;
      // Davet bekleyen hesap (henüz şifresi yok) sıfırlama bağlantısıyla da açılabilir: bağlantı e-postaya
      // gittiği için adres kanıtlanmıştır. O zaman e-posta doğrulanmış sayılır ve kullanılmamış davet
      // bağlantıları geçersiz olur. Kuyrukta bekleyen davet e-postası da artık bağlantı üretmez
      // (invite-send.ts şifresi olan hesaba göndermez). Diğer hesaplarda sıfırlama eskisi gibidir.
      // Satır kilitlenir: aynı anda davet bağlantısıyla şifre belirlenirse ikisinden yalnızca biri hesabı açar.
      await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${userId} FOR UPDATE`;
      const before = await tx.user.findUniqueOrThrow({ where: { id: userId }, select: { passwordHash: true, emailVerifiedAt: true } });
      const wasInvitePending = before.passwordHash === null;
      await tx.user.update({
        where: { id: userId },
        data: { passwordHash, mustChangePassword: false, ...(wasInvitePending && !before.emailVerifiedAt ? { emailVerifiedAt: now } : {}) },
      });
      if (wasInvitePending) {
        await tx.authToken.updateMany({ where: { userId, type: "ACTIVATION", usedAt: null }, data: { usedAt: now } });
      }
      return true;
    });
  },

  async audit({ actorId, action, userId, ipAddress }) {
    await prisma.auditLog.create({
      data: { actorId, action, entityType: "User", entityId: userId, ipAddress: ipAddress ?? null },
    });
  },
};

export const passwordService = createPasswordService({
  store,
  sessions,
  // Şifre sıfırlama e-postası kuyruğa yazılır ve cevaptan sonra gider (SMTP kapalıyken bekler).
  mailer: queueMailer("auth.password_reset"),
  hashPassword,
  verifyPassword,
  appUrl: env.APP_URL.replace(/\/$/, ""),
});

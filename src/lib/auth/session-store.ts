// SessionStore'un Prisma ile çalışan gerçek uygulaması.

import { prisma } from "@/lib/db";
import type { SessionStore } from "./session";

export const prismaSessionStore: SessionStore = {
  async create(session) {
    await prisma.session.create({
      data: {
        id: session.id,
        userId: session.userId,
        expiresAt: session.expiresAt,
        ipAddress: session.ipAddress ?? null,
        userAgent: session.userAgent ?? null,
        viaRegistration: session.viaRegistration ?? false,
      },
    });
  },

  async findWithUser(id) {
    const row = await prisma.session.findUnique({
      where: { id },
      include: {
        user: {
          // Şifre özeti gibi alanlar bilerek seçilmez.
          select: {
            id: true,
            email: true,
            name: true,
            isActive: true,
            isSystemAdmin: true,
            mustChangePassword: true,
          },
        },
      },
    });
    if (!row) return null;
    return {
      session: { id: row.id, userId: row.userId, expiresAt: row.expiresAt },
      user: row.user,
    };
  },

  async updateExpiry(id, expiresAt) {
    await prisma.session.update({ where: { id }, data: { expiresAt, lastSeenAt: new Date() } });
  },

  async delete(id) {
    // deleteMany: oturum zaten silinmişse hata vermez.
    await prisma.session.deleteMany({ where: { id } });
  },

  async deleteAllForUser(userId, exceptId) {
    await prisma.session.deleteMany({
      where: { userId, ...(exceptId ? { id: { not: exceptId } } : {}) },
    });
  },
};

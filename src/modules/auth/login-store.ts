// Giriş servisinin Prisma ile çalışan depoları ve hazır servis örneği.

import { prisma } from "@/lib/db";
import { hashPassword, verifyPassword } from "@/lib/auth/password";
import { sessions } from "@/lib/auth/server";
import { createLoginService, type LoginAttemptStore, type LoginUserStore } from "./login";

const userStore: LoginUserStore = {
  findByEmail(email) {
    return prisma.user.findUnique({
      where: { email },
      select: {
        id: true,
        email: true,
        name: true,
        passwordHash: true,
        isActive: true,
        isSystemAdmin: true,
        mustChangePassword: true,
      },
    });
  },
};

const attemptStore: LoginAttemptStore = {
  countFailures(filter, since) {
    return prisma.loginAttempt.count({
      where: { ...filter, success: false, createdAt: { gt: since } },
    });
  },

  async lastSuccessAt(email) {
    const row = await prisma.loginAttempt.findFirst({
      where: { email, success: true },
      orderBy: { createdAt: "desc" },
      select: { createdAt: true },
    });
    return row?.createdAt ?? null;
  },

  async record(attempt) {
    await prisma.loginAttempt.create({ data: attempt });
  },
};

// Sahte özet ilk ihtiyaç duyulduğunda bir kez hesaplanır.
let dummyHashPromise: Promise<string> | null = null;
function dummyHash() {
  dummyHashPromise ??= hashPassword("zamanlama-esitleme-icin-sahte-sifre");
  return dummyHashPromise;
}

export const loginService = createLoginService({
  users: userStore,
  attempts: attemptStore,
  sessions,
  verifyPassword,
  dummyHash,
});

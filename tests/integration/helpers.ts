// Entegrasyon testleri için yardımcılar: her test kendi kayıtlarını oluşturur ve sonunda siler.

import { randomUUID } from "node:crypto";
import { describe } from "vitest";

export const hasTestDb = Boolean(process.env.TEST_DATABASE_URL);

/** Test veritabanı tanımlı değilse bütün blok "atlandı" olarak raporlanır. */
export const describeDb = describe.skipIf(!hasTestDb);

export async function db() {
  return (await import("@/lib/db")).prisma;
}

/** Benzersiz e-postalı test kullanıcısı. Testin sonunda cleanupUsers ile silinir. */
export async function createUser(overrides: { name?: string; isSystemAdmin?: boolean; isActive?: boolean } = {}) {
  const prisma = await db();
  const tag = randomUUID().slice(0, 8);
  return prisma.user.create({
    data: {
      email: `test-${tag}@int.gamejam.local`,
      name: overrides.name ?? `Test Kullanıcı ${tag}`,
      isSystemAdmin: overrides.isSystemAdmin ?? false,
      isActive: overrides.isActive ?? true,
    },
  });
}

export async function cleanupUsers(ids: string[]) {
  if (ids.length === 0) return;
  const prisma = await db();
  await prisma.auditLog.deleteMany({ where: { OR: [{ actorId: { in: ids } }, { entityId: { in: ids } }] } });
  await prisma.user.deleteMany({ where: { id: { in: ids } } });
}

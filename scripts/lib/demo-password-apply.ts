// npm run demo:password'ün veritabanı adımı (entegrasyon testli).
// Yalnızca örnek verinin açtığı hesaplara dokunur (prisma/seed-accounts.ts): alan adına göre değil, adres listesine göre.

import { seedAccountEmails } from "../../prisma/seed-accounts";
import type { PrismaClient } from "../../src/generated/prisma/client";

/** Bu veritabanındaki örnek veri hesapları. */
export async function findSeedAccounts(prisma: PrismaClient, emails: string[] = seedAccountEmails()) {
  return prisma.user.findMany({ where: { email: { in: emails } }, select: { id: true } });
}

/**
 * Örnek veri hesaplarının şifre özetini değiştirir ve açık oturumlarını kapatır; tek işlem.
 * mustChangePassword'e dokunulmaz (yeni@ ilk girişte yine şifre değiştirmek zorundadır).
 * Denetim kaydına yalnızca hesap sayısı yazılır; şifre ya da özeti yazılmaz.
 */
export async function changeDemoPasswords(
  prisma: PrismaClient,
  passwordHash: string,
  emails: string[] = seedAccountEmails(),
): Promise<{ changed: number; sessions: number }> {
  const ids = (await findSeedAccounts(prisma, emails)).map((a) => a.id);
  if (ids.length === 0) return { changed: 0, sessions: 0 };
  const [changed, sessions] = await prisma.$transaction([
    prisma.user.updateMany({ where: { id: { in: ids }, email: { in: emails } }, data: { passwordHash } }),
    prisma.session.deleteMany({ where: { userId: { in: ids } } }),
    prisma.auditLog.create({
      data: { actorId: null, action: "user.demo_password_changed_cli", entityType: "User", entityId: "seed-accounts", after: { accounts: ids.length } },
    }),
  ]);
  return { changed: changed.count, sessions: sessions.count };
}

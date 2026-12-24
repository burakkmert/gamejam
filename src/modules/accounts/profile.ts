// Profil düzenleme ve kullanıcı yönetimi (veritabanı işlemleri). Kurallar: profile-rules.ts.

import { auditData } from "@/lib/audit";
import { isInvitePending } from "./invite-rules";
import { isUnverifiedStudent } from "./personal-email-rules";
import { prisma } from "@/lib/db";
import { ConflictError, ForbiddenError, NotFoundError } from "@/lib/errors";
import { Prisma } from "@/generated/prisma/client";
import { roleViewFor } from "./role-view";
import { deactivationBlock, DEACTIVATION_BLOCK_MESSAGES, pageWindow, type ProfileInput, type UserListQuery } from "./profile-rules";

export function loadProfile(userId: string) {
  return prisma.user.findUniqueOrThrow({
    where: { id: userId },
    select: {
      name: true,
      email: true,
      phone: true,
      studentNumber: true,
      emailVerifiedAt: true,
      createdAt: true,
      schoolEmail: true,
      claimedStudentNumber: true,
    },
  });
}

/** Kullanıcı kendi ad, telefon ve öğrenci numarasını günceller. E-posta burada değişmez (doğrulama gerektirir). */
export async function updateProfile(userId: string, input: ProfileInput): Promise<void> {
  const before = await prisma.user.findUniqueOrThrow({
    where: { id: userId },
    select: { name: true, phone: true, studentNumber: true, isSystemAdmin: true, schoolEmail: true },
  });
  // Öğrenci numarası alanı yalnızca öğrenciye gösterilir. Gösterilmeyen kişinin formundan elle gönderilen
  // değer yok sayılır ve kayıtlı değer silinmez. Kişisel e-postayla açılmış hesabın numarası kayıttaki beyandır;
  // profilden değişmez (doğrulanmamış hesap başkasının numarasını hesabına yazamaz).
  const { isStudent } = await roleViewFor(userId, before.isSystemAdmin);
  const data = isStudent && !isUnverifiedStudent(before) ? input : { name: input.name, phone: input.phone };
  try {
    await prisma.$transaction([
      prisma.user.update({ where: { id: userId }, data }),
      prisma.auditLog.create({
        data: auditData({
          actorId: userId,
          action: "user.profile.update",
          entityType: "User",
          entityId: userId,
          before: { name: before.name, phone: before.phone, studentNumber: before.studentNumber },
          after: data,
        }),
      }),
    ]);
  } catch (err) {
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") {
      throw new ConflictError("Bu öğrenci numarası başka bir hesapta kayıtlı.");
    }
    throw err;
  }
}

/** Yönetim için kullanıcı listesi: sunucu tarafında arama, durum filtresi ve sayfalama. */
export async function listUsers(query: UserListQuery) {
  const where: Prisma.UserWhereInput = {
    ...(query.status === "active" ? { isActive: true } : query.status === "inactive" ? { isActive: false } : {}),
    ...(query.q
      ? {
          OR: [
            { name: { contains: query.q, mode: "insensitive" } },
            { email: { contains: query.q, mode: "insensitive" } },
            { studentNumber: { contains: query.q } },
          ],
        }
      : {}),
  };
  const total = await prisma.user.count({ where });
  const win = pageWindow(total, query.page);
  const rows = await prisma.user.findMany({
    where,
    orderBy: [{ createdAt: "desc" }, { id: "asc" }],
    skip: win.skip,
    take: win.take,
    select: {
      id: true,
      name: true,
      email: true,
      studentNumber: true,
      schoolEmail: true,
      isActive: true,
      isSystemAdmin: true,
      emailVerifiedAt: true,
      passwordHash: true,
      createdAt: true,
      _count: { select: { roleAssignments: true } },
    },
  });
  // Şifre özeti sayfaya gitmez; yalnızca "davet bekliyor" bilgisi (şifresi henüz belirlenmemiş hesap).
  return {
    rows: rows.map(({ passwordHash, ...u }) => ({ ...u, invitePending: isInvitePending({ passwordHash, isActive: u.isActive }) })),
    total,
    page: win.current,
    pages: win.pages,
  };
}

/**
 * Hesabı pasifleştirir ya da yeniden etkinleştirir. Pasifleşen kullanıcının bütün oturumları kapanır;
 * giriş yapamaz ve şifre sıfırlama e-postası almaz. Verileri (başvuru, oyun, sertifika) silinmez.
 */
export async function setUserActive(actorId: string, targetId: string, active: boolean): Promise<void> {
  await prisma.$transaction(async (tx) => {
    // Aynı anda iki yöneticinin birbirini kapatmasını önlemek için yönetici satırları kilitlenir.
    await tx.$queryRaw`SELECT id FROM "User" WHERE "isSystemAdmin" = true AND "isActive" = true FOR UPDATE`;
    const target = await tx.user.findUnique({ where: { id: targetId }, select: { isActive: true, isSystemAdmin: true } });
    if (!target) throw new NotFoundError("Kullanıcı bulunamadı.");
    if (target.isActive === active) return;
    if (!active) {
      const activeAdminCount = await tx.user.count({ where: { isSystemAdmin: true, isActive: true } });
      const block = deactivationBlock({ actorId, targetId, targetIsAdmin: target.isSystemAdmin, activeAdminCount });
      if (block) throw new ForbiddenError(DEACTIVATION_BLOCK_MESSAGES[block]);
    }
    await tx.user.update({ where: { id: targetId }, data: { isActive: active } });
    if (!active) await tx.session.deleteMany({ where: { userId: targetId } });
    await tx.auditLog.create({
      data: auditData({
        actorId,
        action: active ? "user.activate" : "user.deactivate",
        entityType: "User",
        entityId: targetId,
        before: { isActive: target.isActive },
        after: { isActive: active },
      }),
    });
  });
}

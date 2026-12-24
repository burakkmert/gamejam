// Davet e-postası gönderilmeden hemen önce bağlantıyı üretir (e-posta kuyruğu çağırır).
// Kuyruktaki metinde bağlantı yoktur; token burada üretilir, veritabanına yalnızca özeti yazılır
// ve kişinin kullanılmamış eski davet bağlantıları geçersiz olur. Böylece yeniden gönderim ya da
// kuyruğun yeniden denemesi her seferinde yeni bir bağlantı üretir ve yalnızca en son giden çalışır.

import { generateToken, hashToken } from "@/lib/auth/tokens";
import { prisma } from "@/lib/db";
import { fillInviteLink, INVITE_TOKEN_TTL_MS, inviteLink } from "./invite-rules";

/** Hesap artık davet beklemiyorsa (şifre belirlenmiş, pasif ya da silinmiş) null: e-posta gönderilmez. */
export async function prepareInviteMail(
  mail: { to: string; text: string; html: string | null },
  appUrl: string,
  now: Date = new Date(),
): Promise<{ text: string; html: string | null } | null> {
  const user = await prisma.user.findUnique({ where: { email: mail.to }, select: { id: true, passwordHash: true, isActive: true } });
  if (!user || user.passwordHash !== null || !user.isActive) return null;

  const token = generateToken();
  await prisma.$transaction([
    prisma.authToken.updateMany({ where: { userId: user.id, type: "ACTIVATION", usedAt: null }, data: { usedAt: now } }),
    prisma.authToken.create({
      data: { userId: user.id, type: "ACTIVATION", tokenHash: hashToken(token), expiresAt: new Date(now.getTime() + INVITE_TOKEN_TTL_MS) },
    }),
  ]);
  return fillInviteLink(mail, inviteLink(appUrl, token));
}

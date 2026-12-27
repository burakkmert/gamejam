// Hesap açma (kayıt) ve e-posta doğrulama.
//
// - Öğrenci kaydı: yalnızca yayındaki etkinliklerin izin verdiği üniversite e-posta alan adlarıyla.
// - Doğrulama bağlantısı gelmezse kişi doğrulama ekranından yeniden gönderir ya da kişisel e-postayla devam eder
//   (verify-email-change.ts). Öğrencide okul adresi ve numara beyan olarak kalır, öğrencilik doğrulanmadı sayılır.
// - Ekip kaydı (eğitmen, jüri, organizasyon): her geçerli e-posta; istenen rol onaylanana kadar yetki vermez
//   (role-requests.ts).
// - Adresin gerçekten öğrenciye ait olduğu, e-postaya gönderilen tek kullanımlık bağlantıyla kanıtlanır.
// - Öğrencilik durumu ayrıca organizatör tarafından transkript üzerinden onaylanır (OBS entegrasyonu yoktur).

import { auditData } from "@/lib/audit";
import { hashPassword } from "@/lib/auth/password";
import { generateToken, hashToken } from "@/lib/auth/tokens";
import { prisma } from "@/lib/db";
import { ConflictError, ValidationError } from "@/lib/errors";
import { emailData } from "@/lib/mail/queue";
import { consumeRateLimit } from "@/lib/rate-limit";
import type { Prisma } from "@/generated/prisma/client";
import { emailDomain, isAllowedStudentEmail } from "./email-domain";
import {
  REGISTER_RATE_LIMIT,
  registerSchema,
  staffRegisterSchema,
  type RegisterInput,
  type StaffRegisterInput,
} from "./role-request-rules";

export { registerSchema, staffRegisterSchema, type RegisterInput, type StaffRegisterInput };

export const VERIFY_TOKEN_TTL_MS = 24 * 60 * 60 * 1000;
export const MAX_VERIFY_MAILS_PER_HOUR = 3;

const EMAIL_TAKEN = "Bu e-posta adresiyle zaten bir hesap var. Giriş yapın ya da şifrenizi sıfırlayın.";

/**
 * Kayıt denemesi sınırı: aynı IP adresinden saatte en fazla REGISTER_RATE_LIMIT.limit deneme.
 * IP bilinmiyorsa (vekil sunucu yokken, yerelde) sınır uygulanmaz; sayaç herkes için ortak olmasın diye.
 */
async function limitRegistration(ipAddress: string | null | undefined): Promise<void> {
  if (ipAddress) await consumeRateLimit(`register:ip:${ipAddress}`, REGISTER_RATE_LIMIT);
}

/** Kayıt olunabilecek alan adları: yayındaki etkinliklerin ayarlarından gelir. */
export async function allowedStudentDomains(): Promise<string[]> {
  const rows = await prisma.eventSettings.findMany({
    where: { event: { status: "PUBLISHED" } },
    select: { allowedEmailDomain: true },
    distinct: ["allowedEmailDomain"],
  });
  return rows.map((r) => r.allowedEmailDomain);
}

export function verifyMail(to: string, name: string, link: string, expiresAt: Date | null = null) {
  return {
    kind: "account.verify",
    expiresAt,
    to,
    subject: "Game Jam Platformu: e-posta adresinizi doğrulayın",
    text: [
      `Merhaba ${name},`,
      "",
      `Bu e-postayı, Game Jam Platformu'nda (${new URL(link).origin}) bu e-posta adresiyle bir hesap açıldığı için aldınız.`,
      "Hesabınızı etkinleştirmek için aşağıdaki doğrulama bağlantısını açın. Bağlantı 24 saat geçerlidir ve yalnızca bir kez kullanılabilir:",
      "",
      link,
      "",
      "Birden fazla doğrulama e-postası aldıysanız en sonuncusundaki bağlantıyı kullanın; önceki bağlantılar çalışmaz.",
      "Bu hesabı siz açmadıysanız bu e-postayı dikkate almayın; hesap doğrulanmadan kullanılamaz.",
    ].join("\n"),
  };
}

export async function registerStudent(input: RegisterInput, appUrl: string, ipAddress?: string | null): Promise<{ userId: string }> {
  await limitRegistration(ipAddress);
  const domains = await allowedStudentDomains();
  if (!isAllowedStudentEmail(input.email, domains)) {
    const hint = domains.length ? ` (@${domains.join(", @")})` : "";
    throw new ValidationError("Yalnızca üniversite öğrenci e-posta adresiyle kayıt olunabilir.", {
      email: [`Öğrenci e-posta adresinizi kullanın${hint}.`],
    });
  }
  return createAccount(input, appUrl);
}

/** Yayındaki etkinlikler: ekip kaydında rol istenebilecek olanlar. */
export async function openEventsForStaff() {
  return prisma.event.findMany({
    where: { status: "PUBLISHED" },
    select: { id: true, name: true, year: true },
    orderBy: [{ year: "desc" }, { name: "asc" }],
  });
}

/**
 * Eğitmen, jüri ya da ekip üyesinin kaydı: her geçerli e-posta kabul edilir. Hesap açılır ve doğrulama
 * bağlantısı gider; istenen rol ise yalnızca "onay bekliyor" isteği olarak kaydedilir, hiçbir yetki vermez.
 */
export async function registerStaff(input: StaffRegisterInput, appUrl: string, ipAddress?: string | null): Promise<{ userId: string; requestId: string }> {
  await limitRegistration(ipAddress);
  const event = await prisma.event.findUnique({ where: { id: input.eventId }, select: { id: true, status: true } });
  if (!event || event.status !== "PUBLISHED") {
    throw new ValidationError("Yayındaki bir etkinlik seçin.", { eventId: ["Yayındaki bir etkinlik seçin."] });
  }
  let requestId = "";
  const { userId } = await createAccount(input, appUrl, async (tx, userId) => {
    const request = await tx.roleRequest.create({ data: { userId, eventId: event.id, role: input.role } });
    requestId = request.id;
    await tx.auditLog.create({
      data: auditData({
        actorId: userId,
        eventId: event.id,
        action: "role_request.created",
        entityType: "RoleRequest",
        entityId: request.id,
        after: { role: input.role },
      }),
    });
  });
  return { userId, requestId };
}

/**
 * Hesap, doğrulama bağlantısı, doğrulama e-postası ve (varsa) ek kayıtlar tek transaction'da yazılır.
 * E-posta kuyruğa yazılır, cevaptan sonra gönderilir: gönderim hata verse de hesap kaybolmaz, kişi doğrulama
 * ekranından yeniden ister ya da kişisel e-postayla devam eder.
 */
async function createAccount(
  input: { email: string; name: string; newPassword: string },
  appUrl: string,
  extra?: (tx: Prisma.TransactionClient, userId: string) => Promise<void>,
): Promise<{ userId: string }> {
  // Adres başka bir hesabın kişisel e-postaya geçerken bıraktığı okul adresi de olabilir; o zaman yine
  // açılabilir (gerçek sahibi okul adresini doğrulayarak kayıt olur), çünkü User.email ile çakışmaz.
  if (await prisma.user.findUnique({ where: { email: input.email }, select: { id: true } })) {
    throw new ConflictError(EMAIL_TAKEN);
  }

  const token = generateToken();
  const expiresAt = new Date(Date.now() + VERIFY_TOKEN_TTL_MS);
  const passwordHash = await hashPassword(input.newPassword);
  try {
    const user = await prisma.$transaction(async (tx) => {
      const created = await tx.user.create({ data: { email: input.email, name: input.name, passwordHash } });
      await tx.authToken.create({
        data: {
          userId: created.id,
          type: "EMAIL_VERIFY",
          tokenHash: hashToken(token),
          expiresAt,
        },
      });
      await tx.emailMessage.create({
        data: emailData(verifyMail(input.email, input.name, `${appUrl}/eposta-dogrula?token=${encodeURIComponent(token)}`, expiresAt)),
      });
      if (extra) await extra(tx, created.id);
      return created;
    });
    return { userId: user.id };
  } catch (err) {
    // İki kayıt isteği aynı anda gelirse veritabanındaki benzersizlik kuralı ikincisini durdurur.
    if ((err as { code?: string }).code === "P2002") throw new ConflictError(EMAIL_TAKEN);
    throw err;
  }
}

export const INVALID_VERIFY_LINK =
  "Doğrulama bağlantısı geçersiz ya da süresi dolmuş. Panelinizden yeni bağlantı isteyebilirsiniz.";

/** Bağlantı tek kullanımlıktır: token kullanıldı olarak işaretlenmeden hesap doğrulanmaz. */
export async function verifyEmail(token: string): Promise<{ userId: string }> {
  const now = new Date();
  const record = await prisma.authToken.findUnique({ where: { tokenHash: hashToken(token) } });
  if (!record || record.type !== "EMAIL_VERIFY") throw new ValidationError(INVALID_VERIFY_LINK);

  const ok = await prisma.$transaction(async (tx) => {
    const consumed = await tx.authToken.updateMany({
      where: { id: record.id, usedAt: null, expiresAt: { gt: now } },
      data: { usedAt: now },
    });
    if (consumed.count !== 1) return false;
    await tx.user.update({ where: { id: record.userId }, data: { emailVerifiedAt: now } });
    return true;
  });
  if (!ok) throw new ValidationError(INVALID_VERIFY_LINK);
  return { userId: record.userId };
}

export async function resendVerification(userId: string, appUrl: string): Promise<void> {
  const user = await prisma.user.findUniqueOrThrow({
    where: { id: userId },
    select: { email: true, name: true, emailVerifiedAt: true },
  });
  if (user.emailVerifiedAt) throw new ConflictError("E-posta adresiniz zaten doğrulanmış.");

  const since = new Date(Date.now() - 60 * 60 * 1000);
  const recent = await prisma.authToken.count({ where: { userId, type: "EMAIL_VERIFY", createdAt: { gt: since } } });
  if (recent >= MAX_VERIFY_MAILS_PER_HOUR) {
    throw new ConflictError("Çok fazla doğrulama e-postası istendi. Lütfen bir saat sonra tekrar deneyin.");
  }

  const token = generateToken();
  const expiresAt = new Date(Date.now() + VERIFY_TOKEN_TTL_MS);
  await prisma.$transaction([
    prisma.authToken.updateMany({ where: { userId, type: "EMAIL_VERIFY", usedAt: null }, data: { usedAt: new Date() } }),
    prisma.authToken.create({
      data: {
        userId,
        type: "EMAIL_VERIFY",
        tokenHash: hashToken(token),
        expiresAt,
      },
    }),
    prisma.emailMessage.create({
      data: emailData(verifyMail(user.email, user.name, `${appUrl}/eposta-dogrula?token=${encodeURIComponent(token)}`, expiresAt)),
    }),
  ]);
}

export { emailDomain };

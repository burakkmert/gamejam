// Hesap açma (kayıt) ve e-posta doğrulama.
//
// - Öğrenci kaydı: yalnızca yayındaki etkinliklerin izin verdiği üniversite e-posta alan adlarıyla.
// - İstisna (personal-email-rules.ts): okul e-postasına ulaşamayan öğrenci, ayarı açık bir etkinlik varsa
//   kişisel e-postayla kayıt olur; okul adresi ve numara beyan olarak saklanır, öğrencilik doğrulanmadı sayılır.
// - Ekip kaydı (eğitmen, jüri, organizasyon): her geçerli e-posta; istenen rol onaylanana kadar yetki vermez
//   (role-requests.ts).
// - Adresin gerçekten öğrenciye ait olduğu, e-postaya gönderilen tek kullanımlık bağlantıyla kanıtlanır.
// - Öğrencilik durumu ayrıca organizatör tarafından transkript üzerinden onaylanır (OBS entegrasyonu yoktur).

import { auditData } from "@/lib/audit";
import { hashPassword } from "@/lib/auth/password";
import { generateToken, hashToken } from "@/lib/auth/tokens";
import { prisma } from "@/lib/db";
import { ConflictError, ValidationError } from "@/lib/errors";
import { escapeHtml } from "@/lib/mail/mailer";
import { emailData } from "@/lib/mail/queue";
import { consumeRateLimit } from "@/lib/rate-limit";
import type { Prisma } from "@/generated/prisma/client";
import { emailDomain, isAllowedStudentEmail } from "./email-domain";
import {
  PERSONAL_EMAIL_CLOSED,
  PERSONAL_REGISTER_CONFLICT,
  personalRegisterProblem,
  personalRegisterSchema,
  type PersonalRegisterInput,
} from "./personal-email-rules";
import {
  REGISTER_RATE_LIMIT,
  registerSchema,
  staffRegisterSchema,
  type RegisterInput,
  type StaffRegisterInput,
} from "./role-request-rules";

export { personalRegisterSchema, registerSchema, staffRegisterSchema, type PersonalRegisterInput, type RegisterInput, type StaffRegisterInput };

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

function verifyMail(to: string, name: string, link: string) {
  return {
    kind: "account.verify",
    to,
    subject: "E-posta adresinizi doğrulayın",
    text: [
      `Merhaba ${name},`,
      "",
      "Game Jam Platformu hesabınızı etkinleştirmek için aşağıdaki bağlantıyı açın (24 saat geçerlidir):",
      "",
      link,
      "",
      "Bu hesabı siz açmadıysanız bu e-postayı dikkate almayın.",
    ].join("\n"),
    html: `<p>Merhaba ${escapeHtml(name)},</p>
<p>Game Jam Platformu hesabınızı etkinleştirmek için bağlantıyı açın (24 saat geçerlidir):</p>
<p><a href="${escapeHtml(link)}">E-posta adresimi doğrula</a></p>
<p>Bu hesabı siz açmadıysanız bu e-postayı dikkate almayın.</p>`,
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

/** Yayındaki en az bir etkinlik kişisel e-postayla başvuruya izin veriyor mu? (/kayit sayfasındaki seçenek.) */
export async function personalEmailOpen(): Promise<boolean> {
  const count = await prisma.eventSettings.count({ where: { allowPersonalEmail: true, event: { status: "PUBLISHED" } } });
  return count > 0;
}

/**
 * Okul e-postasına ulaşamayan öğrencinin kaydı. Doğrulama bağlantısı kişisel adrese gider; okul adresi ve
 * öğrenci numarası beyan olarak saklanır (doğrulanmaz). Çakışmada hangi bilginin kimde olduğu söylenmez.
 */
export async function registerStudentPersonal(
  input: PersonalRegisterInput,
  appUrl: string,
  ipAddress?: string | null,
): Promise<{ userId: string }> {
  await limitRegistration(ipAddress);
  if (!(await personalEmailOpen())) throw new ValidationError(PERSONAL_EMAIL_CLOSED);
  const problem = personalRegisterProblem(input, await allowedStudentDomains());
  if (problem) throw new ValidationError("Lütfen işaretli alanları düzeltin.", problem);

  // Okul adresi bir hesabın giriş adresi ya da başka bir beyan olabilir; numara bir hesabın numarası ya da beyanı.
  const taken = await prisma.user.findFirst({
    where: {
      OR: [
        { email: { in: [input.email, input.schoolEmail] } },
        { schoolEmail: { in: [input.email, input.schoolEmail] } },
        { studentNumber: input.studentNumber },
        { claimedStudentNumber: input.studentNumber },
      ],
    },
    select: { id: true },
  });
  if (taken) throw new ConflictError(PERSONAL_REGISTER_CONFLICT);

  return createAccount(
    input,
    appUrl,
    async (tx, userId) => {
      await tx.auditLog.create({
        data: auditData({
          actorId: userId,
          action: "account.personal_email_registered",
          entityType: "User",
          entityId: userId,
          // Beyan edilen okul adresi kişisel veridir; denetim kaydına yalnızca alan adı yazılır.
          after: { schoolEmailDomain: emailDomain(input.schoolEmail), studentVerified: false },
        }),
      });
    },
    { schoolEmail: input.schoolEmail, claimedStudentNumber: input.studentNumber },
    PERSONAL_REGISTER_CONFLICT,
  );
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

/** Hesap, doğrulama bağlantısı, doğrulama e-postası ve (varsa) ek kayıtlar tek transaction'da yazılır. */
async function createAccount(
  input: { email: string; name: string; newPassword: string },
  appUrl: string,
  extra?: (tx: Prisma.TransactionClient, userId: string) => Promise<void>,
  userFields: { schoolEmail?: string; claimedStudentNumber?: string } = {},
  takenMessage = EMAIL_TAKEN,
): Promise<{ userId: string }> {
  if (await prisma.user.findUnique({ where: { email: input.email }, select: { id: true } })) {
    throw new ConflictError(takenMessage);
  }

  const token = generateToken();
  const passwordHash = await hashPassword(input.newPassword);
  try {
    const user = await prisma.$transaction(async (tx) => {
      const created = await tx.user.create({ data: { email: input.email, name: input.name, passwordHash, ...userFields } });
      await tx.authToken.create({
        data: {
          userId: created.id,
          type: "EMAIL_VERIFY",
          tokenHash: hashToken(token),
          expiresAt: new Date(Date.now() + VERIFY_TOKEN_TTL_MS),
        },
      });
      await tx.emailMessage.create({
        data: emailData(verifyMail(input.email, input.name, `${appUrl}/eposta-dogrula?token=${encodeURIComponent(token)}`)),
      });
      if (extra) await extra(tx, created.id);
      return created;
    });
    return { userId: user.id };
  } catch (err) {
    // İki kayıt isteği aynı anda gelirse veritabanındaki benzersizlik kuralı ikincisini durdurur.
    if ((err as { code?: string }).code === "P2002") throw new ConflictError(takenMessage);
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
  await prisma.$transaction([
    prisma.authToken.updateMany({ where: { userId, type: "EMAIL_VERIFY", usedAt: null }, data: { usedAt: new Date() } }),
    prisma.authToken.create({
      data: {
        userId,
        type: "EMAIL_VERIFY",
        tokenHash: hashToken(token),
        expiresAt: new Date(Date.now() + VERIFY_TOKEN_TTL_MS),
      },
    }),
    prisma.emailMessage.create({
      data: emailData(verifyMail(user.email, user.name, `${appUrl}/eposta-dogrula?token=${encodeURIComponent(token)}`)),
    }),
  ]);
}

export { emailDomain };

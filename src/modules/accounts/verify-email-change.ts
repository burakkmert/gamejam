// Doğrulama ekranı (/eposta-bekleniyor) ve "Kişisel e-postamla devam et": doğrulanmamış hesabın adresini
// değiştirme. Kurallar personal-email-rules.ts içinde (birim testli); burada veritabanı ve güvenlik adımları:
//
// - Yalnızca e-postası doğrulanmamış, kendi kaydıyla açılmış hesap (şifresi olan). Davetle açılan hesap
//   şifresini davet bağlantısında belirleyene kadar giriş yapamaz; bu yol ona açık değildir.
// - Kaydı yapan oturumdan (Session.viaRegistration) şifresiz; girişle açılmış oturumdan doğru şifreyle.
// - Kişi ve IP başına saatlik sınır; şifre denemeleri de sayılır.
// - Değişiklikte eski doğrulama ve şifre sıfırlama bağlantıları geçersiz olur, diğer oturumlar kapanır, yeni
//   adrese bağlantı gider. Yeni adres doğrulanana kadar hesap doğrulanmış sayılmaz.
// - Çakışmalarda tek genel mesaj (hangi bilginin kimde olduğu söylenmez); denetim kaydına adres değil alan adı yazılır.

import { auditData } from "@/lib/audit";
import { verifyPassword } from "@/lib/auth/password";
import { generateToken, hashToken } from "@/lib/auth/tokens";
import { prisma } from "@/lib/db";
import { ConflictError, ForbiddenError, ValidationError } from "@/lib/errors";
import { emailData } from "@/lib/mail/queue";
import { consumeRateLimit } from "@/lib/rate-limit";
import { emailDomain } from "./email-domain";
import {
  ALREADY_VERIFIED,
  EMAIL_SWITCH_CONFLICT,
  EMAIL_SWITCH_IP_LIMIT,
  EMAIL_SWITCH_USER_LIMIT,
  emailSwitchProblem,
  PASSWORD_REQUIRED,
  switchKind,
  WRONG_PASSWORD,
  type EmailSwitchInput,
  type SwitchKind,
} from "./personal-email-rules";
import { allowedStudentDomains, VERIFY_TOKEN_TTL_MS, verifyMail } from "./register";

export interface VerificationScreen {
  email: string;
  verified: boolean;
  kind: SwitchKind;
  /** Kişisel adrese geçerken şifre gerekir mi? (Kayıt oturumu değilse.) */
  needsPassword: boolean;
  /** Öğrencide beyan edilen okul adresi (doğrulanmadı). */
  schoolEmail: string | null;
  /** Bu adrese giden son doğrulama e-postası gönderilemedi mi? */
  lastMailFailed: boolean;
}

export async function loadVerificationScreen(userId: string, sessionId: string): Promise<VerificationScreen> {
  const [user, session] = await Promise.all([
    prisma.user.findUniqueOrThrow({
      where: { id: userId },
      select: {
        email: true,
        emailVerifiedAt: true,
        schoolEmail: true,
        _count: { select: { roleRequests: true } },
      },
    }),
    prisma.session.findFirst({ where: { id: sessionId, userId }, select: { viaRegistration: true } }),
  ]);
  const lastMail = await prisma.emailMessage.findFirst({
    where: { kind: "account.verify", to: user.email },
    orderBy: { createdAt: "desc" },
    select: { status: true },
  });
  return {
    email: user.email,
    verified: user.emailVerifiedAt !== null,
    kind: switchKind({ schoolEmail: user.schoolEmail, roleRequestCount: user._count.roleRequests }),
    needsPassword: !session?.viaRegistration,
    schoolEmail: user.schoolEmail,
    lastMailFailed: lastMail?.status === "FAILED",
  };
}

/**
 * "Kişisel e-postamla devam et": giriş adresi kişisel adres olur, doğrulama oraya gider. Öğrencinin ilk
 * okul adresi ve öğrenci numarası beyan olarak saklanır (doğrulanmaz).
 */
export async function switchToPersonalEmail(
  actor: { userId: string; sessionId: string },
  input: EmailSwitchInput,
  appUrl: string,
  ipAddress?: string | null,
): Promise<{ email: string }> {
  // Sınır önce: şifre tahmini de sayaca girer.
  await consumeRateLimit(`email-switch:user:${actor.userId}`, EMAIL_SWITCH_USER_LIMIT);
  if (ipAddress) await consumeRateLimit(`email-switch:ip:${ipAddress}`, EMAIL_SWITCH_IP_LIMIT);

  const [user, session] = await Promise.all([
    prisma.user.findUniqueOrThrow({
      where: { id: actor.userId },
      select: {
        email: true,
        name: true,
        passwordHash: true,
        emailVerifiedAt: true,
        isActive: true,
        schoolEmail: true,
        _count: { select: { roleRequests: true } },
      },
    }),
    prisma.session.findFirst({ where: { id: actor.sessionId, userId: actor.userId }, select: { viaRegistration: true } }),
  ]);
  if (!session || !user.isActive || !user.passwordHash) throw new ForbiddenError("Bu işlem için yetkiniz yok.");
  if (user.emailVerifiedAt) throw new ConflictError(ALREADY_VERIFIED);

  if (!session.viaRegistration) {
    if (!input.password) throw new ValidationError(PASSWORD_REQUIRED, { password: [PASSWORD_REQUIRED] });
    if (!(await verifyPassword(user.passwordHash, input.password))) {
      throw new ValidationError(WRONG_PASSWORD, { password: [WRONG_PASSWORD] });
    }
  }

  const kind = switchKind({ schoolEmail: user.schoolEmail, roleRequestCount: user._count.roleRequests });
  const problem = emailSwitchProblem(input, { kind, currentEmail: user.email, schoolDomains: await allowedStudentDomains() });
  if (problem) throw new ValidationError("Lütfen işaretli alanları düzeltin.", problem);

  const first = kind === "student-first";
  const studentNumber = first ? input.studentNumber : null;
  // Kişisel adres hiçbir hesabın giriş adresi ya da beyanı olamaz; öğrencinin okul adresi ve numarası da
  // başka bir hesapta beyan ya da numara olarak duruyorsa devam edilmez. Hepsinde aynı mesaj.
  const taken = await prisma.user.findFirst({
    where: {
      id: { not: actor.userId },
      OR: [
        { email: input.email },
        { schoolEmail: input.email },
        ...(first
          ? [{ schoolEmail: user.email }, { studentNumber: studentNumber! }, { claimedStudentNumber: studentNumber! }]
          : []),
      ],
    },
    select: { id: true },
  });
  if (taken) throw new ConflictError(EMAIL_SWITCH_CONFLICT);

  const now = new Date();
  const token = generateToken();
  try {
    await prisma.$transaction(async (tx) => {
      // Koşullu güncelleme: arada doğrulandıysa ya da adres değiştiyse hiçbir şey yazılmaz.
      const updated = await tx.user.updateMany({
        where: { id: actor.userId, email: user.email, emailVerifiedAt: null },
        data: {
          email: input.email,
          ...(first ? { schoolEmail: user.email, claimedStudentNumber: studentNumber } : {}),
        },
      });
      if (updated.count !== 1) throw new ConflictError(ALREADY_VERIFIED);
      // Eski adrese giden doğrulama ve şifre sıfırlama bağlantıları artık çalışmaz.
      await tx.authToken.updateMany({
        where: { userId: actor.userId, type: { in: ["EMAIL_VERIFY", "PASSWORD_RESET"] }, usedAt: null },
        data: { usedAt: now },
      });
      await tx.session.deleteMany({ where: { userId: actor.userId, id: { not: actor.sessionId } } });
      await tx.authToken.create({
        data: {
          userId: actor.userId,
          type: "EMAIL_VERIFY",
          tokenHash: hashToken(token),
          expiresAt: new Date(now.getTime() + VERIFY_TOKEN_TTL_MS),
        },
      });
      await tx.emailMessage.create({
        data: emailData(
          verifyMail(input.email, user.name, `${appUrl}/eposta-dogrula?token=${encodeURIComponent(token)}`, new Date(now.getTime() + VERIFY_TOKEN_TTL_MS)),
        ),
      });
      await tx.auditLog.create({
        data: auditData({
          actorId: actor.userId,
          action: "account.verification_email_changed",
          entityType: "User",
          entityId: actor.userId,
          // Adresler kişisel veridir; denetim kaydına yalnızca alan adları yazılır.
          before: { emailDomain: emailDomain(user.email) },
          after: {
            emailDomain: emailDomain(input.email),
            kind,
            ...(kind === "staff" ? {} : { studentVerified: false }),
            ...(first ? { schoolEmailDomain: emailDomain(user.email) } : {}),
            byRegistrationSession: session.viaRegistration,
          },
        }),
      });
    });
  } catch (err) {
    // Aynı anda başka bir hesap aynı adresi ya da numarayı aldıysa benzersizlik kuralı durdurur.
    if ((err as { code?: string }).code === "P2002") throw new ConflictError(EMAIL_SWITCH_CONFLICT);
    throw err;
  }
  return { email: input.email };
}

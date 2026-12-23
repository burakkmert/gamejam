// Öğrenci hesabı açma ve e-posta doğrulama.
//
// - Yalnızca yayındaki etkinliklerin izin verdiği üniversite e-posta alan adlarıyla kayıt olunur.
// - Adresin gerçekten öğrenciye ait olduğu, e-postaya gönderilen tek kullanımlık bağlantıyla kanıtlanır.
// - Öğrencilik durumu ayrıca organizatör tarafından transkript üzerinden onaylanır (OBS entegrasyonu yoktur).

import { z } from "zod";
import { hashPassword } from "@/lib/auth/password";
import { generateToken, hashToken } from "@/lib/auth/tokens";
import { prisma } from "@/lib/db";
import { ConflictError, ValidationError } from "@/lib/errors";
import { escapeHtml } from "@/lib/mail/mailer";
import { emailData } from "@/lib/mail/queue";
import { newPasswordField } from "@/modules/auth/password.schema";
import { emailDomain, isAllowedStudentEmail } from "./email-domain";

export const VERIFY_TOKEN_TTL_MS = 24 * 60 * 60 * 1000;
export const MAX_VERIFY_MAILS_PER_HOUR = 3;

export const registerSchema = z
  .object({
    name: z.string().trim().min(3, "Adınızı ve soyadınızı girin.").max(100, "En fazla 100 karakter olabilir."),
    email: z.string().trim().toLowerCase().pipe(z.email("Geçerli bir e-posta adresi girin.")),
    newPassword: newPasswordField,
    confirmPassword: z.string(),
  })
  .refine((d) => d.newPassword === d.confirmPassword, { message: "Şifreler eşleşmiyor.", path: ["confirmPassword"] });

export type RegisterInput = z.infer<typeof registerSchema>;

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

export async function registerStudent(input: RegisterInput, appUrl: string): Promise<{ userId: string }> {
  const domains = await allowedStudentDomains();
  if (!isAllowedStudentEmail(input.email, domains)) {
    const hint = domains.length ? ` (@${domains.join(", @")})` : "";
    throw new ValidationError("Yalnızca üniversite öğrenci e-posta adresiyle kayıt olunabilir.", {
      email: [`Öğrenci e-posta adresinizi kullanın${hint}.`],
    });
  }
  if (await prisma.user.findUnique({ where: { email: input.email }, select: { id: true } })) {
    throw new ConflictError("Bu e-posta adresiyle zaten bir hesap var. Giriş yapın ya da şifrenizi sıfırlayın.");
  }

  const token = generateToken();
  const passwordHash = await hashPassword(input.newPassword);
  try {
    const user = await prisma.$transaction(async (tx) => {
      const created = await tx.user.create({ data: { email: input.email, name: input.name, passwordHash } });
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
      return created;
    });
    return { userId: user.id };
  } catch (err) {
    // İki kayıt isteği aynı anda gelirse veritabanındaki benzersizlik kuralı ikincisini durdurur.
    if ((err as { code?: string }).code === "P2002") {
      throw new ConflictError("Bu e-posta adresiyle zaten bir hesap var. Giriş yapın ya da şifrenizi sıfırlayın.");
    }
    throw err;
  }
}

export const INVALID_VERIFY_LINK =
  "Doğrulama bağlantısı geçersiz ya da süresi dolmuş. Panelinizden yeni bağlantı isteyebilirsiniz.";

/** Bağlantı tek kullanımlıktır: token kullanıldı olarak işaretlenmeden hesap doğrulanmaz. */
export async function verifyEmail(token: string): Promise<void> {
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

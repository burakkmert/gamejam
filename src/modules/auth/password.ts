// Şifre değiştirme ve e-postayla şifre sıfırlama. Veritabanına, e-postaya ve
// oturumlara doğrudan bağlı değildir; bunlar dışarıdan verilir ve testlerde taklit edilir.

import { UnauthorizedError, ValidationError } from "@/lib/errors";
import type { SessionService } from "@/lib/auth/session";
import { generateToken, hashToken } from "@/lib/auth/tokens";
import type { Mailer } from "@/lib/mail/mailer";
import { passwordResetMail } from "./password-mails";

/** Sıfırlama bağlantısının geçerlilik süresi. */
export const RESET_TOKEN_TTL_MS = 60 * 60 * 1000;
/** Bir hesap için bir saatte gönderilebilecek en fazla sıfırlama e-postası. */
export const MAX_RESET_REQUESTS_PER_HOUR = 3;

export const INVALID_RESET_LINK =
  "Şifre sıfırlama bağlantısı geçersiz ya da süresi dolmuş. Lütfen yeni bir bağlantı isteyin.";

export interface PasswordStore {
  findUserById(id: string): Promise<{ id: string; passwordHash: string | null } | null>;
  findUserByEmail(email: string): Promise<{ id: string; email: string; name: string; isActive: boolean } | null>;
  /** Şifreyi değiştirir ve "şifre değiştirmeli" işaretini kaldırır. */
  setPassword(userId: string, passwordHash: string): Promise<void>;
  countResetTokensSince(userId: string, since: Date): Promise<number>;
  /** Yeni token'ı kaydeder; kullanıcının kullanılmamış eski sıfırlama token'larını geçersiz kılar. */
  createResetToken(token: { userId: string; tokenHash: string; expiresAt: Date }): Promise<void>;
  findResetToken(
    tokenHash: string,
  ): Promise<{ id: string; userId: string; expiresAt: Date; usedAt: Date | null; userActive: boolean } | null>;
  /**
   * Token'ı kullanıldı olarak işaretler ve şifreyi değiştirir; ikisi tek işlemde (transaction).
   * Token o sırada başka bir istekle kullanılmışsa false döner.
   */
  consumeResetToken(tokenId: string, userId: string, passwordHash: string, now: Date): Promise<boolean>;
  audit(entry: { actorId: string | null; action: string; userId: string; ipAddress?: string | null }): Promise<void>;
}

export interface PasswordDeps {
  store: PasswordStore;
  sessions: Pick<SessionService, "invalidateAllForUser">;
  mailer: Mailer;
  hashPassword(password: string): Promise<string>;
  verifyPassword(hash: string, password: string): Promise<boolean>;
  appUrl: string;
  now?: () => Date;
  log?: (err: unknown) => void;
}

export function createPasswordService(deps: PasswordDeps) {
  const now = deps.now ?? (() => new Date());
  const log = deps.log ?? ((err: unknown) => console.error(err));

  return {
    /** Giriş yapmış kullanıcının şifre değiştirmesi. Diğer cihazlardaki oturumlar kapanır. */
    async changePassword(input: {
      userId: string;
      currentSessionId: string;
      currentPassword: string;
      newPassword: string;
      ipAddress?: string | null;
    }): Promise<void> {
      const user = await deps.store.findUserById(input.userId);
      if (!user || !user.passwordHash) throw new UnauthorizedError();

      if (!(await deps.verifyPassword(user.passwordHash, input.currentPassword))) {
        throw new ValidationError("Mevcut şifre hatalı.", { currentPassword: ["Mevcut şifre hatalı."] });
      }
      if (input.newPassword === input.currentPassword) {
        throw new ValidationError("Yeni şifre eskisiyle aynı olamaz.", {
          newPassword: ["Yeni şifre eskisiyle aynı olamaz."],
        });
      }

      await deps.store.setPassword(user.id, await deps.hashPassword(input.newPassword));
      await deps.sessions.invalidateAllForUser(user.id, input.currentSessionId);
      await deps.store.audit({
        actorId: user.id,
        action: "user.password_changed",
        userId: user.id,
        ipAddress: input.ipAddress,
      });
    },

    /**
     * Sıfırlama bağlantısı ister. Adres kayıtlı olsun ya da olmasın aynı şekilde
     * sessizce döner; böylece hangi e-postaların kayıtlı olduğu öğrenilemez.
     */
    async requestReset(input: { email: string; ipAddress?: string | null }): Promise<void> {
      const user = await deps.store.findUserByEmail(input.email.trim().toLowerCase());
      if (!user || !user.isActive) return;

      const current = now();
      const since = new Date(current.getTime() - 60 * 60 * 1000);
      if ((await deps.store.countResetTokensSince(user.id, since)) >= MAX_RESET_REQUESTS_PER_HOUR) return;

      const token = generateToken();
      const expiresAt = new Date(current.getTime() + RESET_TOKEN_TTL_MS);
      await deps.store.createResetToken({ userId: user.id, tokenHash: hashToken(token), expiresAt });

      const link = `${deps.appUrl}/sifre-sifirla?token=${encodeURIComponent(token)}`;
      try {
        // Bağlantının süresi e-postayla birlikte kuyruğa yazılır: gönderim gecikirse süresi dolmuş bağlantı gitmez.
        await deps.mailer.send({
          ...passwordResetMail({
            to: user.email,
            name: user.name,
            link,
            validMinutes: RESET_TOKEN_TTL_MS / 60000,
          }),
          expiresAt,
        });
      } catch (err) {
        // Gönderim hatası kullanıcıya yansıtılmaz: yansıtılsaydı adresin kayıtlı olduğu anlaşılırdı.
        log(err);
      }
      await deps.store.audit({
        actorId: null,
        action: "user.password_reset_requested",
        userId: user.id,
        ipAddress: input.ipAddress,
      });
    },

    /** E-postadaki bağlantıyla yeni şifre belirleme. Bağlantı yalnızca bir kez kullanılabilir. */
    async resetPassword(input: { token: string; newPassword: string; ipAddress?: string | null }): Promise<void> {
      const record = await deps.store.findResetToken(hashToken(input.token));
      const current = now();
      if (!record || record.usedAt || record.expiresAt <= current || !record.userActive) {
        throw new ValidationError(INVALID_RESET_LINK);
      }

      const consumed = await deps.store.consumeResetToken(
        record.id,
        record.userId,
        await deps.hashPassword(input.newPassword),
        current,
      );
      if (!consumed) throw new ValidationError(INVALID_RESET_LINK);

      // Şifre sıfırlandıysa hesap ele geçirilmiş olabilir: tüm oturumlar kapanır.
      await deps.sessions.invalidateAllForUser(record.userId);
      await deps.store.audit({
        actorId: record.userId,
        action: "user.password_reset",
        userId: record.userId,
        ipAddress: input.ipAddress,
      });
    },
  };
}

export type PasswordService = ReturnType<typeof createPasswordService>;

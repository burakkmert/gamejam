// Giriş işlemi. Veritabanına doğrudan bağlı değildir; kullanıcı, deneme ve
// oturum depoları dışarıdan verilir. Böylece kurallar birim testlerle denenir.

import { ForbiddenError, RateLimitError, UnauthorizedError } from "@/lib/errors";
import type { AuthUser, SessionService } from "@/lib/auth/session";

/** Hatalı denemelerin sayıldığı zaman aralığı. */
export const LOGIN_WINDOW_MS = 15 * 60 * 1000;
/** Aynı e-posta için aralık içinde izin verilen en fazla hatalı deneme. */
export const MAX_FAILURES_PER_EMAIL = 5;
/** Aynı IP adresi için (farklı e-postalar denense de) izin verilen en fazla hatalı deneme. */
export const MAX_FAILURES_PER_IP = 20;

/**
 * Kullanıcı yoksa da şifre yanlışsa da aynı mesaj gösterilir.
 * Böylece hangi e-postaların sistemde kayıtlı olduğu dışarıdan öğrenilemez.
 */
export const INVALID_CREDENTIALS = "E-posta veya şifre hatalı.";
export const INACTIVE_ACCOUNT =
  "Hesabınız pasif durumda. Lütfen organizasyon ekibiyle iletişime geçin.";

export interface LoginUser extends AuthUser {
  passwordHash: string | null;
}

export interface LoginUserStore {
  findByEmail(email: string): Promise<LoginUser | null>;
}

export interface LoginAttemptStore {
  countFailures(filter: { email: string } | { ipAddress: string }, since: Date): Promise<number>;
  lastSuccessAt(email: string): Promise<Date | null>;
  record(attempt: {
    email: string;
    ipAddress: string | null;
    userId: string | null;
    success: boolean;
  }): Promise<void>;
}

export interface LoginDeps {
  users: LoginUserStore;
  attempts: LoginAttemptStore;
  sessions: Pick<SessionService, "create">;
  verifyPassword(hash: string, password: string): Promise<boolean>;
  /**
   * Kullanıcı bulunamadığında karşılaştırma yapılacak sahte özet.
   * Kayıtlı ve kayıtsız e-postalarda cevap süresi aynı kalsın diye şifre
   * her durumda bir özetle karşılaştırılır.
   */
  dummyHash(): Promise<string>;
  now?: () => Date;
}

export function isRateLimited(emailFailures: number, ipFailures: number): boolean {
  return emailFailures >= MAX_FAILURES_PER_EMAIL || ipFailures >= MAX_FAILURES_PER_IP;
}

export function createLoginService(deps: LoginDeps) {
  const now = deps.now ?? (() => new Date());

  return {
    async login(input: {
      email: string;
      password: string;
      ipAddress?: string | null;
      userAgent?: string | null;
    }): Promise<{ token: string; expiresAt: Date; user: AuthUser }> {
      const email = input.email.trim().toLowerCase();
      const ipAddress = input.ipAddress ?? null;

      // 1. Kaba kuvvet koruması. Başarılı girişten önceki hatalar sayılmaz.
      const windowStart = new Date(now().getTime() - LOGIN_WINDOW_MS);
      const lastSuccess = await deps.attempts.lastSuccessAt(email);
      const emailSince = lastSuccess && lastSuccess > windowStart ? lastSuccess : windowStart;
      const [emailFailures, ipFailures] = await Promise.all([
        deps.attempts.countFailures({ email }, emailSince),
        ipAddress ? deps.attempts.countFailures({ ipAddress }, windowStart) : Promise.resolve(0),
      ]);
      if (isRateLimited(emailFailures, ipFailures)) {
        throw new RateLimitError(
          "Çok fazla hatalı giriş denemesi yapıldı. Lütfen 15 dakika sonra tekrar deneyin.",
        );
      }

      // 2. Şifre kontrolü. Kullanıcı yoksa da aynı sürede cevap verilir.
      const user = await deps.users.findByEmail(email);
      const hash = user?.passwordHash ?? (await deps.dummyHash());
      const passwordOk = await deps.verifyPassword(hash, input.password);

      if (!user || !user.passwordHash || !passwordOk) {
        await deps.attempts.record({ email, ipAddress, userId: user?.id ?? null, success: false });
        throw new UnauthorizedError(INVALID_CREDENTIALS);
      }

      // 3. Pasif hesap. Şifre doğru olduğu için hesabın durumunu söylemek güvenlidir.
      if (!user.isActive) {
        await deps.attempts.record({ email, ipAddress, userId: user.id, success: false });
        throw new ForbiddenError(INACTIVE_ACCOUNT);
      }

      // 4. Başarılı giriş: oturum aç.
      await deps.attempts.record({ email, ipAddress, userId: user.id, success: true });
      const { token, session } = await deps.sessions.create(user.id, {
        ipAddress,
        userAgent: input.userAgent ?? null,
      });

      return {
        token,
        expiresAt: session.expiresAt,
        user: {
          id: user.id,
          email: user.email,
          name: user.name,
          isActive: user.isActive,
          isSystemAdmin: user.isSystemAdmin,
          mustChangePassword: user.mustChangePassword,
        },
      };
    },
  };
}

export type LoginService = ReturnType<typeof createLoginService>;

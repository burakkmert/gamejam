// Oturum yönetimi. Veritabanına doğrudan bağlı değildir: SessionStore arayüzü
// üzerinden çalışır. Böylece iş kuralları veritabanı olmadan test edilebilir,
// gerçek uygulamada Prisma ile çalışan store kullanılır (session-store.ts).

import { generateToken, hashToken } from "./tokens";

/** Oturum süresi. Kullanıcı aktif kaldıkça süre uzatılır (kayan süre). */
export const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000;
/** Kalan süre bunun altına düşerse oturum tam süreye yenilenir. */
export const SESSION_RENEW_THRESHOLD_MS = 15 * 24 * 60 * 60 * 1000;

export interface AuthUser {
  id: string;
  email: string;
  name: string;
  isActive: boolean;
  isSystemAdmin: boolean;
  mustChangePassword: boolean;
}

export interface SessionRecord {
  /** Token'ın SHA-256 özeti. */
  id: string;
  userId: string;
  expiresAt: Date;
}

export interface SessionStore {
  create(
    session: SessionRecord & { ipAddress?: string | null; userAgent?: string | null; viaRegistration?: boolean },
  ): Promise<void>;
  findWithUser(id: string): Promise<{ session: SessionRecord; user: AuthUser } | null>;
  updateExpiry(id: string, expiresAt: Date): Promise<void>;
  delete(id: string): Promise<void>;
  deleteAllForUser(userId: string, exceptId?: string): Promise<void>;
}

export interface ValidatedSession {
  session: SessionRecord;
  user: AuthUser;
  /** true ise süre uzatıldı; çerezin de yenilenmesi gerekir. */
  renewed: boolean;
}

export function createSessionService(store: SessionStore, now: () => Date = () => new Date()) {
  return {
    /** Yeni oturum açar. Dönen token çereze yazılır, veritabanına sadece özeti gider. */
    async create(
      userId: string,
      meta: { ipAddress?: string | null; userAgent?: string | null; viaRegistration?: boolean } = {},
    ): Promise<{ token: string; session: SessionRecord }> {
      const token = generateToken();
      const session: SessionRecord = {
        id: hashToken(token),
        userId,
        expiresAt: new Date(now().getTime() + SESSION_TTL_MS),
      };
      await store.create({ ...session, ...meta });
      return { token, session };
    },

    /**
     * Çerezden gelen token'ı doğrular. Süresi dolmuşsa ya da kullanıcı pasifse
     * oturumu siler ve null döner.
     */
    async validate(token: string): Promise<ValidatedSession | null> {
      if (!token) return null;
      const id = hashToken(token);
      const found = await store.findWithUser(id);
      if (!found) return null;

      const current = now();
      if (found.session.expiresAt.getTime() <= current.getTime()) {
        await store.delete(id);
        return null;
      }
      if (!found.user.isActive) {
        await store.delete(id);
        return null;
      }

      let renewed = false;
      let session = found.session;
      if (session.expiresAt.getTime() - current.getTime() < SESSION_RENEW_THRESHOLD_MS) {
        const expiresAt = new Date(current.getTime() + SESSION_TTL_MS);
        await store.updateExpiry(id, expiresAt);
        session = { ...session, expiresAt };
        renewed = true;
      }

      return { session, user: found.user, renewed };
    },

    /** Çıkış: yalnızca bu oturumu kapatır. */
    async invalidate(sessionId: string): Promise<void> {
      await store.delete(sessionId);
    },

    /**
     * Kullanıcının tüm oturumlarını kapatır. Şifre değişince ve hesap pasifleşince kullanılır.
     * exceptSessionId verilirse o oturum (ör. şifreyi değiştiren cihaz) açık kalır.
     */
    async invalidateAllForUser(userId: string, exceptSessionId?: string): Promise<void> {
      await store.deleteAllForUser(userId, exceptSessionId);
    },
  };
}

export type SessionService = ReturnType<typeof createSessionService>;

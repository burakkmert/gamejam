// Sunucu tarafında kullanılan oturum yardımcıları: çerez okuma/yazma ve
// mevcut kullanıcıyı bulma. Yalnızca sunucu kodundan (sayfa, route handler,
// server action) içe aktarılır.

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";
import { SESSION_COOKIE } from "./constants";
import { createSessionService, SESSION_TTL_MS, type AuthUser, type ValidatedSession } from "./session";
import { prismaSessionStore } from "./session-store";

export { SESSION_COOKIE, SESSION_TTL_MS };

export const sessions = createSessionService(prismaSessionStore);

/**
 * Çerez ayarları:
 * - httpOnly: JavaScript çerezi okuyamaz (XSS ile oturum çalınamaz).
 * - sameSite=lax: başka sitelerden gelen POST isteklerinde çerez gönderilmez (CSRF koruması).
 * - secure: canlı ortamda yalnızca HTTPS üzerinden gönderilir.
 */
export async function setSessionCookie(token: string, expiresAt: Date): Promise<void> {
  const store = await cookies();
  store.set(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    expires: expiresAt,
  });
}

export async function deleteSessionCookie(): Promise<void> {
  const store = await cookies();
  store.set(SESSION_COOKIE, "", {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 0,
  });
}

/**
 * İstekteki oturumu doğrular. Aynı istek içinde birden fazla çağrılırsa
 * veritabanına bir kez gidilir (react cache).
 */
export const getCurrentSession = cache(async (): Promise<ValidatedSession | null> => {
  const store = await cookies();
  const token = store.get(SESSION_COOKIE)?.value;
  if (!token) return null;

  const result = await sessions.validate(token);
  if (result?.renewed) {
    try {
      await setSessionCookie(token, result.session.expiresAt);
    } catch {
      // Sayfa render edilirken çerez yazılamaz; bir sonraki form/işlemde yenilenir.
      // Çerez zaten tam süre (SESSION_TTL_MS) için verildiğinden oturum kopmaz.
    }
  }
  return result;
});

/**
 * Giriş yapılmamışsa giriş sayfasına yönlendirir; yapılmışsa kullanıcıyı döndürür.
 * Şifresini değiştirmesi gereken kullanıcı, şifre değiştirme sayfası dışında
 * hiçbir korumalı sayfayı kullanamaz.
 */
export async function requireUser(
  options: { allowPendingPasswordChange?: boolean } = {},
): Promise<AuthUser> {
  const current = await getCurrentSession();
  if (!current) redirect("/giris");
  if (current.user.mustChangePassword && !options.allowPendingPasswordChange) {
    redirect("/sifre-degistir");
  }
  return current.user;
}

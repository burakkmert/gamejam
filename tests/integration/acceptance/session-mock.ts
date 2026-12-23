// Kabul testlerinde "giriş yapmış kullanıcı" bilgisini sağlar. Uygulamada bu bilgi oturum çerezinden
// okunur (lib/auth/server.ts); testte istek olmadığı için yalnızca bu katman taklit edilir.
// Yetki kuralları, etkinlik rolleri ve veritabanı gerçektir.
//
// Kullanım (test dosyasının başında):
//   vi.mock("@/lib/auth/server", async (orig) => (await import("./session-mock")).mockAuthServer(await orig()));
//   signIn(user) / signOut()

import type { AuthUser } from "@/lib/auth/session";

let current: AuthUser | null = null;

export function signIn(user: { id: string; email: string; name: string; isSystemAdmin?: boolean; mustChangePassword?: boolean }) {
  current = { id: user.id, email: user.email, name: user.name, isActive: true, isSystemAdmin: user.isSystemAdmin ?? false, mustChangePassword: user.mustChangePassword ?? false };
}

export function signOut() {
  current = null;
}

export class RedirectedTo extends Error {
  constructor(public readonly path: string) {
    super(`yönlendirme: ${path}`);
  }
}

export function mockAuthServer<T extends object>(real: T): T {
  return {
    ...real,
    getCurrentSession: async () => (current ? { user: current, session: { id: "test-session", expiresAt: new Date(Date.now() + 3_600_000) } } : null),
    // Gerçek requireUser ile aynı kurallar: oturum yoksa giriş sayfası, geçici şifre varsa şifre değiştirme sayfası.
    requireUser: async (options: { allowPendingPasswordChange?: boolean } = {}) => {
      if (!current) throw new RedirectedTo("/giris");
      if (current.mustChangePassword && !options.allowPendingPasswordChange) throw new RedirectedTo("/sifre-degistir");
      return current;
    },
  };
}

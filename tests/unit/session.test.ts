import { beforeEach, describe, expect, it } from "vitest";
import {
  createSessionService,
  SESSION_RENEW_THRESHOLD_MS,
  SESSION_TTL_MS,
  type AuthUser,
  type SessionRecord,
  type SessionStore,
} from "@/lib/auth/session";
import { generateToken, hashToken } from "@/lib/auth/tokens";

// Veritabanı yerine bellekte çalışan sahte store.
function memoryStore(users: AuthUser[]) {
  const sessions = new Map<string, SessionRecord>();
  const store: SessionStore = {
    async create(s) {
      sessions.set(s.id, { id: s.id, userId: s.userId, expiresAt: s.expiresAt });
    },
    async findWithUser(id) {
      const session = sessions.get(id);
      if (!session) return null;
      const user = users.find((u) => u.id === session.userId);
      return user ? { session, user } : null;
    },
    async updateExpiry(id, expiresAt) {
      const s = sessions.get(id);
      if (s) sessions.set(id, { ...s, expiresAt });
    },
    async delete(id) {
      sessions.delete(id);
    },
    async deleteAllForUser(userId, exceptId) {
      for (const [id, s] of sessions) {
        if (s.userId === userId && id !== exceptId) sessions.delete(id);
      }
    },
  };
  return { store, sessions };
}

const ayse: AuthUser = {
  id: "u1",
  email: "ayse@ogr.gamejam.local",
  name: "Ayşe",
  isActive: true,
  isSystemAdmin: false,
  mustChangePassword: false,
};

describe("token üretimi", () => {
  it("her seferinde farklı ve yeterince uzun token üretir", () => {
    const tokens = new Set(Array.from({ length: 100 }, generateToken));
    expect(tokens.size).toBe(100);
    expect(generateToken().length).toBeGreaterThanOrEqual(43);
  });

  it("aynı token için aynı özeti, farklı token için farklı özeti verir", () => {
    expect(hashToken("abc")).toBe(hashToken("abc"));
    expect(hashToken("abc")).not.toBe(hashToken("abd"));
  });
});

describe("oturum yönetimi", () => {
  let clock: Date;
  const now = () => clock;

  beforeEach(() => {
    clock = new Date("2027-03-01T10:00:00Z");
  });

  it("veritabanına token'ın kendisini değil özetini yazar", async () => {
    const { store, sessions } = memoryStore([ayse]);
    const service = createSessionService(store, now);
    const { token } = await service.create(ayse.id);

    expect(sessions.has(token)).toBe(false);
    expect(sessions.has(hashToken(token))).toBe(true);
  });

  it("geçerli token ile kullanıcıyı döndürür, yanlış token ile null döner", async () => {
    const { store } = memoryStore([ayse]);
    const service = createSessionService(store, now);
    const { token } = await service.create(ayse.id);

    expect((await service.validate(token))?.user.id).toBe("u1");
    expect(await service.validate(generateToken())).toBeNull();
    expect(await service.validate("")).toBeNull();
  });

  it("süresi dolan oturumu reddeder ve siler", async () => {
    const { store, sessions } = memoryStore([ayse]);
    const service = createSessionService(store, now);
    const { token } = await service.create(ayse.id);

    clock = new Date(clock.getTime() + SESSION_TTL_MS + 1);
    expect(await service.validate(token)).toBeNull();
    expect(sessions.size).toBe(0);
  });

  it("pasif hesabın oturumunu reddeder ve siler", async () => {
    const pasif = { ...ayse, isActive: false };
    const { store, sessions } = memoryStore([pasif]);
    const service = createSessionService(store, now);
    const { token } = await service.create(pasif.id);

    expect(await service.validate(token)).toBeNull();
    expect(sessions.size).toBe(0);
  });

  it("kullanıcı aktif kaldıkça oturum süresini uzatır", async () => {
    const { store } = memoryStore([ayse]);
    const service = createSessionService(store, now);
    const { token, session } = await service.create(ayse.id);

    // Yenileme eşiğine gelmeden: süre değişmez.
    clock = new Date(clock.getTime() + 60 * 1000);
    const early = await service.validate(token);
    expect(early?.renewed).toBe(false);
    expect(early?.session.expiresAt).toEqual(session.expiresAt);

    // Eşik geçildikten sonra: tam süreye yenilenir.
    clock = new Date(session.expiresAt.getTime() - SESSION_RENEW_THRESHOLD_MS + 1000);
    const late = await service.validate(token);
    expect(late?.renewed).toBe(true);
    expect(late?.session.expiresAt.getTime()).toBe(clock.getTime() + SESSION_TTL_MS);
  });

  it("çıkışta yalnızca o oturumu kapatır", async () => {
    const { store } = memoryStore([ayse]);
    const service = createSessionService(store, now);
    const laptop = await service.create(ayse.id);
    const phone = await service.create(ayse.id);

    await service.invalidate(laptop.session.id);
    expect(await service.validate(laptop.token)).toBeNull();
    expect(await service.validate(phone.token)).not.toBeNull();
  });

  it("şifre değişince diğer tüm cihazlardaki oturumları kapatır", async () => {
    const { store } = memoryStore([ayse]);
    const service = createSessionService(store, now);
    const current = await service.create(ayse.id);
    const other1 = await service.create(ayse.id);
    const other2 = await service.create(ayse.id);

    await service.invalidateAllForUser(ayse.id, current.session.id);
    expect(await service.validate(current.token)).not.toBeNull();
    expect(await service.validate(other1.token)).toBeNull();
    expect(await service.validate(other2.token)).toBeNull();
  });
});

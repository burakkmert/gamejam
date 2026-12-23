import { beforeEach, describe, expect, it } from "vitest";
import { ForbiddenError, RateLimitError, UnauthorizedError } from "@/lib/errors";
import { getClientIp } from "@/lib/http/client-ip";
import {
  createLoginService,
  INACTIVE_ACCOUNT,
  INVALID_CREDENTIALS,
  LOGIN_WINDOW_MS,
  MAX_FAILURES_PER_EMAIL,
  MAX_FAILURES_PER_IP,
  type LoginAttemptStore,
  type LoginUser,
} from "@/modules/auth/login";
import { loginSchema } from "@/modules/auth/login.schema";

// Gerçek argon2 yerine hızlı sahte özet: "h:" + şifre.
const fakeHash = (password: string) => `h:${password}`;

function makeUser(overrides: Partial<LoginUser> = {}): LoginUser {
  return {
    id: "u1",
    email: "ayse@ogr.gamejam.local",
    name: "Ayşe",
    passwordHash: fakeHash("Dogru-Sifre-1"),
    isActive: true,
    isSystemAdmin: false,
    mustChangePassword: false,
    ...overrides,
  };
}

function setup(users: LoginUser[]) {
  let clock = new Date("2027-03-01T10:00:00Z");
  const attempts: { email: string; ipAddress: string | null; success: boolean; at: Date }[] = [];
  const createdSessions: string[] = [];
  const verifyCalls: string[] = [];

  const attemptStore: LoginAttemptStore = {
    async countFailures(filter, since) {
      return attempts.filter(
        (a) =>
          !a.success &&
          a.at > since &&
          ("email" in filter ? a.email === filter.email : a.ipAddress === filter.ipAddress),
      ).length;
    },
    async lastSuccessAt(email) {
      const ok = attempts.filter((a) => a.success && a.email === email);
      return ok.length ? ok[ok.length - 1].at : null;
    },
    async record(a) {
      attempts.push({ email: a.email, ipAddress: a.ipAddress, success: a.success, at: clock });
    },
  };

  const service = createLoginService({
    users: { findByEmail: async (email) => users.find((u) => u.email === email) ?? null },
    attempts: attemptStore,
    sessions: {
      async create(userId) {
        createdSessions.push(userId);
        return {
          token: `token-${createdSessions.length}`,
          session: { id: "s", userId, expiresAt: new Date(clock.getTime() + 1000) },
        };
      },
    },
    verifyPassword: async (hash, password) => {
      verifyCalls.push(hash);
      return hash === fakeHash(password);
    },
    dummyHash: async () => "h:sahte",
    now: () => clock,
  });

  return {
    service,
    attempts,
    createdSessions,
    verifyCalls,
    advance(ms: number) {
      clock = new Date(clock.getTime() + ms);
    },
  };
}

describe("giriş", () => {
  let ctx: ReturnType<typeof setup>;
  beforeEach(() => {
    ctx = setup([makeUser()]);
  });

  it("doğru bilgilerle oturum açar, kullanıcıyı şifre özeti olmadan döndürür", async () => {
    const result = await ctx.service.login({ email: "ayse@ogr.gamejam.local", password: "Dogru-Sifre-1" });
    expect(result.token).toBe("token-1");
    expect(result.user.id).toBe("u1");
    expect(result.user).not.toHaveProperty("passwordHash");
    expect(ctx.createdSessions).toEqual(["u1"]);
  });

  it("e-postayı büyük harf ve boşluklardan bağımsız eşleştirir", async () => {
    const result = await ctx.service.login({ email: "  AYSE@ogr.GameJam.local ", password: "Dogru-Sifre-1" });
    expect(result.user.id).toBe("u1");
  });

  it("yanlış şifrede oturum açmaz ve denemeyi kaydeder", async () => {
    await expect(
      ctx.service.login({ email: "ayse@ogr.gamejam.local", password: "yanlis" }),
    ).rejects.toThrow(UnauthorizedError);
    expect(ctx.createdSessions).toHaveLength(0);
    expect(ctx.attempts).toMatchObject([{ success: false }]);
  });

  it("kayıtlı olmayan e-postada da aynı mesajı verir ve yine şifre karşılaştırır", async () => {
    const unknown = ctx.service.login({ email: "yok@ogr.gamejam.local", password: "x" });
    await expect(unknown).rejects.toThrow(INVALID_CREDENTIALS);
    const wrong = ctx.service.login({ email: "ayse@ogr.gamejam.local", password: "x" });
    await expect(wrong).rejects.toThrow(INVALID_CREDENTIALS);
    // Kullanıcı yokken de sahte özetle karşılaştırma yapılmış olmalı (zamanlama eşitliği).
    expect(ctx.verifyCalls).toContain("h:sahte");
  });

  it("şifresi henüz belirlenmemiş hesaba giriş yapılamaz", async () => {
    ctx = setup([makeUser({ passwordHash: null })]);
    await expect(
      ctx.service.login({ email: "ayse@ogr.gamejam.local", password: "zamanlama" }),
    ).rejects.toThrow(UnauthorizedError);
  });

  it("pasif hesap doğru şifreyle bile giriş yapamaz", async () => {
    ctx = setup([makeUser({ isActive: false })]);
    const attempt = ctx.service.login({ email: "ayse@ogr.gamejam.local", password: "Dogru-Sifre-1" });
    await expect(attempt).rejects.toThrow(ForbiddenError);
    await expect(
      ctx.service.login({ email: "ayse@ogr.gamejam.local", password: "Dogru-Sifre-1" }),
    ).rejects.toThrow(INACTIVE_ACCOUNT);
    expect(ctx.createdSessions).toHaveLength(0);
  });
});

describe("hatalı giriş sınırlaması", () => {
  const email = "ayse@ogr.gamejam.local";

  it(`${MAX_FAILURES_PER_EMAIL} hatalı denemeden sonra doğru şifreyi de reddeder`, async () => {
    const ctx = setup([makeUser()]);
    for (let i = 0; i < MAX_FAILURES_PER_EMAIL; i++) {
      await expect(ctx.service.login({ email, password: "yanlis" })).rejects.toThrow(UnauthorizedError);
    }
    await expect(ctx.service.login({ email, password: "Dogru-Sifre-1" })).rejects.toThrow(RateLimitError);
    expect(ctx.createdSessions).toHaveLength(0);
  });

  it("süre dolunca tekrar giriş yapılabilir", async () => {
    const ctx = setup([makeUser()]);
    for (let i = 0; i < MAX_FAILURES_PER_EMAIL; i++) {
      await ctx.service.login({ email, password: "yanlis" }).catch(() => {});
    }
    ctx.advance(LOGIN_WINDOW_MS + 1);
    const result = await ctx.service.login({ email, password: "Dogru-Sifre-1" });
    expect(result.user.id).toBe("u1");
  });

  it("başarılı girişten önceki hatalar sayılmaz", async () => {
    const ctx = setup([makeUser()]);
    for (let i = 0; i < MAX_FAILURES_PER_EMAIL - 1; i++) {
      await ctx.service.login({ email, password: "yanlis" }).catch(() => {});
    }
    ctx.advance(1000);
    await ctx.service.login({ email, password: "Dogru-Sifre-1" });
    ctx.advance(1000);
    await ctx.service.login({ email, password: "yanlis" }).catch(() => {});
    ctx.advance(1000);
    const result = await ctx.service.login({ email, password: "Dogru-Sifre-1" });
    expect(result.user.id).toBe("u1");
  });

  it("aynı IP'den çok sayıda farklı e-posta denenirse IP'yi engeller", async () => {
    const ctx = setup([makeUser()]);
    const ipAddress = "203.0.113.7";
    for (let i = 0; i < MAX_FAILURES_PER_IP; i++) {
      await ctx.service.login({ email: `kisi${i}@ogr.gamejam.local`, password: "x", ipAddress }).catch(() => {});
    }
    await expect(
      ctx.service.login({ email, password: "Dogru-Sifre-1", ipAddress }),
    ).rejects.toThrow(RateLimitError);
    // Başka bir IP'den aynı hesap etkilenmez.
    const result = await ctx.service.login({ email, password: "Dogru-Sifre-1", ipAddress: "198.51.100.1" });
    expect(result.user.id).toBe("u1");
  });
});

describe("giriş formu doğrulaması", () => {
  it("e-postayı küçük harfe çevirir ve boşlukları siler", () => {
    const parsed = loginSchema.parse({ email: " Ayse@OGR.gamejam.local ", password: "x" });
    expect(parsed.email).toBe("ayse@ogr.gamejam.local");
  });

  it("geçersiz e-postayı ve boş şifreyi reddeder", () => {
    const result = loginSchema.safeParse({ email: "ayse", password: "" });
    expect(result.success).toBe(false);
  });
});

describe("istemci IP adresi", () => {
  it("vekil sunucunun eklediği en sağdaki adresi alır; istemcinin uydurduğu adresler yok sayılır", () => {
    // İstemci "1.2.3.4" yazdı, vekil sunucu gerçek adresi (203.0.113.7) sona ekledi.
    const h = new Headers({ "x-forwarded-for": "1.2.3.4, 203.0.113.7" });
    expect(getClientIp(h)).toBe("203.0.113.7");
    // Her denemede farklı sahte adres yazmak sonucu değiştirmez (IP başına giriş sınırı atlatılamaz).
    expect(getClientIp(new Headers({ "x-forwarded-for": "9.9.9.9, 203.0.113.7" }))).toBe("203.0.113.7");
  });

  it("başlık tek adresse onu, yoksa X-Real-IP'yi alır", () => {
    expect(getClientIp(new Headers({ "x-forwarded-for": "203.0.113.7" }))).toBe("203.0.113.7");
    expect(getClientIp(new Headers({ "x-real-ip": "198.51.100.2" }))).toBe("198.51.100.2");
  });

  it("başlık yoksa null döner", () => {
    expect(getClientIp(new Headers())).toBeNull();
  });
});

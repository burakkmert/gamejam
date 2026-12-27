import { finalizeMail } from "@/lib/mail/compose";
import { describe, expect, it } from "vitest";
import { UnauthorizedError, ValidationError } from "@/lib/errors";
import { hashToken } from "@/lib/auth/tokens";
import type { MailMessage } from "@/lib/mail/mailer";
import {
  createPasswordService,
  INVALID_RESET_LINK,
  MAX_RESET_REQUESTS_PER_HOUR,
  RESET_TOKEN_TTL_MS,
  type PasswordStore,
} from "@/modules/auth/password";
import { passwordResetMail } from "@/modules/auth/password-mails";
import { changePasswordSchema, resetPasswordSchema } from "@/modules/auth/password.schema";

const fakeHash = (password: string) => `h:${password}`;

interface FakeToken {
  id: string;
  userId: string;
  tokenHash: string;
  expiresAt: Date;
  usedAt: Date | null;
  createdAt: Date;
}

function setup() {
  let clock = new Date("2027-03-01T10:00:00Z");
  const users = [
    { id: "u1", email: "ayse@ogr.gamejam.local", name: "Ayşe", passwordHash: fakeHash("Eski-Sifre-1"), isActive: true },
    { id: "u2", email: "pasif@ogr.gamejam.local", name: "Pasif", passwordHash: fakeHash("Pasif-Sifre-1"), isActive: false },
  ];
  const tokens: FakeToken[] = [];
  const mails: MailMessage[] = [];
  const invalidated: { userId: string; except?: string }[] = [];
  const audits: string[] = [];

  const store: PasswordStore = {
    async findUserById(id) {
      return users.find((u) => u.id === id) ?? null;
    },
    async findUserByEmail(email) {
      return users.find((u) => u.email === email) ?? null;
    },
    async setPassword(userId, passwordHash) {
      users.find((u) => u.id === userId)!.passwordHash = passwordHash;
    },
    async countResetTokensSince(userId, since) {
      return tokens.filter((t) => t.userId === userId && t.createdAt > since).length;
    },
    async createResetToken({ userId, tokenHash, expiresAt }) {
      for (const t of tokens) if (t.userId === userId && !t.usedAt) t.usedAt = clock;
      tokens.push({ id: `t${tokens.length + 1}`, userId, tokenHash, expiresAt, usedAt: null, createdAt: clock });
    },
    async findResetToken(tokenHash) {
      const t = tokens.find((x) => x.tokenHash === tokenHash);
      if (!t) return null;
      return { ...t, userActive: users.find((u) => u.id === t.userId)!.isActive };
    },
    async consumeResetToken(tokenId, userId, passwordHash, now) {
      const t = tokens.find((x) => x.id === tokenId);
      if (!t || t.usedAt || t.expiresAt <= now) return false;
      t.usedAt = now;
      users.find((u) => u.id === userId)!.passwordHash = passwordHash;
      return true;
    },
    async audit({ action }) {
      audits.push(action);
    },
  };

  const service = createPasswordService({
    store,
    sessions: {
      async invalidateAllForUser(userId, except) {
        invalidated.push({ userId, except });
      },
    },
    mailer: {
      async send(m) {
        mails.push(m);
      },
    },
    hashPassword: async (p) => fakeHash(p),
    verifyPassword: async (h, p) => h === fakeHash(p),
    appUrl: "http://localhost:3000",
    now: () => clock,
    log: () => {},
  });

  /** Gönderilen son e-postadaki bağlantıdan token'ı çıkarır. */
  const tokenFromLastMail = () => {
    const match = mails.at(-1)?.text.match(/token=([^\s]+)/);
    return decodeURIComponent(match![1]);
  };

  return {
    service,
    users,
    tokens,
    mails,
    invalidated,
    audits,
    tokenFromLastMail,
    advance(ms: number) {
      clock = new Date(clock.getTime() + ms);
    },
  };
}

describe("şifre değiştirme", () => {
  it("doğru mevcut şifreyle değiştirir ve diğer cihazlardaki oturumları kapatır", async () => {
    const ctx = setup();
    await ctx.service.changePassword({
      userId: "u1",
      currentSessionId: "bu-cihaz",
      currentPassword: "Eski-Sifre-1",
      newPassword: "Yeni-Sifre-22",
    });
    expect(ctx.users[0].passwordHash).toBe(fakeHash("Yeni-Sifre-22"));
    expect(ctx.invalidated).toEqual([{ userId: "u1", except: "bu-cihaz" }]);
    expect(ctx.audits).toContain("user.password_changed");
  });

  it("mevcut şifre yanlışsa değiştirmez", async () => {
    const ctx = setup();
    const attempt = ctx.service.changePassword({
      userId: "u1",
      currentSessionId: "s",
      currentPassword: "yanlis",
      newPassword: "Yeni-Sifre-22",
    });
    await expect(attempt).rejects.toThrow(ValidationError);
    expect(ctx.users[0].passwordHash).toBe(fakeHash("Eski-Sifre-1"));
  });

  it("yeni şifre eskisiyle aynı olamaz", async () => {
    const ctx = setup();
    await expect(
      ctx.service.changePassword({
        userId: "u1",
        currentSessionId: "s",
        currentPassword: "Eski-Sifre-1",
        newPassword: "Eski-Sifre-1",
      }),
    ).rejects.toThrow("eskisiyle aynı");
  });

  it("bilinmeyen kullanıcıda 401 verir", async () => {
    const ctx = setup();
    await expect(
      ctx.service.changePassword({ userId: "yok", currentSessionId: "s", currentPassword: "x", newPassword: "y" }),
    ).rejects.toThrow(UnauthorizedError);
  });
});

describe("şifre sıfırlama isteği", () => {
  it("kayıtlı adrese bağlantı gönderir; veritabanında token'ın kendisi değil özeti durur", async () => {
    const ctx = setup();
    await ctx.service.requestReset({ email: " AYSE@ogr.gamejam.local " });
    expect(ctx.mails).toHaveLength(1);
    expect(ctx.mails[0].to).toBe("ayse@ogr.gamejam.local");
    const token = ctx.tokenFromLastMail();
    expect(ctx.tokens[0].tokenHash).toBe(hashToken(token));
    expect(ctx.tokens[0].tokenHash).not.toBe(token);
  });

  it("kayıtlı olmayan ve pasif adreslerde hata vermez ama e-posta da göndermez", async () => {
    const ctx = setup();
    await expect(ctx.service.requestReset({ email: "yok@ogr.gamejam.local" })).resolves.toBeUndefined();
    await expect(ctx.service.requestReset({ email: "pasif@ogr.gamejam.local" })).resolves.toBeUndefined();
    expect(ctx.mails).toHaveLength(0);
  });

  it(`bir saatte en fazla ${MAX_RESET_REQUESTS_PER_HOUR} e-posta gönderir`, async () => {
    const ctx = setup();
    for (let i = 0; i < MAX_RESET_REQUESTS_PER_HOUR + 2; i++) {
      await ctx.service.requestReset({ email: "ayse@ogr.gamejam.local" });
    }
    expect(ctx.mails).toHaveLength(MAX_RESET_REQUESTS_PER_HOUR);
  });
});

describe("şifre sıfırlama", () => {
  it("bağlantıyla yeni şifre belirler ve tüm oturumları kapatır", async () => {
    const ctx = setup();
    await ctx.service.requestReset({ email: "ayse@ogr.gamejam.local" });
    await ctx.service.resetPassword({ token: ctx.tokenFromLastMail(), newPassword: "Yeni-Sifre-22" });
    expect(ctx.users[0].passwordHash).toBe(fakeHash("Yeni-Sifre-22"));
    expect(ctx.invalidated).toEqual([{ userId: "u1", except: undefined }]);
  });

  it("aynı bağlantı ikinci kez kullanılamaz (geçici kimlik bilgisi yeniden kullanılamaz)", async () => {
    const ctx = setup();
    await ctx.service.requestReset({ email: "ayse@ogr.gamejam.local" });
    const token = ctx.tokenFromLastMail();
    await ctx.service.resetPassword({ token, newPassword: "Yeni-Sifre-22" });
    await expect(ctx.service.resetPassword({ token, newPassword: "Baska-Sifre-33" })).rejects.toThrow(
      INVALID_RESET_LINK,
    );
    expect(ctx.users[0].passwordHash).toBe(fakeHash("Yeni-Sifre-22"));
  });

  it("süresi dolan bağlantıyı reddeder", async () => {
    const ctx = setup();
    await ctx.service.requestReset({ email: "ayse@ogr.gamejam.local" });
    ctx.advance(RESET_TOKEN_TTL_MS + 1);
    await expect(
      ctx.service.resetPassword({ token: ctx.tokenFromLastMail(), newPassword: "Yeni-Sifre-22" }),
    ).rejects.toThrow(INVALID_RESET_LINK);
  });

  it("yeni bağlantı istenince eski bağlantı geçersiz olur", async () => {
    const ctx = setup();
    await ctx.service.requestReset({ email: "ayse@ogr.gamejam.local" });
    const oldToken = ctx.tokenFromLastMail();
    await ctx.service.requestReset({ email: "ayse@ogr.gamejam.local" });
    const newToken = ctx.tokenFromLastMail();
    await expect(ctx.service.resetPassword({ token: oldToken, newPassword: "Yeni-Sifre-22" })).rejects.toThrow(
      INVALID_RESET_LINK,
    );
    await expect(ctx.service.resetPassword({ token: newToken, newPassword: "Yeni-Sifre-22" })).resolves.toBeUndefined();
  });

  it("uydurma token'ı reddeder", async () => {
    const ctx = setup();
    await expect(ctx.service.resetPassword({ token: "uydurma", newPassword: "Yeni-Sifre-22" })).rejects.toThrow(
      INVALID_RESET_LINK,
    );
  });
});

describe("şifre kuralları", () => {
  it("kısa, harfsiz ya da rakamsız şifreyi reddeder", () => {
    for (const weak of ["Kisa-1", "1234567890123", "SadeceHarfler"]) {
      const result = changePasswordSchema.safeParse({
        currentPassword: "x",
        newPassword: weak,
        confirmPassword: weak,
      });
      expect(result.success, weak).toBe(false);
    }
  });

  it("tekrar alanı eşleşmezse reddeder", () => {
    const result = resetPasswordSchema.safeParse({
      token: "t",
      newPassword: "Yeni-Sifre-22",
      confirmPassword: "Yeni-Sifre-23",
    });
    expect(result.success).toBe(false);
  });

  it("Türkçe harfleri harf olarak kabul eder", () => {
    const result = resetPasswordSchema.safeParse({
      token: "t",
      newPassword: "çğıöşü-12345",
      confirmPassword: "çğıöşü-12345",
    });
    expect(result.success).toBe(true);
  });
});

describe("sıfırlama e-postası", () => {
  it("kullanıcı adını HTML olarak yorumlanmayacak şekilde yazar", () => {
    const mail = passwordResetMail({
      to: "a@b.c",
      name: "<script>alert(1)</script>",
      link: "http://localhost:3000/sifre-sifirla?token=abc",
      validMinutes: 60,
    });
    const { html } = finalizeMail(mail, "http://localhost:3000");
    expect(html).not.toContain("<script>");
    expect(html).toContain("&lt;script&gt;");
  });
});

// Davetle hesap açma: gerçek veritabanında hesap, rol, e-posta kuyruğu, tek kullanımlık bağlantı,
// yetki, var olan e-posta, yeniden gönderim ve saatlik sınır.

import { afterAll, expect, it } from "vitest";
import type { QueueStore } from "@/lib/mail/queue-core";
import { cleanup, event, member, tag, user } from "./acceptance/fixtures";
import { cleanupUsers, db, describeDb } from "./helpers";

const invitedEmails: string[] = [];
const PASSWORD = "Davet-Sifre-2027";

afterAll(async () => {
  const prisma = await db();
  const invited = await prisma.user.findMany({ where: { email: { in: invitedEmails } }, select: { id: true } });
  await prisma.emailMessage.deleteMany({ where: { to: { in: invitedEmails } } });
  await prisma.loginAttempt.deleteMany({ where: { email: { in: invitedEmails } } });
  await cleanup();
  await cleanupUsers(invited.map((u) => u.id));
});

function newEmail() {
  const email = `davet-${tag()}@int.gamejam.local`;
  invitedEmails.push(email);
  return email;
}

/** Kuyruktan yalnızca bu adrese giden e-postaları gönderir (sahte SMTP) ve giden metinleri döndürür. */
async function deliver(email: string): Promise<string[]> {
  const { prismaQueueStore } = await import("@/lib/mail/queue");
  const { processEmailQueue } = await import("@/lib/mail/queue-core");
  const store: QueueStore = {
    ...prismaQueueStore,
    findDue: async (now) => (await prismaQueueStore.findDue(now, 500)).filter((r) => r.to === email),
  };
  const sent: string[] = [];
  await processEmailQueue({ send: async (m) => void sent.push(m.text) }, store);
  return sent;
}

function tokenFrom(text: string): string {
  const match = /\/hesap-ac\?token=([^\s]+)/.exec(text);
  if (!match) throw new Error("E-postada davet bağlantısı yok");
  return decodeURIComponent(match[1]);
}

async function admin() {
  const a = await user({ isSystemAdmin: true });
  return { userId: a.id, isSystemAdmin: true };
}

describeDb("davetle hesap açma (veritabanı)", () => {
  it("hesap şifresiz açılır; rol, e-posta kaydı ve işlem kayıtları birlikte yazılır; bağlantı saklanmaz", async () => {
    const { inviteUser } = await import("@/modules/accounts/invite");
    const prisma = await db();
    const ev = await event();
    const actor = await admin();
    const email = newEmail();

    const { userId } = await inviteUser(actor, { name: "Jüri Üyesi", email, assignment: { eventId: ev.id, role: "JURY" } });

    const created = await prisma.user.findUniqueOrThrow({ where: { id: userId } });
    expect(created).toMatchObject({ email, name: "Jüri Üyesi", passwordHash: null, emailVerifiedAt: null, isSystemAdmin: false, isActive: true });
    expect(await prisma.eventRoleAssignment.findMany({ where: { userId }, select: { eventId: true, role: true, createdById: true } })).toEqual([
      { eventId: ev.id, role: "JURY", createdById: actor.userId },
    ]);
    const mails = await prisma.emailMessage.findMany({ where: { to: email } });
    expect(mails).toHaveLength(1);
    expect(mails[0]).toMatchObject({ kind: "account.invite", status: "PENDING", eventId: ev.id });
    expect(mails[0].text).toContain("{{DAVET_BAGLANTISI}}");
    expect(mails[0].text).not.toContain("token=");
    // Token gönderim anında üretilir: e-posta gitmeden hiçbir bağlantı yoktur.
    expect(await prisma.authToken.count({ where: { userId } })).toBe(0);
    const actions = await prisma.auditLog.findMany({ where: { actorId: actor.userId }, select: { action: true } });
    expect(actions.map((a) => a.action).sort()).toEqual(["event.role_assigned", "user.invited"]);
  });

  it("davetten girişe: bağlantıda şifre belirlenir, e-posta doğrulanmış sayılır; bağlantı ikinci kez çalışmaz", async () => {
    const { inviteUser, acceptInvite, inviteLinkIsUsable } = await import("@/modules/accounts/invite");
    const { loginService } = await import("@/modules/auth/login-store");
    const { hashToken } = await import("@/lib/auth/tokens");
    const prisma = await db();
    const email = newEmail();
    const { userId } = await inviteUser(await admin(), { name: "Eğitmen Kişi", email, assignment: null });

    // Şifre belirlenmeden giriş yapılamaz.
    await expect(loginService.login({ email, password: PASSWORD })).rejects.toThrow(/E-posta veya şifre hatalı/);

    const [text] = await deliver(email);
    const token = tokenFrom(text);
    const tokens = await prisma.authToken.findMany({ where: { userId } });
    expect(tokens).toHaveLength(1);
    expect(tokens[0]).toMatchObject({ type: "ACTIVATION", tokenHash: hashToken(token), usedAt: null });
    // Yalnızca özet saklanır: token ne token tablosunda ne de e-posta kaydında geçer.
    expect(await prisma.authToken.count({ where: { tokenHash: token } })).toBe(0);
    expect(await prisma.emailMessage.count({ where: { to: email, text: { contains: token } } })).toBe(0);
    const hours = (tokens[0].expiresAt.getTime() - Date.now()) / 3_600_000;
    expect(hours).toBeGreaterThan(71.9);
    expect(hours).toBeLessThanOrEqual(72);
    expect(await inviteLinkIsUsable(token)).toBe(true);

    await acceptInvite({ token, newPassword: PASSWORD });

    const activated = await prisma.user.findUniqueOrThrow({ where: { id: userId } });
    expect(activated.passwordHash).not.toBeNull();
    expect(activated.emailVerifiedAt).not.toBeNull();
    await expect(loginService.login({ email, password: PASSWORD })).resolves.toMatchObject({ user: { id: userId } });
    expect(await prisma.auditLog.count({ where: { entityId: userId, action: "user.invite_accepted", actorId: userId } })).toBe(1);

    // Kullanılmış bağlantı.
    expect(await inviteLinkIsUsable(token)).toBe(false);
    await expect(acceptInvite({ token, newPassword: "Baska-Sifre-2027" })).rejects.toThrow(/geçersiz/);
    await prisma.session.deleteMany({ where: { userId } });
  });

  it("süresi dolmuş bağlantı kabul edilmez; hesap şifresiz kalır", async () => {
    const { inviteUser, acceptInvite, inviteLinkIsUsable } = await import("@/modules/accounts/invite");
    const prisma = await db();
    const email = newEmail();
    const { userId } = await inviteUser(await admin(), { name: "Süresi Dolan", email, assignment: null });
    const token = tokenFrom((await deliver(email))[0]);
    await prisma.authToken.updateMany({ where: { userId }, data: { expiresAt: new Date(Date.now() - 1000) } });

    expect(await inviteLinkIsUsable(token)).toBe(false);
    await expect(acceptInvite({ token, newPassword: PASSWORD })).rejects.toThrow(/süresi dolmuş/);
    expect((await prisma.user.findUniqueOrThrow({ where: { id: userId } })).passwordHash).toBeNull();
  });

  it("yeniden gönderim eski bağlantıyı hemen geçersiz kılar; saatte en fazla 3 davet gider", async () => {
    const { inviteUser, resendInviteAsAdmin, acceptInvite, inviteLinkIsUsable } = await import("@/modules/accounts/invite");
    const prisma = await db();
    const actor = await admin();
    const email = newEmail();
    const { userId } = await inviteUser(actor, { name: "Yeniden Gönderilen", email, assignment: null });
    const first = tokenFrom((await deliver(email))[0]);

    await resendInviteAsAdmin(actor, userId);
    expect(await inviteLinkIsUsable(first)).toBe(false);
    const second = tokenFrom((await deliver(email))[0]);
    expect(second).not.toBe(first);
    expect(await inviteLinkIsUsable(second)).toBe(true);

    await resendInviteAsAdmin(actor, userId); // 3. davet
    await expect(resendInviteAsAdmin(actor, userId)).rejects.toThrow(/çok fazla davet/);
    expect(await prisma.emailMessage.count({ where: { to: email, kind: "account.invite" } })).toBe(3);
    expect(await prisma.auditLog.count({ where: { entityId: userId, action: "user.invite_resent" } })).toBe(2);

    const third = tokenFrom((await deliver(email))[0]);
    await expect(acceptInvite({ token: second, newPassword: PASSWORD })).rejects.toThrow(/geçersiz/);
    await acceptInvite({ token: third, newPassword: PASSWORD });
    // Hesap açıldıktan sonra yeniden gönderilecek davet yoktur.
    await expect(resendInviteAsAdmin(actor, userId)).rejects.toThrow(/bekleyen daveti yok/);
  });

  it("etkinlik Roller sayfası: organizatör hesabı olmayan kişiyi davet eder ama sistem yöneticisi oluşturamaz", async () => {
    const { assignRoleOrInvite } = await import("@/modules/accounts/invite");
    const prisma = await db();
    const ev = await event();
    const { actor } = await member(ev.id, "ORGANIZER");
    const email = newEmail();

    // Hesap yoksa ad soyad gerekir.
    await expect(assignRoleOrInvite(actor, { email, role: "INSTRUCTOR", name: "" })).rejects.toMatchObject({ fieldErrors: { name: expect.any(Array) } });
    expect(await prisma.user.count({ where: { email } })).toBe(0);

    expect(await assignRoleOrInvite(actor, { email, role: "INSTRUCTOR", name: "Yeni Eğitmen" })).toBe("invited");
    const created = await prisma.user.findUniqueOrThrow({ where: { email }, include: { roleAssignments: true } });
    expect(created.isSystemAdmin).toBe(false);
    expect(created.passwordHash).toBeNull();
    expect(created.roleAssignments.map((r) => [r.eventId, r.role])).toEqual([[ev.id, "INSTRUCTOR"]]);

    // Yalnızca elle atanabilen roller.
    await expect(assignRoleOrInvite(actor, { email: newEmail(), role: "PARTICIPANT", name: "Katılımcı Değil" })).rejects.toThrow(/verilemez/);
  });

  it("yetkisiz denemeler reddedilir ve hiçbir kayıt oluşmaz", async () => {
    const { inviteUser, assignRoleOrInvite, resendInviteAsAdmin, resendInviteForEvent } = await import("@/modules/accounts/invite");
    const prisma = await db();
    const ev = await event();
    const other = await event();
    const plain = await user();
    const email = newEmail();

    await expect(inviteUser({ userId: plain.id, isSystemAdmin: false }, { name: "Yetkisiz Davet", email, assignment: null })).rejects.toThrow(/yetkiniz yok/);
    for (const r of ["JURY", "INSTRUCTOR", "PARTICIPANT"] as const) {
      const { actor } = await member(ev.id, r);
      await expect(assignRoleOrInvite(actor, { email, role: "JURY", name: "Yetkisiz Davet" })).rejects.toThrow(/yetkiniz yok/);
    }
    expect(await prisma.user.count({ where: { email } })).toBe(0);
    expect(await prisma.emailMessage.count({ where: { to: email } })).toBe(0);

    // Organizatör başka etkinlikteki kişinin davetini yeniden gönderemez; sistem işlemini de yapamaz.
    const pending = await inviteUser(await admin(), { name: "Başka Etkinlik", email: newEmail(), assignment: { eventId: other.id, role: "JURY" } });
    const { actor: organizer } = await member(ev.id, "ORGANIZER");
    await expect(resendInviteForEvent(organizer, pending.userId)).rejects.toThrow(/bulunamadı/);
    await expect(resendInviteAsAdmin({ userId: organizer.userId, isSystemAdmin: false }, pending.userId)).rejects.toThrow(/yetkiniz yok/);
  });

  it("var olan e-posta: Kullanıcılar sayfasında reddedilir, Roller sayfasında yalnızca rol atanır", async () => {
    const { inviteUser, assignRoleOrInvite } = await import("@/modules/accounts/invite");
    const prisma = await db();
    const ev = await event();
    const existing = await user();
    const { actor } = await member(ev.id, "ORGANIZER");

    await expect(inviteUser(await admin(), { name: "Aynı Adres", email: existing.email, assignment: null })).rejects.toThrow(/zaten bir hesap var/);

    expect(await assignRoleOrInvite(actor, { email: existing.email, role: "JURY", name: "Yok Sayılan Ad" })).toBe("assigned");
    const after = await prisma.user.findUniqueOrThrow({ where: { id: existing.id }, include: { roleAssignments: true } });
    expect(after.name).toBe(existing.name);
    expect(after.roleAssignments.map((r) => r.role)).toEqual(["JURY"]);
    expect(await prisma.emailMessage.count({ where: { to: existing.email } })).toBe(0);
    expect(await prisma.authToken.count({ where: { userId: existing.id } })).toBe(0);
  });
});

/** Sıfırlama bağlantısı: e-posta gönderilmeden, bilinen bir token'ın özetiyle (requestReset'in yazdığı kayıtla aynı). */
async function resetToken(userId: string): Promise<string> {
  const { generateToken, hashToken } = await import("@/lib/auth/tokens");
  const prisma = await db();
  const token = generateToken();
  await prisma.authToken.create({ data: { userId, type: "PASSWORD_RESET", tokenHash: hashToken(token), expiresAt: new Date(Date.now() + 3_600_000) } });
  return token;
}

describeDb("davet bekleyen hesapta şifre sıfırlama (veritabanı)", () => {
  it("sıfırlamayla şifre belirlenince e-posta doğrulanır, davet bağlantıları geçersiz olur, kuyruktaki davet yeni bağlantı üretmez", async () => {
    const { inviteUser, inviteLinkIsUsable, acceptInvite } = await import("@/modules/accounts/invite");
    const { inviteMail } = await import("@/modules/accounts/invite-rules");
    const { emailData } = await import("@/lib/mail/queue");
    const { passwordService } = await import("@/modules/auth/password-store");
    const { loginService } = await import("@/modules/auth/login-store");
    const { listUsers } = await import("@/modules/accounts/profile");
    const prisma = await db();
    const email = newEmail();
    const { userId } = await inviteUser(await admin(), { name: "Sıfırlayan Davetli", email, assignment: null });
    const inviteToken = tokenFrom((await deliver(email))[0]);
    // Kuyrukta henüz gönderilmemiş ikinci bir davet e-postası (ör. yeniden gönderim sırada beklerken).
    const queued = await prisma.emailMessage.create({ data: emailData(inviteMail({ to: email, name: "Sıfırlayan Davetli", appUrl: "http://localhost:3000" })) });
    expect((await listUsers({ q: email, status: "all", page: 1 })).rows[0].invitePending).toBe(true);

    await passwordService.resetPassword({ token: await resetToken(userId), newPassword: PASSWORD });

    const after = await prisma.user.findUniqueOrThrow({ where: { id: userId } });
    expect(after.passwordHash).not.toBeNull();
    expect(after.emailVerifiedAt).not.toBeNull();
    expect(await prisma.authToken.count({ where: { userId, type: "ACTIVATION", usedAt: null } })).toBe(0);
    expect(await inviteLinkIsUsable(inviteToken)).toBe(false);
    await expect(acceptInvite({ token: inviteToken, newPassword: "Baska-Sifre-2027" })).rejects.toThrow(/geçersiz/);
    expect((await listUsers({ q: email, status: "all", page: 1 })).rows[0].invitePending).toBe(false);
    await expect(loginService.login({ email, password: PASSWORD })).resolves.toMatchObject({ user: { id: userId } });

    // Kuyruktaki davet artık gönderilmez ve yeni bağlantı üretmez.
    const activationsBefore = await prisma.authToken.count({ where: { userId, type: "ACTIVATION" } });
    expect(await deliver(email)).toEqual([]);
    expect(await prisma.authToken.count({ where: { userId, type: "ACTIVATION" } })).toBe(activationsBefore);
    expect((await prisma.emailMessage.findUniqueOrThrow({ where: { id: queued.id } })).status).toBe("FAILED");
    await prisma.session.deleteMany({ where: { userId } });
  });

  it("davet beklemeyen hesapta sıfırlama eskisi gibi: e-posta doğrulama durumu ve diğer bağlantılar değişmez", async () => {
    const { passwordService } = await import("@/modules/auth/password-store");
    const { hashPassword, verifyPassword } = await import("@/lib/auth/password");
    const { hashToken } = await import("@/lib/auth/tokens");
    const prisma = await db();
    const unverified = await user();
    const verifiedAt = new Date("2026-01-02T03:04:05Z");
    const verified = await user();
    await prisma.user.update({ where: { id: unverified.id }, data: { passwordHash: await hashPassword("Eski-Sifre-2027") } });
    await prisma.user.update({ where: { id: verified.id }, data: { passwordHash: await hashPassword("Eski-Sifre-2027"), emailVerifiedAt: verifiedAt } });
    // Şifresi olan hesapta kalmış (kullanılmamış) bir ACTIVATION kaydı sıfırlamadan etkilenmez.
    const stray = await prisma.authToken.create({
      data: { userId: unverified.id, type: "ACTIVATION", tokenHash: hashToken(`stray-${unverified.id}`), expiresAt: new Date(Date.now() + 3_600_000) },
    });
    await prisma.session.create({ data: { id: `s-${unverified.id}`, userId: unverified.id, expiresAt: new Date(Date.now() + 3_600_000) } });

    await passwordService.resetPassword({ token: await resetToken(unverified.id), newPassword: PASSWORD });
    await passwordService.resetPassword({ token: await resetToken(verified.id), newPassword: PASSWORD });

    const a = await prisma.user.findUniqueOrThrow({ where: { id: unverified.id } });
    expect(await verifyPassword(a.passwordHash!, PASSWORD)).toBe(true);
    expect(a.emailVerifiedAt).toBeNull();
    expect((await prisma.authToken.findUniqueOrThrow({ where: { id: stray.id } })).usedAt).toBeNull();
    expect(await prisma.session.count({ where: { userId: unverified.id } })).toBe(0);
    expect(await prisma.authToken.count({ where: { userId: unverified.id, type: "PASSWORD_RESET", usedAt: null } })).toBe(0);
    expect((await prisma.user.findUniqueOrThrow({ where: { id: verified.id } })).emailVerifiedAt).toEqual(verifiedAt);
  });
});

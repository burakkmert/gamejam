// Ekip kaydı ve rol istekleri: gerçek veritabanında hesap, istek, onay/ret, yetki, hız sınırı ve başvuru kuralı.

import { afterAll, expect, it } from "vitest";
import type { AuthUser } from "@/lib/auth/session";
import { actorFor, cleanup, event, member, tag, user } from "./acceptance/fixtures";
import { cleanupUsers, db, describeDb } from "./helpers";

const emails: string[] = [];
const ips: string[] = [];
const PASSWORD = "Ekip-Sifre-2027";
const APP = "http://localhost:3000";

afterAll(async () => {
  const prisma = await db();
  const users = await prisma.user.findMany({ where: { email: { in: emails } }, select: { id: true } });
  await prisma.emailMessage.deleteMany({ where: { to: { in: emails } } });
  await prisma.rateLimitHit.deleteMany({ where: { key: { in: ips.map((ip) => `register:ip:${ip}`) } } });
  await cleanup();
  await cleanupUsers(users.map((u) => u.id));
});

function newEmail(domain = "ornek-kurum.com") {
  const email = `ekip-${tag()}@${domain}`;
  emails.push(email);
  return email;
}

function newIp() {
  const ip = `198.51.100.${Math.floor(Math.random() * 250) + 1}-${tag()}`;
  ips.push(ip);
  return ip;
}

async function register(eventId: string, role: "ORGANIZER" | "INSTRUCTOR" | "ASSISTANT_INSTRUCTOR" | "JURY", email = newEmail()) {
  const { registerStaff } = await import("@/modules/accounts/register");
  const { userId, requestId } = await registerStaff(
    { name: "Ekip Üyesi", email, newPassword: PASSWORD, confirmPassword: PASSWORD, role, eventId },
    APP,
    newIp(),
  );
  return { userId, requestId, email };
}

async function verify(userId: string) {
  const prisma = await db();
  await prisma.user.update({ where: { id: userId }, data: { emailVerifiedAt: new Date() } });
}

async function admin() {
  const a = await user({ isSystemAdmin: true });
  return { userId: a.id, isSystemAdmin: true };
}

describeDb("ekip kaydı ve rol istekleri (veritabanı)", () => {
  it("hesap açılır, doğrulama e-postası gider, istek 'onay bekliyor' kaydedilir; hiçbir rol verilmez", async () => {
    const prisma = await db();
    const ev = await event();
    const { userId, requestId, email } = await register(ev.id, "ORGANIZER");

    const account = await prisma.user.findUniqueOrThrow({ where: { id: userId } });
    expect(account).toMatchObject({ email, isSystemAdmin: false, isActive: true, emailVerifiedAt: null });
    expect(account.passwordHash).not.toBeNull();
    expect(await prisma.roleRequest.findUniqueOrThrow({ where: { id: requestId } })).toMatchObject({ userId, eventId: ev.id, role: "ORGANIZER", status: "PENDING" });
    // İstenen rol, organizatör bile olsa, onaylanana kadar hiçbir yetki vermez.
    expect(await prisma.eventRoleAssignment.count({ where: { userId } })).toBe(0);
    const { can } = await import("@/lib/authz/permissions");
    const pendingActor = await actorFor(ev.id, userId);
    expect(pendingActor.roles).toEqual([]);
    expect(can(pendingActor, "event.view")).toBe(false);
    expect(can(pendingActor, "event.roles.assign")).toBe(false);
    expect(await prisma.authToken.count({ where: { userId, type: "EMAIL_VERIFY", usedAt: null } })).toBe(1);
    expect(await prisma.emailMessage.count({ where: { to: email, kind: "account.verify" } })).toBe(1);
    expect((await prisma.auditLog.findMany({ where: { actorId: userId }, select: { action: true } })).map((a) => a.action)).toEqual(["role_request.created"]);
  });

  it("yalnızca yayındaki etkinlik seçilebilir; var olan e-posta reddedilir", async () => {
    const draft = await event({ status: "DRAFT" });
    const archived = await event({ status: "ARCHIVED" });
    await expect(register(draft.id, "JURY")).rejects.toThrow(/Yayındaki bir etkinlik/);
    await expect(register(archived.id, "JURY")).rejects.toThrow(/Yayındaki bir etkinlik/);
    await expect(register("olmayan-etkinlik", "JURY")).rejects.toThrow(/Yayındaki bir etkinlik/);

    const ev = await event();
    const { email } = await register(ev.id, "JURY");
    await expect(register(ev.id, "INSTRUCTOR", email)).rejects.toThrow(/zaten bir hesap var/);
    const existing = await user();
    await expect(register(ev.id, "INSTRUCTOR", existing.email)).rejects.toThrow(/zaten bir hesap var/);
  });

  it("kayıtta IP başına saatlik sınır var; öğrenci ve ekip kaydı aynı sayaçtan düşer", async () => {
    const { registerStaff, registerStudent } = await import("@/modules/accounts/register");
    const { RateLimitError } = await import("@/lib/errors");
    const draft = await event({ status: "DRAFT" });
    const ip = newIp();
    const staff = { name: "Ekip Üyesi", newPassword: PASSWORD, confirmPassword: PASSWORD, role: "JURY" as const };
    for (let i = 0; i < 3; i++) {
      await expect(registerStaff({ ...staff, email: newEmail(), eventId: draft.id }, APP, ip)).rejects.toThrow(/Yayındaki/);
    }
    for (let i = 0; i < 2; i++) {
      await expect(registerStudent({ name: "Öğrenci", email: newEmail(), newPassword: PASSWORD, confirmPassword: PASSWORD }, APP, ip)).rejects.toThrow(/öğrenci e-posta/);
    }
    const ev = await event();
    await expect(registerStaff({ ...staff, email: newEmail(), eventId: ev.id }, APP, ip)).rejects.toBeInstanceOf(RateLimitError);
    // Başka adresten kayıt sürer.
    await expect(registerStaff({ ...staff, email: newEmail(), eventId: ev.id }, APP, newIp())).resolves.toMatchObject({ userId: expect.any(String) });
  });

  it("e-postası doğrulanmamış istek onaylanamaz; doğrulanınca organizatör onaylar: rol, işlem kaydı ve e-posta birlikte", async () => {
    const { decideRoleRequestForEvent } = await import("@/modules/accounts/role-requests");
    const prisma = await db();
    const ev = await event();
    const organizer = await member(ev.id, "ORGANIZER");
    const { userId, requestId, email } = await register(ev.id, "INSTRUCTOR");

    await expect(decideRoleRequestForEvent(organizer.actor, requestId, "approve", APP)).rejects.toThrow(/doğrulanmadan/);
    expect(await prisma.eventRoleAssignment.count({ where: { userId } })).toBe(0);
    expect((await prisma.roleRequest.findUniqueOrThrow({ where: { id: requestId } })).status).toBe("PENDING");

    await verify(userId);
    await expect(decideRoleRequestForEvent(organizer.actor, requestId, "approve", APP)).resolves.toMatchObject({ approved: true, userId });

    expect(await prisma.eventRoleAssignment.findMany({ where: { userId }, select: { eventId: true, role: true, createdById: true } })).toEqual([
      { eventId: ev.id, role: "INSTRUCTOR", createdById: organizer.user.id },
    ]);
    expect(await prisma.roleRequest.findUniqueOrThrow({ where: { id: requestId } })).toMatchObject({ status: "APPROVED", decidedById: organizer.user.id });
    const audits = await prisma.auditLog.findMany({ where: { actorId: organizer.user.id }, select: { action: true } });
    expect(audits.map((a) => a.action).sort()).toEqual(["event.role_assigned", "role_request.approved"]);
    const mail = await prisma.emailMessage.findFirstOrThrow({ where: { to: email, kind: "account.role_request" } });
    expect(mail.subject).toBe("Rol isteğiniz onaylandı");

    // Onaylanınca gerçek yetki gelir; aynı istek ikinci kez karara bağlanamaz.
    const { can } = await import("@/lib/authz/permissions");
    expect(can(await actorFor(ev.id, userId), "support.handle")).toBe(true);
    await expect(decideRoleRequestForEvent(organizer.actor, requestId, "approve", APP)).rejects.toThrow(/zaten sonuçlanmış/);
    await expect(decideRoleRequestForEvent(organizer.actor, requestId, "reject", APP)).rejects.toThrow(/zaten sonuçlanmış/);
  });

  it("ret: rol verilmez, kişiye e-posta gider", async () => {
    const { decideRoleRequestAsAdmin } = await import("@/modules/accounts/role-requests");
    const prisma = await db();
    const ev = await event();
    const { userId, requestId, email } = await register(ev.id, "JURY");
    const a = await admin();
    await decideRoleRequestAsAdmin(a, requestId, "reject", APP);
    expect((await prisma.roleRequest.findUniqueOrThrow({ where: { id: requestId } })).status).toBe("REJECTED");
    expect(await prisma.eventRoleAssignment.count({ where: { userId } })).toBe(0);
    expect((await prisma.emailMessage.findFirstOrThrow({ where: { to: email, kind: "account.role_request" } })).subject).toBe("Rol isteğiniz hakkında");
    expect((await prisma.auditLog.findMany({ where: { actorId: a.userId }, select: { action: true } })).map((x) => x.action)).toEqual(["role_request.rejected"]);
  });

  it("organizatör rolü isteğini yalnızca sistem yöneticisi onaylar", async () => {
    const { decideRoleRequestAsAdmin, decideRoleRequestForEvent } = await import("@/modules/accounts/role-requests");
    const { ForbiddenError } = await import("@/lib/errors");
    const prisma = await db();
    const ev = await event();
    const organizer = await member(ev.id, "ORGANIZER");
    const { userId, requestId } = await register(ev.id, "ORGANIZER");
    await verify(userId);

    await expect(decideRoleRequestForEvent(organizer.actor, requestId, "approve", APP)).rejects.toBeInstanceOf(ForbiddenError);
    await expect(decideRoleRequestForEvent(organizer.actor, requestId, "reject", APP)).rejects.toBeInstanceOf(ForbiddenError);
    expect(await prisma.eventRoleAssignment.count({ where: { userId } })).toBe(0);

    await decideRoleRequestAsAdmin(await admin(), requestId, "approve", APP);
    expect(await prisma.eventRoleAssignment.findMany({ where: { userId }, select: { role: true } })).toEqual([{ role: "ORGANIZER" }]);
    expect((await prisma.user.findUniqueOrThrow({ where: { id: userId } })).isSystemAdmin).toBe(false);
  });

  it("yetkisiz denemeler: başka etkinliğin organizatörü, eğitmen, jüri ve yönetici olmayan reddedilir", async () => {
    const { decideRoleRequestAsAdmin, decideRoleRequestForEvent, listPendingRoleRequests, listEventRoleRequests } = await import("@/modules/accounts/role-requests");
    const { ForbiddenError, NotFoundError } = await import("@/lib/errors");
    const prisma = await db();
    const ev = await event();
    const other = await event();
    const { userId, requestId } = await register(ev.id, "JURY");
    await verify(userId);

    const otherOrganizer = await member(other.id, "ORGANIZER");
    await expect(decideRoleRequestForEvent(otherOrganizer.actor, requestId, "approve", APP)).rejects.toBeInstanceOf(NotFoundError);
    for (const r of ["INSTRUCTOR", "ASSISTANT_INSTRUCTOR", "JURY", "PARTICIPANT"] as const) {
      const m = await member(ev.id, r);
      await expect(decideRoleRequestForEvent(m.actor, requestId, "approve", APP)).rejects.toBeInstanceOf(ForbiddenError);
      await expect(listEventRoleRequests(m.actor)).rejects.toBeInstanceOf(ForbiddenError);
    }
    const plain = await user();
    await expect(decideRoleRequestAsAdmin({ userId: plain.id, isSystemAdmin: false }, requestId, "approve", APP)).rejects.toBeInstanceOf(ForbiddenError);
    await expect(listPendingRoleRequests({ userId: plain.id, isSystemAdmin: false })).rejects.toBeInstanceOf(ForbiddenError);
    // Kişi kendi isteğini onaylayamaz.
    await expect(decideRoleRequestAsAdmin({ userId, isSystemAdmin: false }, requestId, "approve", APP)).rejects.toBeInstanceOf(ForbiddenError);

    expect(await prisma.eventRoleAssignment.count({ where: { userId } })).toBe(0);
    expect((await prisma.roleRequest.findUniqueOrThrow({ where: { id: requestId } })).status).toBe("PENDING");
    expect((await listPendingRoleRequests(await admin())).map((r) => r.id)).toContain(requestId);
  });

  it("aynı anda iki onay: yalnızca biri geçer, tek rol ataması olur", async () => {
    const { decideRoleRequestAsAdmin } = await import("@/modules/accounts/role-requests");
    const prisma = await db();
    const ev = await event();
    const { userId, requestId } = await register(ev.id, "JURY");
    await verify(userId);
    const [a, b] = [await admin(), await admin()];
    const results = await Promise.allSettled([
      decideRoleRequestAsAdmin(a, requestId, "approve", APP),
      decideRoleRequestAsAdmin(b, requestId, "reject", APP),
    ]);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    const status = (await prisma.roleRequest.findUniqueOrThrow({ where: { id: requestId } })).status;
    expect(await prisma.eventRoleAssignment.count({ where: { userId } })).toBe(status === "APPROVED" ? 1 : 0);
  });

  it("onaylı ekip üyesi öğrenci e-postası olmadan etkinliğe başvuramaz (başvuru kuralı aynı)", async () => {
    const { decideRoleRequestAsAdmin } = await import("@/modules/accounts/role-requests");
    const { loadApplyContext } = await import("@/modules/applications/service");
    const ev = await event();
    const { userId, requestId, email } = await register(ev.id, "JURY");
    await verify(userId);
    await decideRoleRequestAsAdmin(await admin(), requestId, "approve", APP);
    const authUser = { id: userId, email, name: "Ekip Üyesi", isSystemAdmin: false, mustChangePassword: false } as AuthUser;
    const ctx = await loadApplyContext(ev.id, authUser);
    expect(ctx.blocker).toMatch(/int\.gamejam\.local/);
  });

  it("davetle hesap açma bozulmaz: bekleyen istekli e-postaya davet gönderilemez, var olan hesaba rol atanır", async () => {
    const { inviteUser, assignRoleOrInvite } = await import("@/modules/accounts/invite");
    const prisma = await db();
    const ev = await event();
    const organizer = await member(ev.id, "ORGANIZER");
    const { userId, email } = await register(ev.id, "JURY");
    await expect(inviteUser(await admin(), { name: "X Y", email, assignment: null })).rejects.toThrow(/zaten bir hesap var/);
    await expect(assignRoleOrInvite(organizer.actor, { email, role: "INSTRUCTOR", name: "" })).resolves.toBe("assigned");
    expect(await prisma.eventRoleAssignment.findMany({ where: { userId }, select: { role: true } })).toEqual([{ role: "INSTRUCTOR" }]);
    const invited = newEmail("int.gamejam.local");
    await expect(assignRoleOrInvite(organizer.actor, { email: invited, role: "JURY", name: "Davetli Jüri" })).resolves.toBe("invited");
  });
});

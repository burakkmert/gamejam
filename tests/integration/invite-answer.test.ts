// Katılım daveti: cevaplanmış bağlantı yeniden açılınca "zaten cevaplandı" der; sunucu ikinci cevabı reddeder ve
// hiçbir şeyi değiştirmez (durum, rol, denetim kaydı, yedek daveti).

import { afterAll, expect, it } from "vitest";
import { db, describeDb } from "./helpers";
import { application, cleanup, event, hoursFromNow } from "./acceptance/fixtures";

afterAll(cleanup);

const APP_URL = "http://test.local";

async function invited(expiresInHours = 24) {
  const { generateToken, hashToken } = await import("@/lib/auth/tokens");
  const prisma = await db();
  const e = await event();
  const a = await application(e.id);
  const token = generateToken();
  await prisma.application.update({
    where: { id: a.application.id },
    data: { status: "ACCEPTED", invitedAt: new Date(), inviteExpiresAt: hoursFromNow(expiresInHours), inviteTokenHash: hashToken(token) },
  });
  return { event: e, applicationId: a.application.id, userId: a.user.id, token };
}

async function answerTrail(applicationId: string) {
  const prisma = await db();
  return prisma.auditLog.count({ where: { entityId: applicationId, action: { in: ["application.confirmed", "application.declined"] } } });
}

describeDb("katılım davetine ikinci cevap", () => {
  it("katılım onaylandıktan sonra bağlantı 'zaten cevaplandı' der; ikinci cevap (ret dahil) reddedilir", async () => {
    const { findInvitation, respondToInvitation, alreadyAnsweredMessage } = await import("@/modules/applications/selection-service");
    const prisma = await db();
    const inv = await invited();

    expect(await findInvitation(inv.token)).toMatchObject({ state: "open", eventName: inv.event.name });
    await respondToInvitation(inv.token, true, APP_URL);
    expect(await findInvitation(inv.token)).toEqual({ state: "answered", eventName: inv.event.name, accepted: true });

    const message = alreadyAnsweredMessage(inv.event.name, true);
    expect(message).toContain("zaten cevaplandı");
    await expect(respondToInvitation(inv.token, false, APP_URL)).rejects.toThrow(message);
    await expect(respondToInvitation(inv.token, true, APP_URL)).rejects.toThrow(message);

    const after = await prisma.application.findUniqueOrThrow({ where: { id: inv.applicationId } });
    expect(after.status).toBe("CONFIRMED");
    expect(await answerTrail(inv.applicationId)).toBe(1);
    expect(await prisma.eventRoleAssignment.count({ where: { eventId: inv.event.id, userId: inv.userId, role: "PARTICIPANT" } })).toBe(1);
  });

  it("ret cevabından sonra bağlantı 'katılamayacağınızı bildirdiniz' der; sonradan katılım onayı kabul edilmez", async () => {
    const { findInvitation, respondToInvitation, alreadyAnsweredMessage } = await import("@/modules/applications/selection-service");
    const prisma = await db();
    const inv = await invited();

    await respondToInvitation(inv.token, false, APP_URL);
    expect(await findInvitation(inv.token)).toEqual({ state: "answered", eventName: inv.event.name, accepted: false });
    expect(alreadyAnsweredMessage(inv.event.name, false)).toContain("katılamayacağınızı bildirdiniz");

    await expect(respondToInvitation(inv.token, true, APP_URL)).rejects.toThrow(alreadyAnsweredMessage(inv.event.name, false));
    expect((await prisma.application.findUniqueOrThrow({ where: { id: inv.applicationId } })).status).toBe("DECLINED");
    expect(await answerTrail(inv.applicationId)).toBe(1);
    expect(await prisma.eventRoleAssignment.count({ where: { eventId: inv.event.id, userId: inv.userId, role: "PARTICIPANT" } })).toBe(0);
  });

  it("aynı anda gelen iki cevaptan yalnızca biri kaydedilir", async () => {
    const { respondToInvitation } = await import("@/modules/applications/selection-service");
    const prisma = await db();
    const inv = await invited();

    const results = await Promise.allSettled([respondToInvitation(inv.token, true, APP_URL), respondToInvitation(inv.token, false, APP_URL)]);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect(await answerTrail(inv.applicationId)).toBe(1);
    expect(["CONFIRMED", "DECLINED"]).toContain((await prisma.application.findUniqueOrThrow({ where: { id: inv.applicationId } })).status);
  });

  it("süresi dolmuş, geri alınmış ya da bilinmeyen bağlantı geçersiz sayılır (cevaplandı denmez)", async () => {
    const { findInvitation, respondToInvitation, INVALID_INVITE } = await import("@/modules/applications/selection-service");
    const prisma = await db();

    const expired = await invited(-1);
    expect(await findInvitation(expired.token)).toEqual({ state: "invalid" });
    await expect(respondToInvitation(expired.token, true, APP_URL)).rejects.toThrow(INVALID_INVITE);
    expect((await prisma.application.findUniqueOrThrow({ where: { id: expired.applicationId } })).status).toBe("ACCEPTED");

    // Davet geri alınıp başvuru yedeğe alındıysa özet silinir.
    const moved = await invited();
    await prisma.application.update({ where: { id: moved.applicationId }, data: { status: "RESERVE", inviteTokenHash: null, inviteExpiresAt: null } });
    expect(await findInvitation(moved.token)).toEqual({ state: "invalid" });

    expect(await findInvitation("bilinmeyen-token")).toEqual({ state: "invalid" });
  });
});

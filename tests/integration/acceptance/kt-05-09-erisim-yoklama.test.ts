// Kritik kabul testleri 05–09: tek kullanımlık kimlik bilgileri, dosya ve etkinlik erişimi, QR yoklama.
// "Giriş yapmış kullanıcı" bilgisi session-mock ile verilir; yetki kuralları ve veritabanı gerçektir.

import { afterAll, beforeEach, expect, it, vi } from "vitest";
import { db, describeDb } from "../helpers";
import { application, cleanup, event, file, hoursFromNow, member, user } from "./fixtures";
import { RedirectedTo, signIn, signOut } from "./session-mock";

vi.mock("@/lib/auth/server", async (orig) => (await import("./session-mock")).mockAuthServer(await orig<object>()));
vi.mock("@/lib/storage/s3", async (orig) => ({
  ...(await orig<typeof import("@/lib/storage/s3")>()),
  signedDownloadUrl: vi.fn(async () => "https://depo.test/imzali-baglanti"),
}));

afterAll(cleanup);
beforeEach(signOut);

const APP_URL = "http://test.local";

describeDb("KT-05 Geçici kimlik bilgisi yeniden kullanılamaz", () => {
  it("geçici şifre değiştirilene kadar başka sayfaya geçilemez; değiştikten sonra eski şifreyle giriş reddedilir", async () => {
    const { hashPassword } = await import("@/lib/auth/password");
    const { loginService } = await import("@/modules/auth/login-store");
    const { passwordService } = await import("@/modules/auth/password-store");
    const { requireUser } = await import("@/lib/auth/server");
    const prisma = await db();
    const u = await user();
    await prisma.user.update({
      where: { id: u.id },
      data: { passwordHash: await hashPassword("Gecici-Sifre-2027"), mustChangePassword: true, emailVerifiedAt: new Date() },
    });
    const ip = "198.51.100.55";

    const first = await loginService.login({ email: u.email, password: "Gecici-Sifre-2027", ipAddress: ip });
    expect(first.user.mustChangePassword).toBe(true);
    signIn({ ...u, mustChangePassword: true });
    await expect(requireUser()).rejects.toEqual(new RedirectedTo("/sifre-degistir"));

    await passwordService.changePassword({ userId: u.id, currentSessionId: "yok", currentPassword: "Gecici-Sifre-2027", newPassword: "Kalici-Sifre-2027!" });
    expect((await prisma.user.findUniqueOrThrow({ where: { id: u.id } })).mustChangePassword).toBe(false);
    await expect(loginService.login({ email: u.email, password: "Gecici-Sifre-2027", ipAddress: ip })).rejects.toThrow();
    await expect(loginService.login({ email: u.email, password: "Kalici-Sifre-2027!", ipAddress: ip })).resolves.toBeTruthy();
    await prisma.loginAttempt.deleteMany({ where: { email: u.email } });
  });

  it("katılım daveti, e-posta doğrulama ve şifre sıfırlama bağlantıları ikinci kez kullanılamaz", async () => {
    const { manualDecision, respondToInvitation, alreadyAnsweredMessage } = await import("@/modules/applications/selection-service");
    const { verifyEmail, INVALID_VERIFY_LINK } = await import("@/modules/accounts/register");
    const { passwordService } = await import("@/modules/auth/password-store");
    const { generateToken, hashToken } = await import("@/lib/auth/tokens");
    const prisma = await db();

    // Katılım daveti: bağlantıdaki token yalnızca e-postada; veritabanında özeti var.
    const e = await event();
    const { actor } = await member(e.id, "ORGANIZER");
    const a = await application(e.id);
    await manualDecision(actor, a.application.id, "ACCEPT", "Kabul testi gerekçesi", APP_URL);
    const mail = await prisma.emailMessage.findFirstOrThrow({ where: { eventId: e.id, kind: "application.accepted" } });
    const token = decodeURIComponent(/token=([^\s"&]+)/.exec(mail.text)![1]!);
    await respondToInvitation(token, true, APP_URL);
    const answered = alreadyAnsweredMessage(e.name, true);
    await expect(respondToInvitation(token, true, APP_URL)).rejects.toThrow(answered);
    await expect(respondToInvitation(token, false, APP_URL)).rejects.toThrow(answered);
    expect((await prisma.application.findUniqueOrThrow({ where: { id: a.application.id } })).status).toBe("CONFIRMED");
    expect(await prisma.auditLog.count({ where: { entityId: a.application.id, action: { in: ["application.confirmed", "application.declined"] } } })).toBe(1);

    // E-posta doğrulama bağlantısı.
    const u = await user();
    const verify = generateToken();
    await prisma.authToken.create({ data: { userId: u.id, type: "EMAIL_VERIFY", tokenHash: hashToken(verify), expiresAt: hoursFromNow(1) } });
    await verifyEmail(verify);
    await expect(verifyEmail(verify)).rejects.toThrow(INVALID_VERIFY_LINK);

    // Şifre sıfırlama bağlantısı.
    const reset = generateToken();
    await prisma.authToken.create({ data: { userId: u.id, type: "PASSWORD_RESET", tokenHash: hashToken(reset), expiresAt: hoursFromNow(1) } });
    await passwordService.resetPassword({ token: reset, newPassword: "Yeni-Sifre-2027!" });
    await expect(passwordService.resetPassword({ token: reset, newPassword: "Baska-Sifre-2027!" })).rejects.toThrow(/geçersiz|kullanılmış|süresi/i);
  });
});

describeDb("KT-06 Başkasının transkriptine erişim engellenir", () => {
  it("transkripti yalnızca sahibi ve başvuruları inceleyen organizatör indirir; diğerleri 404 alır", async () => {
    const { GET } = await import("@/app/api/dosyalar/[id]/route");
    const prisma = await db();
    const e = await event();
    const owner = await application(e.id);
    const other = await application(e.id);
    const { user: organizer } = await member(e.id, "ORGANIZER");
    const { user: jury } = await member(e.id, "JURY");
    const outsider = await user();
    const transcript = await prisma.fileObject.findUniqueOrThrow({ where: { id: owner.application.transcriptFileId } });
    await prisma.fileObject.update({ where: { id: transcript.id }, data: { storageKey: `transcript/${transcript.id}.pdf`, eventId: e.id } });

    const get = async () => (await GET(new Request("http://test.local"), { params: Promise.resolve({ id: transcript.id }) })).status;
    signOut();
    expect(await get()).toBe(404);
    for (const u of [other.user, jury, outsider]) {
      signIn(u);
      expect(await get()).toBe(404);
    }
    for (const u of [owner.user, organizer]) {
      signIn(u);
      expect(await get()).toBe(302);
    }
    // Silinmiş dosyaya sahibi de erişemez.
    await prisma.fileObject.update({ where: { id: transcript.id }, data: { deletedAt: new Date() } });
    signIn(owner.user);
    expect(await get()).toBe(404);
    void file;
  });
});

describeDb("KT-07 Yetkisiz etkinliğe erişim engellenir", () => {
  it("rolü olmayan kullanıcı etkinliği hiç göremez (404); rolü olan ama izni olmayan 403 alır", async () => {
    const { getEventActor, requireEventPermission } = await import("@/lib/authz/server");
    const { NotFoundError, ForbiddenError } = await import("@/lib/errors");
    const e = await event();
    const other = await event();
    const { user: participant } = await member(other.id, "PARTICIPANT");
    const { user: instructor } = await member(e.id, "INSTRUCTOR");

    signIn(participant);
    await expect(getEventActor(e.id)).rejects.toBeInstanceOf(NotFoundError);
    signIn(instructor);
    await expect(requireEventPermission(e.id, "applications.review")).rejects.toBeInstanceOf(ForbiddenError);
    await expect(requireEventPermission(e.id, "trainings.view")).resolves.toMatchObject({ eventId: e.id, roles: ["INSTRUCTOR"] });
    // Başka etkinlikteki rol bu etkinliğe yetki vermez.
    await expect(requireEventPermission(other.id, "trainings.view")).rejects.toBeInstanceOf(NotFoundError);
  });

  it("arşivlenmiş etkinlikte organizatör bile değişiklik yapamaz", async () => {
    const { requireEventPermission } = await import("@/lib/authz/server");
    const { ForbiddenError } = await import("@/lib/errors");
    const e = await event({ status: "ARCHIVED" });
    const { user: organizer } = await member(e.id, "ORGANIZER");
    signIn(organizer);
    await expect(requireEventPermission(e.id, "teams.manage")).rejects.toBeInstanceOf(ForbiddenError);
    await expect(requireEventPermission(e.id, "reports.view")).resolves.toBeTruthy();
  });
});

async function liveSession(settings: Record<string, unknown> = {}) {
  const prisma = await db();
  const e = await event({ settings });
  const session = await prisma.trainingSession.create({
    data: { eventId: e.id, title: "QR oturumu", startsAt: hoursFromNow(-0.25), endsAt: hoursFromNow(1.5), plannedMinutes: 105 },
  });
  const { user: participant } = await member(e.id, "PARTICIPANT");
  return { prisma, e, session, participant };
}

describeDb("KT-08 Süresi dolmuş QR reddedilir", () => {
  it("iki dakikadan eski QR ve başka anahtarla imzalanmış QR reddedilir; kayıt oluşmaz", async () => {
    const { checkInWithQr, QR_MESSAGES } = await import("@/modules/trainings/service");
    const { createQrToken } = await import("@/modules/trainings/qr-token");
    const { prisma, session, participant } = await liveSession();
    const secret = "kt-qr-anahtari";
    signIn(participant);

    const old = createQrToken(secret, session.id, new Date(Date.now() - 3 * 60_000));
    await expect(checkInWithQr(participant, old, secret)).rejects.toThrow(QR_MESSAGES.expired);
    const forged = createQrToken("baska-anahtar", session.id);
    await expect(checkInWithQr(participant, forged, secret)).rejects.toThrow(QR_MESSAGES.bad_signature);
    expect(await prisma.attendanceRecord.count({ where: { sessionId: session.id } })).toBe(0);

    await expect(checkInWithQr(participant, createQrToken(secret, session.id), secret)).resolves.toMatchObject({ late: true });
  });

  it("etkinliğin katılımcısı olmayan kişi geçerli QR ile de yoklama veremez", async () => {
    const { checkInWithQr } = await import("@/modules/trainings/service");
    const { createQrToken } = await import("@/modules/trainings/qr-token");
    const { session } = await liveSession();
    const outsider = await user();
    signIn(outsider);
    await expect(checkInWithQr(outsider, createQrToken("s", session.id), "s")).rejects.toThrow(/katılımcı olarak kayıtlı değilsiniz/);
  });
});

describeDb("Yoklama süreleri etkinlik ayarlarından okunur (madde 20)", () => {
  it("geç sayılma süresi 30 dakikaya çıkarılınca 15. dakikada okutan zamanında sayılır", async () => {
    const { checkInWithQr } = await import("@/modules/trainings/service");
    const { createQrToken } = await import("@/modules/trainings/qr-token");
    const { prisma, session, participant } = await liveSession({ lateAfterMinutes: 30 });
    signIn(participant);
    await expect(checkInWithQr(participant, createQrToken("s", session.id), "s")).resolves.toMatchObject({ late: false });
    expect(await prisma.attendanceRecord.findFirstOrThrow({ where: { sessionId: session.id } })).toMatchObject({ status: "PRESENT" });
  });

  it("bitişten sonraki süre 0 yapılınca biten oturumda yoklama kapanır; varsayılan ayarda açıktır", async () => {
    const { checkInWithQr } = await import("@/modules/trainings/service");
    const { createQrToken } = await import("@/modules/trainings/qr-token");
    for (const [settings, open] of [[{ checkInAfterMinutes: 0 }, false], [{}, true]] as const) {
      const { prisma, session, participant } = await liveSession(settings);
      await prisma.trainingSession.update({ where: { id: session.id }, data: { startsAt: hoursFromNow(-2), endsAt: hoursFromNow(-0.1) } });
      signIn(participant);
      const attempt = checkInWithQr(participant, createQrToken("s", session.id), "s");
      if (open) await expect(attempt).resolves.toMatchObject({ late: true });
      else await expect(attempt).rejects.toThrow(/yoklamaya açık değil/);
    }
  });
});

describeDb("KT-09 Mükerrer yoklama reddedilir", () => {
  it("aynı oturuma aynı anda okutulan iki QR'dan yalnızca biri kayıt olur", async () => {
    const { checkInWithQr } = await import("@/modules/trainings/service");
    const { createQrToken } = await import("@/modules/trainings/qr-token");
    const { prisma, session, participant } = await liveSession();
    signIn(participant);
    const token = createQrToken("s", session.id);

    const results = await Promise.allSettled([checkInWithQr(participant, token, "s"), checkInWithQr(participant, token, "s")]);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect(String((results.find((r) => r.status === "rejected") as PromiseRejectedResult).reason)).toMatch(/zaten alınmış/);
    expect(await prisma.attendanceRecord.count({ where: { sessionId: session.id, userId: participant.id } })).toBe(1);
    await expect(checkInWithQr(participant, token, "s")).rejects.toThrow(/zaten alınmış/);
  });
});

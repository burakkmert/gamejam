// Doğrulama mailine ulaşamayan kişinin ikinci yolu (gerçek veritabanı): kayıt okul/ekip adresiyle başlar,
// doğrulama ekranından "Kişisel e-postamla devam et" ile adres değişir. Şifre/kayıt oturumu kuralı, eski
// bağlantıların geçersiz olması, hız sınırı, denetim kaydı, genel çakışma mesajı, okul adresi kilitleme koruması;
// ardından başvuru kuralları, organizatörün öğrenciliği doğrulaması ve sunucudaki karar kuralı.
// Yalnızca dosya deposu (S3) taklit edilir.

import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import type { AuthUser } from "@/lib/auth/session";
import { application, cleanup, event, member, tag } from "./acceptance/fixtures";
import { cleanupUsers, createUser, db, describeDb } from "./helpers";

vi.mock("@/lib/storage/s3", async (orig) => ({ ...(await orig<typeof import("@/lib/storage/s3")>()), putObject: vi.fn(async () => undefined) }));

const APP = "http://test.local";
const PASSWORD = "Kisisel-Sifre-2027";
const SCHOOL = "int.gamejam.local";
const emails: string[] = [];
const ips: string[] = [];
const userIds: string[] = [];
const depts: { id: string; facultyId: string }[] = [];

beforeAll(async () => {
  // Öğrenci kaydı yayındaki bir etkinliğin alan adını ister.
  await event();
});

afterAll(async () => {
  const prisma = await db();
  const users = await prisma.user.findMany({
    where: { OR: [{ id: { in: userIds } }, { email: { in: emails } }, { schoolEmail: { in: emails } }] },
    select: { id: true },
  });
  const ids = users.map((u) => u.id);
  await prisma.emailMessage.deleteMany({ where: { to: { in: emails } } });
  await prisma.rateLimitHit.deleteMany({
    where: {
      OR: [
        { key: { in: ips.flatMap((ip) => [`register:ip:${ip}`, `email-switch:ip:${ip}`]) } },
        { key: { in: ids.map((id) => `email-switch:user:${id}`) } },
      ],
    },
  });
  await cleanup();
  await prisma.application.deleteMany({ where: { userId: { in: ids } } });
  await prisma.fileObject.deleteMany({ where: { uploadedById: { in: ids } } });
  for (const d of depts) {
    await prisma.department.delete({ where: { id: d.id } });
    await prisma.faculty.delete({ where: { id: d.facultyId } });
  }
  await cleanupUsers(ids);
});

const personalEmail = () => remember(`kisi-${tag()}@kisisel.example`);
const schoolEmail = () => remember(`ogr-${tag()}@${SCHOOL}`);
const studentNo = () => String(Math.floor(1e9 + Math.random() * 8e9));
function remember(email: string) {
  emails.push(email);
  return email;
}
function newIp() {
  const ip = `203.0.113.${Math.floor(Math.random() * 250) + 1}-${tag()}`;
  ips.push(ip);
  return ip;
}

/** Oturum satırı: kayıtta açılan (viaRegistration) ya da sonradan girişle açılan. */
async function session(userId: string, viaRegistration: boolean) {
  const prisma = await db();
  const s = await prisma.session.create({
    data: { id: `test-${randomUUID()}`, userId, expiresAt: new Date(Date.now() + 86_400_000), viaRegistration },
  });
  return s.id;
}

/** Okul e-postasıyla normal öğrenci kaydı (doğrulama okul adresine gider) ve kayıt oturumu. */
async function registerSchool(email = schoolEmail()) {
  const { registerStudent } = await import("@/modules/accounts/register");
  const { userId } = await registerStudent({ name: "Okul Öğrencisi", email, newPassword: PASSWORD, confirmPassword: PASSWORD }, APP, newIp());
  userIds.push(userId);
  return { userId, email, sessionId: await session(userId, true) };
}

async function switchEmail(
  actor: { userId: string; sessionId: string },
  input: { email: string; studentNumber?: string; password?: string },
  ip = newIp(),
) {
  const { switchToPersonalEmail } = await import("@/modules/accounts/verify-email-change");
  const { emailSwitchSchema } = await import("@/modules/accounts/personal-email-rules");
  return switchToPersonalEmail(actor, emailSwitchSchema.parse(input), APP, ip);
}

/** Okul adresiyle kayıt + "Kişisel e-postamla devam et" (kayıt oturumundan, şifresiz). */
async function registerPersonal(over: Partial<{ email: string; schoolEmail: string; studentNumber: string }> = {}) {
  const r = await registerSchool(over.schoolEmail ?? schoolEmail());
  const email = over.email ?? personalEmail();
  const studentNumber = over.studentNumber ?? studentNo();
  await switchEmail(r, { email, studentNumber });
  return { userId: r.userId, sessionId: r.sessionId, email, schoolEmail: r.email, studentNumber };
}

async function verifiedPersonal() {
  const prisma = await db();
  const r = await registerPersonal();
  await prisma.user.update({ where: { id: r.userId }, data: { emailVerifiedAt: new Date() } });
  return r;
}

/** Kuyruktaki son doğrulama e-postasındaki token. */
async function verifyToken(to: string) {
  const prisma = await db();
  const mail = await prisma.emailMessage.findFirstOrThrow({ where: { to, kind: "account.verify" }, orderBy: { createdAt: "desc" } });
  return decodeURIComponent(mail.text.match(/token=([^\s&]+)/)![1]);
}

const failure = (p: Promise<unknown>) => p.then(() => "", (e: Error) => e.message);

async function department() {
  const prisma = await db();
  const d = await prisma.department.create({ data: { name: "Kişisel Bölüm", faculty: { create: { name: `Kişisel Fakülte ${tag()}` } } } });
  depts.push(d);
  return d;
}

async function apply(eventId: string, userId: string, studentNumber: string) {
  const { submitApplication } = await import("@/modules/applications/service");
  const { applicationSchema } = await import("@/modules/applications/application.schema");
  const prisma = await db();
  const u = await prisma.user.findUniqueOrThrow({ where: { id: userId } });
  const dept = await department();
  const input = applicationSchema.parse({
    fullName: u.name,
    studentNumber,
    phone: "05321112233",
    departmentId: dept.id,
    grade: "2",
    gpa: "3,1",
    category: "PROGRAMMER",
    githubUrl: "",
    portfolioUrl: "",
    experience: "",
    technologies: "",
    motivation: "Takım içinde oyun geliştirmeyi öğrenmek istiyorum.",
  });
  const fd = new FormData();
  fd.set("transcript", new File([new TextEncoder().encode("%PDF-1.4\n%âãÏÓ\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF")], "t.pdf", { type: "application/pdf" }));
  const authUser: AuthUser = { id: u.id, email: u.email, name: u.name, isActive: true, isSystemAdmin: false, mustChangePassword: false };
  await submitApplication({ user: authUser, eventId, input, formData: fd, appUrl: APP });
  return prisma.application.findFirstOrThrow({ where: { eventId, userId } });
}

async function review(applicationId: string, reviewerId: string) {
  const prisma = await db();
  await prisma.applicationReview.create({ data: { applicationId, reviewerId, portfolio: 5, experience: 5, tech: 5, motivation: 5 } });
}

async function actions(entityId: string) {
  const prisma = await db();
  return (await prisma.auditLog.findMany({ where: { entityId }, orderBy: { createdAt: "asc" }, select: { action: true } })).map((a) => a.action);
}

describeDb("doğrulama mailine ulaşamadım: kişisel e-postamla devam et", () => {
  it("kayıt okul adresiyle başlar; kayıt oturumundan şifresiz geçilir; eski bağlantı geçersiz, yeni adres doğrulanınca hesap doğrulanır", async () => {
    const { verifyEmail, INVALID_VERIFY_LINK } = await import("@/modules/accounts/register");
    const prisma = await db();
    const r = await registerSchool();
    // Doğrulama önce okul adresine gider.
    const oldToken = await verifyToken(r.email);
    const otherSession = await session(r.userId, false);

    const email = personalEmail();
    const number = studentNo();
    await switchEmail(r, { email, studentNumber: number });

    const u = await prisma.user.findUniqueOrThrow({ where: { id: r.userId } });
    expect(u).toMatchObject({ email, schoolEmail: r.email, claimedStudentNumber: number, studentNumber: null, emailVerifiedAt: null });
    // Eski bağlantı artık çalışmaz; diğer oturumlar kapanır, bu oturum açık kalır.
    await expect(verifyEmail(oldToken)).rejects.toThrow(INVALID_VERIFY_LINK);
    expect(await prisma.session.findUnique({ where: { id: otherSession } })).toBeNull();
    expect(await prisma.session.findUnique({ where: { id: r.sessionId } })).not.toBeNull();
    expect((await prisma.user.findUniqueOrThrow({ where: { id: r.userId } })).emailVerifiedAt).toBeNull();

    // Denetim kaydında adres değil, alan adı vardır.
    const log = await prisma.auditLog.findFirstOrThrow({ where: { entityId: r.userId, action: "account.verification_email_changed" } });
    expect(log.before).toEqual({ emailDomain: SCHOOL });
    expect(log.after).toEqual({
      emailDomain: "kisisel.example",
      kind: "student-first",
      studentVerified: false,
      schoolEmailDomain: SCHOOL,
      byRegistrationSession: true,
    });
    expect(JSON.stringify([log.before, log.after])).not.toContain(r.email);

    // Yeni bağlantı kişisel adrese gitti; açılınca hesap doğrulanır. Giriş artık kişisel adresle.
    await verifyEmail(await verifyToken(email));
    expect((await prisma.user.findUniqueOrThrow({ where: { id: r.userId } })).emailVerifiedAt).not.toBeNull();
    expect(await prisma.user.findUnique({ where: { email: r.email } })).toBeNull();
    const { loginService } = await import("@/modules/auth/login-store");
    const login = await loginService.login({ email, password: PASSWORD, ipAddress: newIp() });
    expect(login.user.id).toBe(r.userId);
    await expect(loginService.login({ email: r.email, password: PASSWORD, ipAddress: newIp() })).rejects.toThrow(/hatalı/);
  });

  it("girişle açılan oturumda doğru şifre gerekir; yanlış şifre ve doğrulanmış hesap reddedilir", async () => {
    const { PASSWORD_REQUIRED, WRONG_PASSWORD, ALREADY_VERIFIED } = await import("@/modules/accounts/personal-email-rules");
    const prisma = await db();
    const r = await registerSchool();
    const loginSession = await session(r.userId, false);
    const actor = { userId: r.userId, sessionId: loginSession };

    await expect(switchEmail(actor, { email: personalEmail(), studentNumber: studentNo() })).rejects.toMatchObject({ fieldErrors: { password: [PASSWORD_REQUIRED] } });
    await expect(switchEmail(actor, { email: personalEmail(), studentNumber: studentNo(), password: "Yanlis-Sifre-2027" })).rejects.toMatchObject({ fieldErrors: { password: [WRONG_PASSWORD] } });
    expect((await prisma.user.findUniqueOrThrow({ where: { id: r.userId } })).email).toBe(r.email);

    const email = personalEmail();
    await switchEmail(actor, { email, studentNumber: studentNo(), password: PASSWORD });
    expect((await prisma.user.findUniqueOrThrow({ where: { id: r.userId } })).email).toBe(email);
    const log = await prisma.auditLog.findFirstOrThrow({ where: { entityId: r.userId, action: "account.verification_email_changed" } });
    expect(log.after).toMatchObject({ byRegistrationSession: false });

    // Girişle açılan oturumdan yapılan değişiklik diğer oturumları (kayıt oturumu dahil) kapattı.
    expect(await prisma.session.findUnique({ where: { id: r.sessionId } })).toBeNull();
    await prisma.user.update({ where: { id: r.userId }, data: { emailVerifiedAt: new Date() } });
    await expect(switchEmail(actor, { email: personalEmail(), password: PASSWORD })).rejects.toThrow(ALREADY_VERIFIED);
  });

  it("başkasının oturumuyla, davet bekleyen ya da pasif hesapta yapılamaz", async () => {
    const prisma = await db();
    const r = await registerSchool();
    const other = await registerSchool();
    // Oturum başka hesaba ait.
    await expect(switchEmail({ userId: r.userId, sessionId: other.sessionId }, { email: personalEmail(), studentNumber: studentNo() })).rejects.toThrow(/yetkiniz yok/);
    // Davetle açılmış (şifresi olmayan) hesap.
    const invited = await createUser();
    userIds.push(invited.id);
    await expect(switchEmail({ userId: invited.id, sessionId: await session(invited.id, true) }, { email: personalEmail(), studentNumber: studentNo() })).rejects.toThrow(/yetkiniz yok/);
    await prisma.user.update({ where: { id: r.userId }, data: { isActive: false } });
    await expect(switchEmail(r, { email: personalEmail(), studentNumber: studentNo() })).rejects.toThrow(/yetkiniz yok/);
    expect((await prisma.user.findUniqueOrThrow({ where: { id: r.userId } })).email).toBe(r.email);
  });

  it("eski şifre sıfırlama bağlantıları da geçersiz olur", async () => {
    const { generateToken, hashToken } = await import("@/lib/auth/tokens");
    const prisma = await db();
    const r = await registerSchool();
    const reset = await prisma.authToken.create({
      data: { userId: r.userId, type: "PASSWORD_RESET", tokenHash: hashToken(generateToken()), expiresAt: new Date(Date.now() + 3_600_000) },
    });
    await switchEmail(r, { email: personalEmail(), studentNumber: studentNo() });
    expect((await prisma.authToken.findUniqueOrThrow({ where: { id: reset.id } })).usedAt).not.toBeNull();
  });

  it("öğrenciden numara istenir; kişisel adres okul alan adında olamaz; ikinci geçişte beyan değişmez", async () => {
    const prisma = await db();
    const r = await registerSchool();
    await expect(switchEmail(r, { email: personalEmail() })).rejects.toMatchObject({ fieldErrors: { studentNumber: [expect.any(String)] } });
    await expect(switchEmail(r, { email: schoolEmail(), studentNumber: studentNo() })).rejects.toMatchObject({ fieldErrors: { email: [expect.any(String)] } });
    const number = studentNo();
    await switchEmail(r, { email: personalEmail(), studentNumber: number });
    // Yanlış yazdı: yeniden değiştirir; okul adresi ve numara beyanı aynı kalır.
    const again = personalEmail();
    await switchEmail(r, { email: again, studentNumber: studentNo() });
    expect(await prisma.user.findUniqueOrThrow({ where: { id: r.userId } })).toMatchObject({ email: again, schoolEmail: r.email, claimedStudentNumber: number });
  });

  it("eğitmen, jüri ve ekip de kişisel adrese geçer; rol isteği bekler, adres doğrulanmadan onaylanamaz", async () => {
    const { registerStaff, verifyEmail } = await import("@/modules/accounts/register");
    const { decideRoleRequestForEvent } = await import("@/modules/accounts/role-requests");
    const { EMAIL_NOT_VERIFIED } = await import("@/modules/accounts/role-request-rules");
    const prisma = await db();
    const ev = await event();
    const { actor } = await member(ev.id, "ORGANIZER");
    const work = remember(`jur-${tag()}@kurum.example`);
    const { userId, requestId } = await registerStaff(
      { name: "Jüri Adayı", email: work, role: "JURY", eventId: ev.id, newPassword: PASSWORD, confirmPassword: PASSWORD },
      APP,
      newIp(),
    );
    userIds.push(userId);
    const personal = personalEmail();
    await switchEmail({ userId, sessionId: await session(userId, true) }, { email: personal });
    expect(await prisma.user.findUniqueOrThrow({ where: { id: userId } })).toMatchObject({ email: personal, schoolEmail: null, claimedStudentNumber: null });
    const log = await prisma.auditLog.findFirstOrThrow({ where: { entityId: userId, action: "account.verification_email_changed" } });
    expect(log.after).toEqual({ emailDomain: "kisisel.example", kind: "staff", byRegistrationSession: true });

    await expect(decideRoleRequestForEvent(actor, requestId, "approve", APP)).rejects.toThrow(EMAIL_NOT_VERIFIED);
    await verifyEmail(await verifyToken(personal));
    await decideRoleRequestForEvent(actor, requestId, "approve", APP);
    expect((await prisma.roleRequest.findUniqueOrThrow({ where: { id: requestId } })).status).toBe("APPROVED");
    await prisma.eventRoleAssignment.deleteMany({ where: { userId } });
    await prisma.roleRequest.deleteMany({ where: { userId } });
  });

  it("çakışmalarda tek genel mesaj: kişisel adres, okul adresi ya da numara başka bir hesapta; hesap değişmez", async () => {
    const { EMAIL_SWITCH_CONFLICT } = await import("@/modules/accounts/personal-email-rules");
    const prisma = await db();
    const first = await registerPersonal();
    const owner = await createUser();
    userIds.push(owner.id);
    const ownerNumber = studentNo();
    const ownerEmail = personalEmail();
    await prisma.user.update({ where: { id: owner.id }, data: { studentNumber: ownerNumber, email: ownerEmail } });

    const r = await registerSchool();
    const messages = [
      await failure(switchEmail(r, { email: first.email, studentNumber: studentNo() })),
      await failure(switchEmail(r, { email: ownerEmail, studentNumber: studentNo() })),
      await failure(switchEmail(r, { email: personalEmail(), studentNumber: first.studentNumber })),
      await failure(switchEmail(r, { email: personalEmail(), studentNumber: ownerNumber })),
    ];
    // Okul adresini başkası zaten beyan etmişse (gerçek sahip normal kayıt olmuş, şimdi kişisel adrese geçmek istiyor).
    const realOwner = await registerSchool(first.schoolEmail);
    messages.push(await failure(switchEmail(realOwner, { email: personalEmail(), studentNumber: studentNo() })));
    // Ekip hesabı her adrese geçebilir; ama başkasının beyan ettiği okul adresine geçemez.
    const { registerStaff } = await import("@/modules/accounts/register");
    const ev = await event();
    const staff = await registerStaff(
      { name: "Ekip Üyesi", email: remember(`ekip-${tag()}@kurum.example`), role: "INSTRUCTOR", eventId: ev.id, newPassword: PASSWORD, confirmPassword: PASSWORD },
      APP,
      newIp(),
    );
    userIds.push(staff.userId);
    messages.push(await failure(switchEmail({ userId: staff.userId, sessionId: await session(staff.userId, true) }, { email: first.schoolEmail })));
    await prisma.roleRequest.deleteMany({ where: { userId: staff.userId } });
    expect(messages).toHaveLength(6);
    for (const m of messages) expect(m).toBe(EMAIL_SWITCH_CONFLICT);
    // Öğrenci okul alan adındaki bir adrese geçemez; hata yalnızca alanı işaretler, kimin hesabı olduğunu söylemez.
    await expect(switchEmail(r, { email: first.schoolEmail, studentNumber: studentNo() })).rejects.toMatchObject({
      fieldErrors: { email: ["Okul adresi değil, kişisel e-posta adresinizi yazın."] },
    });
    expect((await prisma.user.findUniqueOrThrow({ where: { id: r.userId } })).email).toBe(r.email);
    expect((await prisma.user.findUniqueOrThrow({ where: { id: realOwner.userId } })).email).toBe(first.schoolEmail);
  });

  it("kişi başına saatlik sınır var; yanlış şifre denemeleri de sayılır", async () => {
    const { RateLimitError } = await import("@/lib/errors");
    const r = await registerSchool();
    const actor = { userId: r.userId, sessionId: await session(r.userId, false) };
    for (let i = 0; i < 5; i++) {
      await expect(switchEmail(actor, { email: personalEmail(), studentNumber: studentNo(), password: `Yanlis-${i}-2027` })).rejects.toThrow(/Şifre hatalı/);
    }
    await expect(switchEmail(actor, { email: personalEmail(), studentNumber: studentNo(), password: PASSWORD })).rejects.toBeInstanceOf(RateLimitError);
  });

  it("başkasının okul adresini yazan biri, adresin gerçek sahibinin okul e-postasıyla normal kaydını kilitleyemez", async () => {
    const { registerStudent, verifyEmail } = await import("@/modules/accounts/register");
    const prisma = await db();
    const victim = schoolEmail();
    const number = studentNo();
    await registerPersonal({ schoolEmail: victim, studentNumber: number });

    const { userId } = await registerStudent({ name: "Gerçek Sahip", email: victim, newPassword: PASSWORD, confirmPassword: PASSWORD }, APP, newIp());
    userIds.push(userId);
    // Gerçek sahip adresini doğrular; beyan edilen numarayla da başvurabilir (numara beyanı kilitlemez).
    await verifyEmail(await verifyToken(victim));
    const ev = await event();
    const app = await apply(ev.id, userId, number);
    expect(app.studentNumber).toBe(number);
    expect((await prisma.user.findUniqueOrThrow({ where: { id: userId } })).studentNumber).toBe(number);
  });

  it("kayıt hız sınırı ve kaydın kendisi değişmedi: öğrenci okul adresiyle, sınır öğrenci ve ekip kaydında ortak", async () => {
    const { RateLimitError } = await import("@/lib/errors");
    const { registerStudent } = await import("@/modules/accounts/register");
    const prisma = await db();
    const ip = newIp();
    for (let i = 0; i < 4; i++) {
      const { userId } = await registerStudent({ name: "Okul Öğrencisi", email: schoolEmail(), newPassword: PASSWORD, confirmPassword: PASSWORD }, APP, ip);
      userIds.push(userId);
      expect(await prisma.user.findUniqueOrThrow({ where: { id: userId } })).toMatchObject({ schoolEmail: null, claimedStudentNumber: null });
    }
    await expect(registerStudent({ name: "Ad Soyad", email: remember(`x-${tag()}@baska.example`), newPassword: PASSWORD, confirmPassword: PASSWORD }, APP, ip)).rejects.toThrow(/öğrenci e-posta/);
    await expect(registerStudent({ name: "Ad Soyad", email: schoolEmail(), newPassword: PASSWORD, confirmPassword: PASSWORD }, APP, ip)).rejects.toBeInstanceOf(RateLimitError);
  });
});

describeDb("kişisel e-posta: başvuru ve öğrencilik doğrulaması", () => {
  it("ayar olmadan her etkinliğe başvurabilir; okul adresi alan adı uymalı, numara beyanla aynı olmalı ve hesaba yazılmaz", async () => {
    const prisma = await db();
    const open = await event();
    const other = await event({ settings: { allowedEmailDomain: "baska-okul.edu.tr" } });
    const r = await verifiedPersonal();

    await expect(apply(other.id, r.userId, r.studentNumber)).rejects.toThrow(/@baska-okul\.edu\.tr/);
    await expect(apply(open.id, r.userId, studentNo())).rejects.toMatchObject({ fieldErrors: { studentNumber: [expect.stringContaining(r.studentNumber)] } });

    const app = await apply(open.id, r.userId, r.studentNumber);
    expect(app).toMatchObject({ status: "SUBMITTED", studentVerifiedAt: null, studentNumber: r.studentNumber });
    expect(app.transcriptFileId).toBeTruthy();
    expect((await prisma.user.findUniqueOrThrow({ where: { id: r.userId } })).studentNumber).toBeNull();
  });

  it("e-postası doğrulanmamış kişisel hesap başvuramaz", async () => {
    const ev = await event();
    const r = await registerPersonal();
    await expect(apply(ev.id, r.userId, r.studentNumber)).rejects.toThrow(/e-posta adresinizi doğrulamalısınız/);
  });

  it("doğrulanmadan kabul, asil ya da yedek yapılamaz (sunucu); doğrulanınca kabul edilir; onay sonra kaldırılamaz", async () => {
    const { manualDecision, applyRankingResults } = await import("@/modules/applications/selection-service");
    const { verifyStudent } = await import("@/modules/applications/evaluation");
    const { STUDENT_NOT_VERIFIED, UNVERIFY_BLOCKED } = await import("@/modules/accounts/personal-email-rules");
    const prisma = await db();
    const ev = await event();
    const { user: organizer, actor } = await member(ev.id, "ORGANIZER");
    const r = await verifiedPersonal();
    const app = await apply(ev.id, r.userId, r.studentNumber);
    await review(app.id, organizer.id);

    for (const decision of ["ACCEPT", "RESERVE"] as const) {
      await expect(manualDecision(actor, app.id, decision, "Elle karar: gerekçe yazıldı", APP)).rejects.toThrow(STUDENT_NOT_VERIFIED);
    }
    // Sıralama sonuçları da doğrulanmayı bekleyen başvuruya dokunmaz; kontenjan diğer adaya gider.
    const normal = await application(ev.id);
    await review(normal.application.id, organizer.id);
    const summary = await applyRankingResults(actor, APP);
    expect(summary.failed).toEqual([]);
    expect((await prisma.application.findUniqueOrThrow({ where: { id: app.id } })).status).toBe("SUBMITTED");
    expect((await prisma.application.findUniqueOrThrow({ where: { id: normal.application.id } })).status).toBe("ACCEPTED");

    await verifyStudent(actor, app.id, true);
    await manualDecision(actor, app.id, "ACCEPT", "Elle karar: gerekçe yazıldı", APP);
    expect((await prisma.application.findUniqueOrThrow({ where: { id: app.id } })).status).toBe("ACCEPTED");
    await expect(verifyStudent(actor, app.id, false)).rejects.toThrow(UNVERIFY_BLOCKED);
    expect((await prisma.application.findUniqueOrThrow({ where: { id: app.id } })).studentVerifiedAt).not.toBeNull();
    expect(await actions(app.id)).toEqual(expect.arrayContaining(["application.submitted", "application.student_verified", "application.accept"]));
    const log = await prisma.auditLog.findFirstOrThrow({ where: { entityId: app.id, action: "application.student_verified" } });
    expect(log).toMatchObject({ actorId: organizer.id, eventId: ev.id, after: { verified: true, personalEmailAccount: true } });
  });

  it("organizatör öğrenciliği reddeder: başvuru reddedilir, ret e-postası ve denetim kaydı yazılır", async () => {
    const { rejectStudent } = await import("@/modules/applications/selection-service");
    const prisma = await db();
    const ev = await event();
    const { actor } = await member(ev.id, "ORGANIZER");
    const r = await verifiedPersonal();
    const app = await apply(ev.id, r.userId, r.studentNumber);

    await rejectStudent(actor, app.id, APP);
    expect(await prisma.application.findUniqueOrThrow({ where: { id: app.id } })).toMatchObject({ status: "REJECTED", decidedById: actor.userId });
    expect(await prisma.emailMessage.count({ where: { to: r.email, kind: "application.rejected" } })).toBe(1);
    expect(await actions(app.id)).toEqual(expect.arrayContaining(["application.reject", "application.student_rejected"]));
    await expect(rejectStudent(actor, app.id, APP)).rejects.toThrow(/doğrulanmayı bekleyen/);
    // Başka etkinliğin organizatörü bu başvuruyu bulamaz.
    const otherEvent = await event();
    const { actor: stranger } = await member(otherEvent.id, "ORGANIZER");
    await expect(rejectStudent(stranger, app.id, APP)).rejects.toThrow(/bulunamadı/);
  });

  it("okul adresi gerçek sahibinin doğrulanmış hesabıysa öğrencilik bu hesapta onaylanamaz", async () => {
    const { verifyStudent } = await import("@/modules/applications/evaluation");
    const { registerStudent } = await import("@/modules/accounts/register");
    const { CLAIM_TAKEN } = await import("@/modules/accounts/personal-email-rules");
    const prisma = await db();
    const ev = await event();
    const { actor } = await member(ev.id, "ORGANIZER");
    const r = await verifiedPersonal();
    const app = await apply(ev.id, r.userId, r.studentNumber);

    // Gerçek sahip normal yoldan kayıt olur; adresini doğrulayana kadar beyan sahibini engellemez.
    const { userId: ownerId } = await registerStudent({ name: "Gerçek Sahip", email: r.schoolEmail, newPassword: PASSWORD, confirmPassword: PASSWORD }, APP, newIp());
    await verifyStudent(actor, app.id, true);
    await verifyStudent(actor, app.id, false);
    await prisma.user.update({ where: { id: ownerId }, data: { emailVerifiedAt: new Date() } });
    await expect(verifyStudent(actor, app.id, true)).rejects.toThrow(CLAIM_TAKEN);
    expect((await prisma.application.findUniqueOrThrow({ where: { id: app.id } })).studentVerifiedAt).toBeNull();
  });

  it("yedekten otomatik davet öğrenciliği doğrulanmamış başvuruyu atlar", async () => {
    const { inviteNextReserve } = await import("@/modules/applications/selection-service");
    const prisma = await db();
    const ev = await event({ settings: { programmerQuota: 1 } });
    const r = await verifiedPersonal();
    const app = await apply(ev.id, r.userId, r.studentNumber);
    // Kurala aykırı bir durumu (eski veri) taklit eder: doğrulanmamış başvuru yedekte.
    await prisma.application.update({ where: { id: app.id }, data: { status: "RESERVE", selectionRank: 1 } });
    expect(await inviteNextReserve(ev.id, "PROGRAMMER", APP)).toBe(false);
    expect((await prisma.application.findUniqueOrThrow({ where: { id: app.id } })).status).toBe("RESERVE");
  });

  it("normal hesabın başvurusu bugünkü gibi: öğrenci onayı olmadan da kabul edilebilir", async () => {
    const { manualDecision } = await import("@/modules/applications/selection-service");
    const prisma = await db();
    const ev = await event();
    const { actor } = await member(ev.id, "ORGANIZER");
    const { application: a } = await application(ev.id);
    await manualDecision(actor, a.id, "ACCEPT", "Elle karar: gerekçe yazıldı", APP);
    expect((await prisma.application.findUniqueOrThrow({ where: { id: a.id } })).status).toBe("ACCEPTED");
  });

  it("kişisel hesap profilden öğrenci numarasını değiştiremez", async () => {
    const { updateProfile } = await import("@/modules/accounts/profile");
    const prisma = await db();
    const r = await verifiedPersonal();
    const ev = await event();
    await apply(ev.id, r.userId, r.studentNumber);
    await updateProfile(r.userId, { name: "Yeni Ad Soyad", phone: null, studentNumber: studentNo() });
    expect(await prisma.user.findUniqueOrThrow({ where: { id: r.userId } })).toMatchObject({ name: "Yeni Ad Soyad", studentNumber: null, claimedStudentNumber: r.studentNumber });
  });
});

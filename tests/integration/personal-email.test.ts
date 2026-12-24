// Kişisel e-postayla öğrenci kaydı ve başvurusu (gerçek veritabanı): etkinlik ayarı, kayıt, tekillik, gerçek
// sahibin normal kaydı, başvuru kuralları, organizatörün öğrenciliği doğrulaması ve sunucudaki karar kuralı.
// Yalnızca dosya deposu (S3) taklit edilir.

import { afterAll, beforeAll, expect, it, vi } from "vitest";
import type { AuthUser } from "@/lib/auth/session";
import { application, cleanup, event, member, tag } from "./acceptance/fixtures";
import { cleanupUsers, db, describeDb } from "./helpers";

vi.mock("@/lib/storage/s3", async (orig) => ({ ...(await orig<typeof import("@/lib/storage/s3")>()), putObject: vi.fn(async () => undefined) }));

const APP = "http://test.local";
const PASSWORD = "Kisisel-Sifre-2027";
const SCHOOL = "int.gamejam.local";
const emails: string[] = [];
const ips: string[] = [];
const depts: { id: string; facultyId: string }[] = [];

afterAll(async () => {
  const prisma = await db();
  const users = await prisma.user.findMany({ where: { OR: [{ email: { in: emails } }, { schoolEmail: { in: emails } }] }, select: { id: true } });
  await prisma.emailMessage.deleteMany({ where: { to: { in: emails } } });
  await prisma.rateLimitHit.deleteMany({ where: { key: { in: ips.map((ip) => `register:ip:${ip}`) } } });
  await cleanup();
  const ids = users.map((u) => u.id);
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

async function registerPersonal(over: Partial<{ email: string; schoolEmail: string; studentNumber: string }> = {}, ip = newIp()) {
  const { registerStudentPersonal, personalRegisterSchema } = await import("@/modules/accounts/register");
  const input = personalRegisterSchema.parse({
    name: "Kişisel Öğrenci",
    email: over.email ?? personalEmail(),
    schoolEmail: over.schoolEmail ?? schoolEmail(),
    studentNumber: over.studentNumber ?? studentNo(),
    newPassword: PASSWORD,
    confirmPassword: PASSWORD,
  });
  const { userId } = await registerStudentPersonal(input, APP, ip);
  return { userId, ...input };
}

async function verifiedPersonal() {
  const prisma = await db();
  const r = await registerPersonal();
  await prisma.user.update({ where: { id: r.userId }, data: { emailVerifiedAt: new Date() } });
  return r;
}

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

describeDb("kişisel e-posta: ayar kapalıyken", () => {
  it("hiçbir yayındaki etkinlikte açık değilse kayıt yolu kapalıdır; okul e-postasıyla kayıt bugünkü gibi sürer", async () => {
    const prisma = await db();
    // Bu blok, ayarı açık etkinlik oluşturulmadan önce çalışır; test veritabanında kalmış açık etkinlik olmamalı.
    await prisma.eventSettings.updateMany({ where: { allowPersonalEmail: true }, data: { allowPersonalEmail: false } });
    await event();
    const { personalEmailOpen, registerStudent } = await import("@/modules/accounts/register");
    const { PERSONAL_EMAIL_CLOSED } = await import("@/modules/accounts/personal-email-rules");
    expect(await personalEmailOpen()).toBe(false);
    await expect(registerPersonal()).rejects.toThrow(PERSONAL_EMAIL_CLOSED);

    const email = schoolEmail();
    const { userId } = await registerStudent({ name: "Okul Öğrencisi", email, newPassword: PASSWORD, confirmPassword: PASSWORD }, APP, newIp());
    const u = await prisma.user.findUniqueOrThrow({ where: { id: userId } });
    expect(u).toMatchObject({ email, schoolEmail: null, claimedStudentNumber: null });
    // Taslak ya da arşivdeki etkinliğin ayarı yolu açmaz.
    await event({ status: "DRAFT", settings: { allowPersonalEmail: true } });
    expect(await personalEmailOpen()).toBe(false);
  });
});

describeDb("kişisel e-posta: kayıt", () => {
  beforeAll(async () => {
    await event({ settings: { allowPersonalEmail: true } });
  });

  it("hesap kişisel adresle açılır, doğrulama kişisel adrese gider; okul adresi ve numara beyan olarak saklanır", async () => {
    const prisma = await db();
    const r = await registerPersonal();
    const u = await prisma.user.findUniqueOrThrow({ where: { id: r.userId } });
    expect(u).toMatchObject({ email: r.email, schoolEmail: r.schoolEmail, claimedStudentNumber: r.studentNumber, studentNumber: null, emailVerifiedAt: null });
    expect(await prisma.emailMessage.count({ where: { to: r.email, kind: "account.verify" } })).toBe(1);
    expect(await prisma.emailMessage.count({ where: { to: r.schoolEmail } })).toBe(0);
    const log = await prisma.auditLog.findFirstOrThrow({ where: { entityId: r.userId, action: "account.personal_email_registered" } });
    // Denetim kaydında okul adresi değil, yalnızca alan adı vardır.
    expect(log.after).toEqual({ schoolEmailDomain: SCHOOL, studentVerified: false });
  });

  it("okul adresinin alan adı bugünkü kuralla denetlenir; okul alan adındaki adres kişisel adres olamaz", async () => {
    const { ValidationError } = await import("@/lib/errors");
    const wrong = registerPersonal({ schoolEmail: remember(`ogr-${tag()}@baska-okul.edu.tr`) });
    await expect(wrong).rejects.toBeInstanceOf(ValidationError);
    await expect(registerPersonal({ schoolEmail: remember(`ogr-${tag()}@kotu-${SCHOOL}`) })).rejects.toMatchObject({
      fieldErrors: { schoolEmail: [expect.stringContaining(`@${SCHOOL}`)] },
    });
    await expect(registerPersonal({ email: schoolEmail() })).rejects.toMatchObject({ fieldErrors: { email: [expect.any(String)] } });
  });

  it("aynı okul adresi ya da öğrenci numarasıyla ikinci hesap açılmaz; hata hangi bilginin kimde olduğunu söylemez", async () => {
    const { PERSONAL_REGISTER_CONFLICT } = await import("@/modules/accounts/personal-email-rules");
    const { createUser } = await import("./helpers");
    const prisma = await db();
    const first = await registerPersonal();
    const message = (p: Promise<unknown>) => p.then(() => "", (e: Error) => e.message);

    const sameSchool = await message(registerPersonal({ schoolEmail: first.schoolEmail }));
    const sameNumber = await message(registerPersonal({ studentNumber: first.studentNumber }));
    const samePersonal = await message(registerPersonal({ email: first.email }));
    // Okul adresi normal yoldan açılmış bir hesabın adresiyse ya da numara bir hesabın numarasıysa da aynı.
    const owner = await createUser();
    const ownerNumber = studentNo();
    await prisma.user.update({ where: { id: owner.id }, data: { studentNumber: ownerNumber } });
    const schoolIsAccount = await message(registerPersonal({ schoolEmail: owner.email }));
    const numberIsAccount = await message(registerPersonal({ studentNumber: ownerNumber }));
    await cleanupUsers([owner.id]);

    for (const m of [sameSchool, sameNumber, samePersonal, schoolIsAccount, numberIsAccount]) expect(m).toBe(PERSONAL_REGISTER_CONFLICT);
    expect(await prisma.user.count({ where: { OR: [{ schoolEmail: first.schoolEmail }, { claimedStudentNumber: first.studentNumber }] } })).toBe(1);
  });

  it("başkasının okul adresini yazan biri, adresin gerçek sahibinin okul e-postasıyla normal kaydını kilitleyemez", async () => {
    const { registerStudent, verifyEmail } = await import("@/modules/accounts/register");
    const prisma = await db();
    const victim = schoolEmail();
    const number = studentNo();
    await registerPersonal({ schoolEmail: victim, studentNumber: number });

    const { userId } = await registerStudent({ name: "Gerçek Sahip", email: victim, newPassword: PASSWORD, confirmPassword: PASSWORD }, APP, newIp());
    expect(await prisma.emailMessage.count({ where: { to: victim, kind: "account.verify" } })).toBe(1);
    // Gerçek sahip adresini doğrular; beyan edilen numarayla da başvurabilir (numara beyanı kilitlemez).
    const token = (await prisma.emailMessage.findFirstOrThrow({ where: { to: victim, kind: "account.verify" } })).text.match(/token=([^\s&]+)/)![1];
    await verifyEmail(decodeURIComponent(token));
    const ev = await event({ settings: { allowPersonalEmail: true } });
    const app = await apply(ev.id, userId, number);
    expect(app.studentNumber).toBe(number);
    expect((await prisma.user.findUniqueOrThrow({ where: { id: userId } })).studentNumber).toBe(number);
  });

  it("kişisel e-posta yolu kayıt hız sınırını öğrenci ve ekip kaydıyla paylaşır", async () => {
    const { RateLimitError } = await import("@/lib/errors");
    const { registerStudent } = await import("@/modules/accounts/register");
    const ip = newIp();
    for (let i = 0; i < 3; i++) await registerPersonal({}, ip);
    await registerStudent({ name: "Okul Öğrencisi", email: schoolEmail(), newPassword: PASSWORD, confirmPassword: PASSWORD }, APP, ip);
    await expect(registerStudent({ name: "Ad Soyad", email: remember(`x-${tag()}@baska.example`), newPassword: PASSWORD, confirmPassword: PASSWORD }, APP, ip)).rejects.toThrow(/öğrenci e-posta/);
    await expect(registerPersonal({}, ip)).rejects.toBeInstanceOf(RateLimitError);
  });
});

describeDb("kişisel e-posta: başvuru ve öğrencilik doğrulaması", () => {
  it("yalnızca ayarı açık etkinliğe başvurabilir; numara beyanla aynı olmalı ve hesaba yazılmaz", async () => {
    const { PERSONAL_NOT_ALLOWED } = await import("@/modules/applications/eligibility");
    const prisma = await db();
    const open = await event({ settings: { allowPersonalEmail: true } });
    const closed = await event();
    const other = await event({ settings: { allowPersonalEmail: true, allowedEmailDomain: "baska-okul.edu.tr" } });
    const r = await verifiedPersonal();

    await expect(apply(closed.id, r.userId, r.studentNumber)).rejects.toThrow(PERSONAL_NOT_ALLOWED);
    await expect(apply(other.id, r.userId, r.studentNumber)).rejects.toThrow(/@baska-okul\.edu\.tr/);
    await expect(apply(open.id, r.userId, studentNo())).rejects.toMatchObject({ fieldErrors: { studentNumber: [expect.stringContaining(r.studentNumber)] } });

    const app = await apply(open.id, r.userId, r.studentNumber);
    expect(app).toMatchObject({ status: "SUBMITTED", studentVerifiedAt: null, studentNumber: r.studentNumber });
    expect(app.transcriptFileId).toBeTruthy();
    expect((await prisma.user.findUniqueOrThrow({ where: { id: r.userId } })).studentNumber).toBeNull();
  });

  it("e-postası doğrulanmamış kişisel hesap başvuramaz", async () => {
    const ev = await event({ settings: { allowPersonalEmail: true } });
    const r = await registerPersonal();
    await expect(apply(ev.id, r.userId, r.studentNumber)).rejects.toThrow(/e-posta adresinizi doğrulamalısınız/);
  });

  it("doğrulanmadan kabul, asil ya da yedek yapılamaz (sunucu); doğrulanınca kabul edilir; onay sonra kaldırılamaz", async () => {
    const { manualDecision, applyRankingResults } = await import("@/modules/applications/selection-service");
    const { verifyStudent } = await import("@/modules/applications/evaluation");
    const { STUDENT_NOT_VERIFIED, UNVERIFY_BLOCKED } = await import("@/modules/accounts/personal-email-rules");
    const prisma = await db();
    const ev = await event({ settings: { allowPersonalEmail: true } });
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
    const ev = await event({ settings: { allowPersonalEmail: true } });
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
    const ev = await event({ settings: { allowPersonalEmail: true } });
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
    const ev = await event({ settings: { allowPersonalEmail: true, programmerQuota: 1 } });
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
    const ev = await event({ settings: { allowPersonalEmail: true } });
    const { actor } = await member(ev.id, "ORGANIZER");
    const { application: a } = await application(ev.id);
    await manualDecision(actor, a.id, "ACCEPT", "Elle karar: gerekçe yazıldı", APP);
    expect((await prisma.application.findUniqueOrThrow({ where: { id: a.id } })).status).toBe("ACCEPTED");
  });

  it("kişisel hesap profilden öğrenci numarasını değiştiremez", async () => {
    const { updateProfile } = await import("@/modules/accounts/profile");
    const prisma = await db();
    const r = await verifiedPersonal();
    const ev = await event({ settings: { allowPersonalEmail: true } });
    await apply(ev.id, r.userId, r.studentNumber);
    await updateProfile(r.userId, { name: "Yeni Ad Soyad", phone: null, studentNumber: studentNo() });
    expect(await prisma.user.findUniqueOrThrow({ where: { id: r.userId } })).toMatchObject({ name: "Yeni Ad Soyad", studentNumber: null, claimedStudentNumber: r.studentNumber });
  });
});

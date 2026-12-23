// Kritik kabul testleri 01–04: başvuru ve kabul.
// Gerçek PostgreSQL üzerinde servis katmanı çalışır. Yalnızca dosya deposu (S3/MinIO) taklit edilir;
// dosya imza kontrolü, kota ve veritabanı kuralları gerçektir.

import { afterAll, expect, it, vi } from "vitest";
import { db, describeDb } from "../helpers";
import { application, cleanup, event, member, user } from "./fixtures";

vi.mock("@/lib/storage/s3", async (orig) => ({ ...(await orig<typeof import("@/lib/storage/s3")>()), putObject: vi.fn(async () => undefined) }));

afterAll(cleanup);

const REASON = "Kabul testi: elle karar gerekçesi";
const APP_URL = "http://test.local";

describeDb("KT-01 Mükerrer başvuru engellenir", () => {
  it("aynı anda gönderilen iki başvurudan yalnızca biri kayıt olur; veritabanı ikinci kaydı reddeder", async () => {
    const { submitApplication } = await import("@/modules/applications/service");
    const { applicationSchema } = await import("@/modules/applications/application.schema");
    const prisma = await db();
    const e = await event();
    const u = await user();
    await prisma.user.update({ where: { id: u.id }, data: { emailVerifiedAt: new Date() } });
    const dept = await prisma.department.create({
      data: { name: "KT01 Bölüm", faculty: { create: { name: `KT01 Fakülte ${u.id.slice(-6)}` } } },
    });
    const input = applicationSchema.parse({
      fullName: "Deniz Kaya",
      studentNumber: "2026990011",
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
    const pdf = () => {
      const fd = new FormData();
      fd.set("transcript", new File([new TextEncoder().encode("%PDF-1.4\n%âãÏÓ\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF")], "t.pdf", { type: "application/pdf" }));
      return fd;
    };
    const authUser = { id: u.id, email: u.email, name: u.name, isActive: true, isSystemAdmin: false, mustChangePassword: false };

    const results = await Promise.allSettled([
      submitApplication({ user: authUser, eventId: e.id, input, formData: pdf(), appUrl: APP_URL }),
      submitApplication({ user: authUser, eventId: e.id, input, formData: pdf(), appUrl: APP_URL }),
    ]);
    const created = results.filter((r) => r.status === "fulfilled" && r.value.created);
    expect(created).toHaveLength(1);
    for (const r of results) if (r.status === "rejected") expect(String(r.reason)).toMatch(/zaten|başvurunuz/i);
    expect(await prisma.application.count({ where: { eventId: e.id, userId: u.id } })).toBe(1);

    // Doğrudan ikinci kayıt da veritabanı kuralına takılır.
    const first = await prisma.application.findFirstOrThrow({ where: { eventId: e.id, userId: u.id } });
    const copy: Record<string, unknown> = { ...first, gpa: Number(first.gpa) };
    delete copy.id;
    delete copy.submittedAt;
    delete copy.updatedAt;
    await expect(prisma.application.create({ data: copy as never })).rejects.toThrow(/Unique constraint/);
    // Bu testin kendi bölümü ve yüklenen transkript kaydı.
    await prisma.application.deleteMany({ where: { eventId: e.id } });
    await prisma.fileObject.deleteMany({ where: { uploadedById: u.id } });
    await prisma.department.delete({ where: { id: dept.id } });
    await prisma.faculty.delete({ where: { id: dept.facultyId } });
  });
});

describeDb("KT-02 Son kontenjan için iki eş zamanlı kabul kotayı aşmaz", () => {
  it("kontenjan 1 iken aynı anda verilen iki kabulden biri reddedilir", async () => {
    const { manualDecision, QUOTA_FULL } = await import("@/modules/applications/selection-service");
    const prisma = await db();
    const e = await event({ settings: { programmerQuota: 1 } });
    const { actor } = await member(e.id, "ORGANIZER");
    const a = await application(e.id);
    const b = await application(e.id);

    const results = await Promise.allSettled([
      manualDecision(actor, a.application.id, "ACCEPT", REASON, APP_URL),
      manualDecision(actor, b.application.id, "ACCEPT", REASON, APP_URL),
    ]);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    const rejected = results.find((r) => r.status === "rejected") as PromiseRejectedResult;
    expect(rejected.reason.message).toBe(QUOTA_FULL);
    expect(await prisma.application.count({ where: { eventId: e.id, status: { in: ["ACCEPTED", "CONFIRMED"] } } })).toBe(1);
  });

  it("onaylanmış (CONFIRMED) yer de kontenjandan sayılır", async () => {
    const { manualDecision, QUOTA_FULL } = await import("@/modules/applications/selection-service");
    const e = await event({ settings: { programmerQuota: 1 } });
    const { actor } = await member(e.id, "ORGANIZER");
    await application(e.id, { status: "CONFIRMED" });
    const b = await application(e.id);
    await expect(manualDecision(actor, b.application.id, "ACCEPT", REASON, APP_URL)).rejects.toThrow(QUOTA_FULL);
  });
});

describeDb("KT-03 Önceki ret tanınır", () => {
  it("önceki yıl reddedilen öğrenci bu yıl tanınır ve ek puan alır; sonraki yılın kaydı geçmiş sayılmaz", async () => {
    const { loadEvaluation } = await import("@/modules/applications/evaluation");
    const prev = await event({ year: 2026, status: "ARCHIVED" });
    const later = await event({ year: 2028 });
    const now = await event({ year: 2027 });
    await application(prev.id, { studentNumber: "2026000301", status: "REJECTED" });
    await application(later.id, { studentNumber: "2026000302", status: "REJECTED" });
    const rejectedBefore = await application(now.id, { studentNumber: "2026000301" });
    const rejectedLater = await application(now.id, { studentNumber: "2026000302" });
    const fresh = await application(now.id, { studentNumber: "2026000303" });

    const { rows } = await loadEvaluation(now.id);
    const by = (id: string) => rows.find((r) => r.application.id === id)!;
    expect(by(rejectedBefore.application.id).previouslyRejected).toBe(true);
    expect(by(rejectedLater.application.id).previouslyRejected).toBe(false);
    expect(by(fresh.application.id).previouslyRejected).toBe(false);
    // Aynı not ortalamasıyla, önceden reddedilen adayın toplam puanı daha yüksektir.
    expect(by(rejectedBefore.application.id).score.total).toBeGreaterThan(by(fresh.application.id).score.total);
  });
});

describeDb("KT-04 E-posta hatasında kabul kaydı korunur ve tekrar gönderilir", () => {
  it("SMTP hatası kabulü geri almaz; e-posta FAILED olarak kalır ve yeniden gönderilir", async () => {
    const { manualDecision } = await import("@/modules/applications/selection-service");
    const { sendQueuedEmails, resendEmail } = await import("@/lib/mail/queue");
    const prisma = await db();
    const e = await event({ settings: { programmerQuota: 5 } });
    const { actor } = await member(e.id, "ORGANIZER");
    const a = await application(e.id);
    await manualDecision(actor, a.application.id, "ACCEPT", REASON, APP_URL);

    const mail = await prisma.emailMessage.findFirstOrThrow({ where: { eventId: e.id, kind: "application.accepted" } });
    // Kuyrukta başka testlerin e-postası olabilir: yalnızca bu e-postayı gönderen bir taklit SMTP.
    const failing = { send: vi.fn(async (m: { to: string }) => { if (m.to === a.user.email) throw new Error("SMTP bağlantısı reddedildi"); }) };
    await sendQueuedEmails(failing, { limit: 500 });

    const afterFail = await prisma.emailMessage.findUniqueOrThrow({ where: { id: mail.id } });
    expect(afterFail).toMatchObject({ status: "FAILED", attempts: 1, lastError: "SMTP bağlantısı reddedildi" });
    expect(afterFail.sendAfter.getTime()).toBeGreaterThan(Date.now());
    expect((await prisma.application.findUniqueOrThrow({ where: { id: a.application.id } })).status).toBe("ACCEPTED");

    // Organizatörün "yeniden gönder" düğmesi ve sıradaki çalıştırma.
    expect(await resendEmail(mail.id, e.id)).toBe(true);
    const sentTo: string[] = [];
    await sendQueuedEmails({ send: async (m) => void sentTo.push(m.to) }, { limit: 500 });
    expect(sentTo).toContain(a.user.email);
    expect(await prisma.emailMessage.findUniqueOrThrow({ where: { id: mail.id } })).toMatchObject({ status: "SENT", lastError: null });
    // Başka etkinliğin e-postası bu etkinlikten yeniden gönderilemez.
    const other = await event();
    expect(await resendEmail(mail.id, other.id)).toBe(false);
  });
  it("sunucu gönderim sırasında kapanırsa e-posta süre dolunca yeniden denenir; gönderilirken ikinci kez alınmaz", async () => {
    const { enqueueEmail, prismaQueueStore, resendEmail, sendQueuedEmails } = await import("@/lib/mail/queue");
    const { SENDING_TIMEOUT_MS } = await import("@/lib/mail/queue-core");
    const prisma = await db();
    const e = await event();
    const to = `yarim-${e.id}@int.gamejam.local`;
    await enqueueEmail({ kind: "test", eventId: e.id, to, subject: "s", text: "t" });
    const mail = await prisma.emailMessage.findFirstOrThrow({ where: { eventId: e.id } });

    // Sahiplenildi, sonra sunucu kapandı: sonuç hiç yazılmadı.
    expect(await prismaQueueStore.claim(mail, new Date(Date.now() + SENDING_TIMEOUT_MS))).toBe(true);
    const sentTo: string[] = [];
    const mailer = { send: async (m: { to: string }) => void sentTo.push(m.to) };
    await sendQueuedEmails(mailer, { limit: 500 });
    expect(sentTo).not.toContain(to);
    expect(await resendEmail(mail.id, e.id)).toBe(false);

    // Süre doldu: aynı anda çalışan iki işten yalnızca biri devralır.
    await prisma.emailMessage.update({ where: { id: mail.id }, data: { sendAfter: new Date(Date.now() - 1000) } });
    await Promise.all([sendQueuedEmails(mailer, { limit: 500 }), sendQueuedEmails(mailer, { limit: 500 })]);
    expect(sentTo.filter((x) => x === to)).toHaveLength(1);
    expect(await prisma.emailMessage.findUniqueOrThrow({ where: { id: mail.id } })).toMatchObject({ status: "SENT", attempts: 2 });

    // Deneme hakkı bitmişken yarım kaldıysa otomatik denenmez, organizatör elle gönderebilir.
    await prisma.emailMessage.update({ where: { id: mail.id }, data: { status: "SENDING", attempts: 5, sendAfter: new Date(Date.now() - 1000) } });
    await sendQueuedEmails(mailer, { limit: 500 });
    expect(sentTo.filter((x) => x === to)).toHaveLength(1);
    expect(await resendEmail(mail.id, e.id)).toBe(true);
  });
});

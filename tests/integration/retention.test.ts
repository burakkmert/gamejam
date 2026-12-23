// Veri saklama işi: süresi dolan başvurunun transkripti depodan silinir, telefonu ve özel notları temizlenir;
// süresi dolmayan etkinliğe dokunulmaz; depo erişilemezse kayıt işaretlenmez (sonra yeniden denenir).

import { afterAll, beforeEach, expect, it, vi } from "vitest";
import { db, describeDb } from "./helpers";
import { application, cleanup, event, user } from "./acceptance/fixtures";

const deleted: string[] = [];
let storageDown = false;
vi.mock("@/lib/storage/s3", async (orig) => ({
  ...(await orig<typeof import("@/lib/storage/s3")>()),
  deleteObject: vi.fn(async (_bucket: string, key: string) => {
    if (storageDown) throw new Error("depo erişilemiyor");
    deleted.push(key);
  }),
}));

afterAll(cleanup);
beforeEach(() => {
  deleted.length = 0;
  storageDown = false;
});

const DAY = 86_400_000;
const daysAgo = (d: number) => new Date(Date.now() - d * DAY);
const pastPhases = (endedDaysAgo: number) => ({
  APPLICATION: [daysAgo(endedDaysAgo + 60), daysAgo(endedDaysAgo + 40)] as [Date, Date],
  RESULTS: [daysAgo(endedDaysAgo + 5), daysAgo(endedDaysAgo)] as [Date, Date],
});

describeDb("Veri saklama işi", () => {
  it("180 günü geçen etkinlikte transkript, telefon ve özel not silinir; öğrenci numarası ve karar kalır", async () => {
    const { purgeExpiredData } = await import("@/modules/retention/service");
    const prisma = await db();
    const old = await event({ status: "ARCHIVED", phases: pastPhases(200) });
    const recent = await event({ status: "ARCHIVED", phases: pastPhases(30) });
    const { application: a } = await application(old.id, { status: "REJECTED", studentNumber: "2025000111" });
    const { application: b } = await application(recent.id);
    const reviewer = await user();
    await prisma.applicationReview.create({
      data: { applicationId: a.id, reviewerId: reviewer.id, portfolio: 3, experience: 3, tech: 3, motivation: 3, privateNote: "Gizli değerlendirme notu" },
    });

    const result = await purgeExpiredData();
    expect(result.applications).toBe(1);
    expect(result.transcriptsPurged).toBe(1);

    const after = await prisma.application.findUniqueOrThrow({ where: { id: a.id }, include: { transcriptFile: true, reviews: true } });
    expect(after.phone).toBe("");
    expect(after.personalDataPurgedAt).not.toBeNull();
    expect(after.studentNumber).toBe("2025000111");
    expect(after.status).toBe("REJECTED");
    expect(after.transcriptFile.purgedAt).not.toBeNull();
    expect(after.transcriptFile.deletedAt).not.toBeNull();
    expect(deleted).toEqual([after.transcriptFile.storageKey]);
    expect(after.reviews[0]!.privateNote).toBe("");
    expect(after.reviews[0]!.portfolio).toBe(3);

    // Yeni biten etkinliğe dokunulmaz.
    const untouched = await prisma.application.findUniqueOrThrow({ where: { id: b.id }, include: { transcriptFile: true } });
    expect(untouched.phone).not.toBe("");
    expect(untouched.personalDataPurgedAt).toBeNull();
    expect(untouched.transcriptFile.purgedAt).toBeNull();

    // İkinci çalıştırma bir şey yapmaz (idempotent) ve işlem denetim kaydına yazılır.
    expect((await purgeExpiredData()).applications).toBe(0);
    expect(await prisma.auditLog.count({ where: { action: "retention.purged" } })).toBeGreaterThanOrEqual(1);
  });

  it("depo erişilemezse başvuru işaretlenmez ve sonraki çalıştırmada silinir", async () => {
    const { purgeExpiredData } = await import("@/modules/retention/service");
    const prisma = await db();
    const old = await event({ status: "ARCHIVED", phases: pastPhases(365) });
    const { application: a } = await application(old.id);

    storageDown = true;
    const failed = await purgeExpiredData();
    expect(failed.storageErrors).toBeGreaterThan(0);
    expect((await prisma.application.findUniqueOrThrow({ where: { id: a.id } })).personalDataPurgedAt).toBeNull();

    storageDown = false;
    await purgeExpiredData();
    const after = await prisma.application.findUniqueOrThrow({ where: { id: a.id } });
    expect(after.personalDataPurgedAt).not.toBeNull();
    expect(after.phone).toBe("");
  });

  it("silinen dosya 7 gün sonra depodan kalıcı silinir; eski e-posta ve kullanılmış bağlantılar temizlenir", async () => {
    const { purgeExpiredData } = await import("@/modules/retention/service");
    const prisma = await db();
    const u = await user();
    const fresh = await prisma.fileObject.create({
      data: { bucket: "PUBLIC", storageKey: `ret/${u.id}/yeni`, originalName: "a.jpg", mimeType: "image/jpeg", sizeBytes: 1, sha256: "x", uploadedById: u.id, deletedAt: daysAgo(2) },
    });
    const stale = await prisma.fileObject.create({
      data: { bucket: "PUBLIC", storageKey: `ret/${u.id}/eski`, originalName: "b.jpg", mimeType: "image/jpeg", sizeBytes: 1, sha256: "x", uploadedById: u.id, deletedAt: daysAgo(10) },
    });
    const oldMail = await prisma.emailMessage.create({ data: { kind: "test", to: u.email, subject: "s", text: "t", status: "SENT", createdAt: daysAgo(40) } });
    const newMail = await prisma.emailMessage.create({ data: { kind: "test", to: u.email, subject: "s", text: "t", status: "SENT" } });
    const pending = await prisma.emailMessage.create({ data: { kind: "test", to: u.email, subject: "s", text: "t", status: "PENDING", createdAt: daysAgo(40) } });
    await prisma.authToken.create({ data: { userId: u.id, type: "PASSWORD_RESET", tokenHash: `ret-${u.id}`, expiresAt: daysAgo(35), createdAt: daysAgo(36) } });

    const r = await purgeExpiredData();
    expect(r.deletedFilesPurged).toBeGreaterThanOrEqual(1);
    expect((await prisma.fileObject.findUniqueOrThrow({ where: { id: stale.id } })).purgedAt).not.toBeNull();
    expect((await prisma.fileObject.findUniqueOrThrow({ where: { id: fresh.id } })).purgedAt).toBeNull();
    expect(deleted).toContain(stale.storageKey);
    expect(deleted).not.toContain(fresh.storageKey);
    expect(await prisma.emailMessage.findUnique({ where: { id: oldMail.id } })).toBeNull();
    expect(await prisma.emailMessage.findUnique({ where: { id: newMail.id } })).not.toBeNull();
    // Gönderilmemiş e-posta yaşı ne olursa olsun silinmez.
    expect(await prisma.emailMessage.findUnique({ where: { id: pending.id } })).not.toBeNull();
    expect(await prisma.authToken.count({ where: { userId: u.id } })).toBe(0);
    await prisma.emailMessage.deleteMany({ where: { to: u.email } });
    await prisma.fileObject.deleteMany({ where: { uploadedById: u.id } });
  });
});

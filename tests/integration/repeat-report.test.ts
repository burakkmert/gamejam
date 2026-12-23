import { randomUUID } from "node:crypto";
import { afterAll, expect, it } from "vitest";
import { cleanupUsers, createUser, db, describeDb } from "./helpers";

const users: string[] = [];
const events: string[] = [];
const files: string[] = [];
let facultyId: string | null = null;

afterAll(async () => {
  const prisma = await db();
  await prisma.application.deleteMany({ where: { eventId: { in: events } } });
  await prisma.event.deleteMany({ where: { id: { in: events } } });
  await prisma.fileObject.deleteMany({ where: { id: { in: files } } });
  if (facultyId) {
    await prisma.department.deleteMany({ where: { facultyId } });
    await prisma.faculty.delete({ where: { id: facultyId } });
  }
  await cleanupUsers(users);
});

describeDb("tekrar başvuru raporu (veritabanı)", () => {
  it("önceki yıllardaki başvuruları öğrenci numarasıyla eşler; sonraki yılları ve aynı etkinliği saymaz", async () => {
    const { loadRepeatReport } = await import("@/modules/reports/service");
    const { DEFAULT_SCORING_CONFIG } = await import("@/modules/applications/scoring/types");
    const prisma = await db();
    const tag = randomUUID().slice(0, 8);

    const faculty = await prisma.faculty.create({ data: { name: `Test Fakültesi ${tag}` } });
    facultyId = faculty.id;
    const dept = await prisma.department.create({ data: { name: "Test Bölümü", facultyId: faculty.id } });
    const event = async (year: number) => {
      const e = await prisma.event.create({
        data: {
          slug: `tekrar-${year}-${tag}`,
          name: `Tekrar ${year}`,
          year,
          settings: { create: { allowedEmailDomain: "ogr.gamejam.local", scoringWeights: DEFAULT_SCORING_CONFIG.weights } },
        },
      });
      events.push(e.id);
      return e;
    };
    const [y2025, y2026, y2027, y2028] = [await event(2025), await event(2026), await event(2027), await event(2028)];

    const apply = async (eventId: string, studentNumber: string, status: string, category: "PROGRAMMER" | "DESIGNER" = "PROGRAMMER") => {
      const u = await createUser();
      users.push(u.id);
      const f = await prisma.fileObject.create({
        data: { bucket: "PRIVATE", storageKey: `test/${randomUUID()}`, originalName: "t.pdf", mimeType: "application/pdf", sizeBytes: 1, sha256: "x" },
      });
      files.push(f.id);
      await prisma.application.create({
        data: {
          eventId,
          userId: u.id,
          category,
          status: status as never,
          fullName: u.name,
          studentNumber,
          phone: "05320000000",
          facultyId: faculty.id,
          departmentId: dept.id,
          grade: 2,
          gpa: 3.1,
          transcriptFileId: f.id,
        },
      });
    };
    const sn = (n: number) => `${tag.replace(/\D/g, "").padEnd(4, "7").slice(0, 4)}${n}`;

    // Geçmiş: A 2025'te katıldı, B 2026'da reddedildi, C 2026'da çekildi, D yalnızca 2028'de (gelecek) başvurdu.
    await apply(y2025.id, sn(1), "CONFIRMED");
    await apply(y2026.id, sn(2), "REJECTED");
    await apply(y2026.id, sn(3), "WITHDRAWN");
    await apply(y2028.id, sn(4), "CONFIRMED");
    // 2027 başvuruları.
    await apply(y2027.id, sn(1), "CONFIRMED");
    await apply(y2027.id, sn(2), "ACCEPTED");
    await apply(y2027.id, sn(3), "REJECTED", "DESIGNER");
    await apply(y2027.id, sn(4), "REJECTED");
    await apply(y2027.id, sn(5), "SUBMITTED", "DESIGNER");

    const r = await loadRepeatReport(y2027.id, {});
    const by = Object.fromEntries(r.rows.map((x) => [x.key, x.count]));
    expect(by).toEqual({ first: 2, prevParticipated: 1, prevRejected: 1, prevOther: 1 });
    expect(r.repeat).toBe(3);

    // Alan filtresi: yalnızca tasarımcılar (C daha önce başvurmuş, E ilk kez).
    const designers = await loadRepeatReport(y2027.id, { category: "DESIGNER" });
    expect(Object.fromEntries(designers.rows.map((x) => [x.key, x.count]))).toEqual({ first: 1, prevParticipated: 0, prevRejected: 0, prevOther: 1 });
  });
});

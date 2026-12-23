// Ölçümlü eş zamanlılık testi: çok sayıda öğrenci aynı anda başvurur, takımlar aynı anda sürüm yükler.
// Gerçek PostgreSQL ve gerçek servis katmanı çalışır (yalnızca dosya deposu taklit edilir).
// Hem doğruluk (kayıp/mükerrer kayıt yok, sürüm numaraları çakışmaz) hem süre ölçülür;
// ölçümler reports/perf-service.json dosyasına yazılır ve test raporuna eklenir.

import { mkdirSync, writeFileSync } from "node:fs";
import { afterAll, expect, it, vi } from "vitest";
import { db, describeDb } from "../helpers";
import { cleanup, event, game, hoursFromNow, member, team, user } from "../acceptance/fixtures";

vi.mock("@/lib/storage/s3", async (orig) => ({ ...(await orig<typeof import("@/lib/storage/s3")>()), putObject: vi.fn(async () => undefined) }));

const APPLICANTS = Number(process.env.PERF_APPLICANTS ?? 40);
const TEAMS = Number(process.env.PERF_TEAMS ?? 10);
const VERSIONS_PER_TEAM = 5;
// Servis düzeyi eşikleri (tek işlem, eş zamanlı yük altında).
const APPLY_P95_MS = 2500;
const VERSION_P95_MS = 1500;

const measurements: Record<string, unknown> = {};

afterAll(async () => {
  await cleanup();
  mkdirSync("reports", { recursive: true });
  writeFileSync("reports/perf-service.json", JSON.stringify({ date: new Date().toISOString(), ...measurements }, null, 2));
});

function summarize(times: number[], wallMs: number) {
  const sorted = [...times].sort((a, b) => a - b);
  const at = (p: number) => Math.round(sorted[Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1))] ?? 0);
  return { count: sorted.length, wallMs: Math.round(wallMs), perSecond: Math.round((sorted.length / (wallMs / 1000)) * 10) / 10, p50: at(50), p95: at(95), max: at(100) };
}

async function timed<T>(times: number[], work: () => Promise<T>): Promise<T> {
  const started = performance.now();
  try {
    return await work();
  } finally {
    times.push(performance.now() - started);
  }
}

describeDb("Eş zamanlı başvuru (ölçümlü)", () => {
  it(`${APPLICANTS} öğrenci aynı anda başvurur; her biri tam bir kez kaydedilir`, { timeout: 120_000 }, async () => {
    const { submitApplication } = await import("@/modules/applications/service");
    const { applicationSchema } = await import("@/modules/applications/application.schema");
    const prisma = await db();
    const e = await event();
    const dept = await prisma.department.create({
      data: { name: "Perf Bölüm", faculty: { create: { name: `Perf Fakülte ${e.id.slice(-6)}` } } },
    });
    const users = await Promise.all(Array.from({ length: APPLICANTS }, () => user()));
    await prisma.user.updateMany({ where: { id: { in: users.map((u) => u.id) } }, data: { emailVerifiedAt: new Date() } });

    const input = (i: number) =>
      applicationSchema.parse({
        fullName: `Perf Öğrenci ${i}`,
        studentNumber: String(2026500000 + i),
        phone: "05321112233",
        departmentId: dept.id,
        grade: "2",
        gpa: "3,0",
        category: i % 3 === 0 ? "DESIGNER" : "PROGRAMMER",
        githubUrl: "",
        portfolioUrl: "",
        experience: "",
        technologies: "",
        motivation: "Eş zamanlı başvuru ölçümü için örnek motivasyon metni.",
      });
    const pdf = () => {
      const fd = new FormData();
      fd.set("transcript", new File([new TextEncoder().encode("%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF")], "t.pdf", { type: "application/pdf" }));
      return fd;
    };

    const times: number[] = [];
    const started = performance.now();
    const results = await Promise.allSettled(
      users.map((u, i) =>
        timed(times, () =>
          submitApplication({
            user: { id: u.id, email: u.email, name: u.name, isActive: true, isSystemAdmin: false, mustChangePassword: false },
            eventId: e.id,
            input: input(i),
            formData: pdf(),
            appUrl: "http://test.local",
          }),
        ),
      ),
    );
    const wall = performance.now() - started;

    const failed = results.filter((r) => r.status === "rejected");
    expect(failed.map((r) => String((r as PromiseRejectedResult).reason))).toEqual([]);
    expect(await prisma.application.count({ where: { eventId: e.id } })).toBe(APPLICANTS);
    const distinct = await prisma.application.groupBy({ by: ["userId"], where: { eventId: e.id } });
    expect(distinct).toHaveLength(APPLICANTS);

    const s = summarize(times, wall);
    measurements.applications = { ...s, limitP95Ms: APPLY_P95_MS };
    expect(s.p95).toBeLessThan(APPLY_P95_MS);

    await prisma.application.deleteMany({ where: { eventId: e.id } });
    await prisma.fileObject.deleteMany({ where: { uploadedById: { in: users.map((u) => u.id) } } });
    await prisma.department.delete({ where: { id: dept.id } });
    await prisma.faculty.delete({ where: { id: dept.facultyId } });
  });
});

describeDb("Eş zamanlı oyun teslimi (ölçümlü)", () => {
  it(`${TEAMS} takım aynı anda ${VERSIONS_PER_TEAM}'er sürüm yükler; sürüm numaraları çakışmaz`, { timeout: 120_000 }, async () => {
    const { addLinkVersion } = await import("@/modules/games/service");
    const prisma = await db();
    const e = await event({ phases: { COMPETITION: [hoursFromNow(-2), hoursFromNow(24)] } });

    const teams = [];
    for (let i = 0; i < TEAMS; i++) {
      const m = await member(e.id, "PARTICIPANT");
      const t = await team(e.id, `Perf Takım ${i}`, [{ userId: m.user.id }]);
      const g = await game(e.id, t.id, "DRAFT");
      teams.push({ actor: m.actor, teamId: t.id, gameId: g.id });
    }

    const times: number[] = [];
    const started = performance.now();
    const jobs = teams.flatMap((t) =>
      Array.from({ length: VERSIONS_PER_TEAM }, (_, n) =>
        timed(times, () => addLinkVersion(t.actor, t.teamId, { linkUrl: `https://example.org/oyun/${t.gameId}/${n}`, note: `Sürüm ${n}` })),
      ),
    );
    const results = await Promise.allSettled(jobs);
    const wall = performance.now() - started;

    expect(results.filter((r) => r.status === "rejected").map((r) => String((r as PromiseRejectedResult).reason))).toEqual([]);
    for (const t of teams) {
      const numbers = (await prisma.gameVersion.findMany({ where: { gameId: t.gameId }, select: { number: true }, orderBy: { number: "asc" } })).map((v) => v.number);
      expect(numbers).toEqual(Array.from({ length: VERSIONS_PER_TEAM }, (_, i) => i + 1));
    }

    const s = summarize(times, wall);
    measurements.gameVersions = { ...s, teams: TEAMS, perTeam: VERSIONS_PER_TEAM, limitP95Ms: VERSION_P95_MS };
    expect(s.p95).toBeLessThan(VERSION_P95_MS);
  });
});

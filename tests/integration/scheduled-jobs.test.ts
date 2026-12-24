// Zamanlanmış işler (/api/cron/jobs) dakikada bir çalışır. Bir çalıştırma uzarsa sonraki onunla üst üste
// biner; bu testte işler hem aynı anda hem arka arkaya çalıştırılır ve hiçbir e-posta, hatırlatma ya da
// davet iki kez gitmez. Gerçek PostgreSQL; e-posta göndericisi ve dosya deposu taklit edilir.

import { afterAll, afterEach, expect, it, vi } from "vitest";
import { db, describeDb } from "./helpers";
import { application, cleanup, event, hoursFromNow } from "./acceptance/fixtures";

vi.mock("@/lib/storage/s3", async (orig) => ({
  ...(await orig<typeof import("@/lib/storage/s3")>()),
  putObject: vi.fn(async () => undefined),
  getObject: vi.fn(async () => null),
}));

// GitHub'a gerçekten gidilmez: her çağrı kaydedilir, hesap "bulunamadı" döner.
const githubCalls: string[] = [];
vi.mock("@/modules/applications/scoring/github-client", async (orig) => ({
  ...(await orig<typeof import("@/modules/applications/scoring/github-client")>()),
  fetchGithubProfile: vi.fn(async (username: string) => {
    githubCalls.push(username.toLowerCase());
    return { status: "not_found" as const };
  }),
}));

afterAll(cleanup);
afterEach(() => {
  vi.unstubAllEnvs();
});

const APP_URL = "http://test.local";

describeDb("Zamanlanmış işler üst üste ya da arka arkaya çalışınca bir şey iki kez gitmez", () => {
  it("süresi dolan davetin yerine tek yedek çağrılır, hatırlatma ve kuyruktaki e-posta birer kez gider", async () => {
    const { runScheduledJobs } = await import("@/modules/jobs/scheduled");
    const { enqueueEmail } = await import("@/lib/mail/queue");
    const prisma = await db();

    // Kontenjanı 1 olan etkinlik: kabul edilen adayın onay süresi dolmuş, sırada iki yedek var.
    const e = await event({ settings: { programmerQuota: 1 } });
    const lapsed = await application(e.id, { status: "ACCEPTED" });
    await prisma.application.update({ where: { id: lapsed.application.id }, data: { inviteExpiresAt: hoursFromNow(-1) } });
    const first = await application(e.id, { status: "RESERVE" });
    const second = await application(e.id, { status: "RESERVE" });
    await prisma.application.update({ where: { id: first.application.id }, data: { selectionRank: 1 } });
    await prisma.application.update({ where: { id: second.application.id }, data: { selectionRank: 2 } });

    // Başka bir etkinlikte onay süresi yarın dolacak davet: hatırlatma gider.
    const e2 = await event({ settings: { programmerQuota: 5 } });
    const pending = await application(e2.id, { status: "ACCEPTED" });
    await prisma.application.update({ where: { id: pending.application.id }, data: { inviteExpiresAt: hoursFromNow(12) } });

    // Kuyrukta bekleyen sıradan bir e-posta.
    const queuedTo = `kuyruk-${e.id}@int.gamejam.local`;
    await enqueueEmail({ kind: "test", eventId: e.id, to: queuedTo, subject: "Kuyruk", text: "t" });

    const sent: { to: string; subject: string }[] = [];
    const mailer = {
      async send(m: { to: string; subject: string }) {
        await new Promise((r) => setTimeout(r, 5)); // gönderim sürer; diğer çalıştırma bu arada araya girer
        sent.push({ to: m.to, subject: m.subject });
      },
    };

    // Üst üste iki çalıştırma, ardından iki çalıştırma daha.
    await Promise.all([runScheduledJobs(APP_URL, mailer), runScheduledJobs(APP_URL, mailer)]);
    await runScheduledJobs(APP_URL, mailer);
    await runScheduledJobs(APP_URL, mailer);

    const statuses = await prisma.application.findMany({ where: { eventId: e.id }, select: { id: true, status: true } });
    const statusOf = (id: string) => statuses.find((s) => s.id === id)?.status;
    expect(statusOf(lapsed.application.id)).toBe("EXPIRED");
    expect(statusOf(first.application.id)).toBe("ACCEPTED");
    expect(statusOf(second.application.id)).toBe("RESERVE");

    // Davet: boşalan yere yalnızca sıradaki yedek, bir kez.
    const inviteMails = await prisma.emailMessage.findMany({ where: { to: first.user.email } });
    expect(inviteMails).toHaveLength(1);
    expect(sent.filter((m) => m.to === first.user.email)).toHaveLength(1);
    expect(sent.filter((m) => m.to === second.user.email)).toHaveLength(0);

    // Hatırlatma: bir kayıt, bir e-posta.
    expect(await prisma.reminderLog.count({ where: { key: `invite:${pending.application.id}` } })).toBe(1);
    expect(sent.filter((m) => m.to === pending.user.email)).toHaveLength(1);

    // Kuyruktaki e-posta: bir kez gönderildi.
    expect(sent.filter((m) => m.to === queuedTo)).toHaveLength(1);
    expect(await prisma.emailMessage.findFirstOrThrow({ where: { to: queuedTo } })).toMatchObject({ status: "SENT", attempts: 1 });

    // Bu etkinliklerin bütün e-postaları gönderildi ve her biri tam bir kez.
    const ours = await prisma.emailMessage.findMany({ where: { eventId: { in: [e.id, e2.id] } } });
    for (const row of ours) {
      expect(row.status).toBe("SENT");
      expect(sent.filter((m) => m.to === row.to && m.subject === row.subject)).toHaveLength(1);
    }
  });

  it("aynı anda iki davetin süresi dolarsa iki çalıştırma aynı yedeği seçse de iki yer de dolar", async () => {
    const { runScheduledJobs } = await import("@/modules/jobs/scheduled");
    const prisma = await db();
    const e = await event({ settings: { programmerQuota: 2 } });
    for (let i = 0; i < 2; i++) {
      const a = await application(e.id, { status: "ACCEPTED" });
      await prisma.application.update({ where: { id: a.application.id }, data: { inviteExpiresAt: hoursFromNow(-1) } });
    }
    const reserves: Awaited<ReturnType<typeof application>>[] = [];
    for (const rank of [1, 2, 3]) {
      const r = await application(e.id, { status: "RESERVE" });
      await prisma.application.update({ where: { id: r.application.id }, data: { selectionRank: rank } });
      reserves.push(r);
    }
    const sent: string[] = [];
    const mailer = { send: async (m: { to: string }) => void sent.push(m.to) };
    await Promise.all([runScheduledJobs(APP_URL, mailer), runScheduledJobs(APP_URL, mailer), runScheduledJobs(APP_URL, mailer)]);
    await runScheduledJobs(APP_URL, mailer);

    const status = async (id: string) => (await prisma.application.findUniqueOrThrow({ where: { id } })).status;
    expect(await status(reserves[0].application.id)).toBe("ACCEPTED");
    expect(await status(reserves[1].application.id)).toBe("ACCEPTED");
    expect(await status(reserves[2].application.id)).toBe("RESERVE");
    for (const r of reserves.slice(0, 2)) expect(sent.filter((to) => to === r.user.email)).toHaveLength(1);
    expect(sent.filter((to) => to === reserves[2].user.email)).toHaveLength(0);
  });

  it("BACKGROUND_JOBS=cron: GitHub özetini zamanlanmış iş yeniler; tazeyse yeniden sormaz", async () => {
    const { runScheduledJobs } = await import("@/modules/jobs/scheduled");
    const prisma = await db();
    const e = await event();
    const a = await application(e.id);
    const username = `cron-gh-${e.id.slice(-8)}`.toLowerCase();
    await prisma.application.update({ where: { id: a.application.id }, data: { githubUrl: `https://github.com/${username}` } });
    const mailer = { send: async () => undefined };

    // Değişken yokken (cevaptan sonra yenilenir) zamanlanmış iş GitHub'a gitmez.
    vi.stubEnv("BACKGROUND_JOBS", "");
    const before = await runScheduledJobs(APP_URL, mailer);
    expect(before).not.toHaveProperty("github");
    expect(githubCalls).not.toContain(username);

    vi.stubEnv("BACKGROUND_JOBS", "cron");
    await Promise.all([runScheduledJobs(APP_URL, mailer), runScheduledJobs(APP_URL, mailer)]);
    await runScheduledJobs(APP_URL, mailer);
    expect(await prisma.githubProfile.findUniqueOrThrow({ where: { username } })).toMatchObject({ status: "not_found" });
    // Üst üste binen iki çalıştırma aynı hesabı sorabilir (yazılan sonuç aynı); taze olduktan sonra bir daha sorulmaz.
    const calls = githubCalls.filter((u) => u === username).length;
    expect(calls).toBeGreaterThanOrEqual(1);
    expect(calls).toBeLessThanOrEqual(2);
    await runScheduledJobs(APP_URL, mailer);
    expect(githubCalls.filter((u) => u === username)).toHaveLength(calls);
    await prisma.githubProfile.delete({ where: { username } });
  });
});

import { randomUUID } from "node:crypto";
import { afterAll, expect, it } from "vitest";
import { cleanupUsers, createUser, db, describeDb } from "./helpers";

const users: string[] = [];
const events: string[] = [];
const H = 3_600_000;

afterAll(async () => {
  const prisma = await db();
  await prisma.emailMessage.deleteMany({ where: { eventId: { in: events } } });
  await prisma.reminderLog.deleteMany({ where: { OR: events.map((id) => ({ key: { startsWith: `absence:${id}:` } })) } });
  await prisma.event.deleteMany({ where: { id: { in: events } } });
  await cleanupUsers(users);
});

/** %70 eşikli, yayında bir etkinlik; verilen sayıda bitmiş ve gelecek oturumla. */
async function eventWithSessions(now: Date, held: number, upcoming: number) {
  const prisma = await db();
  const { DEFAULT_SCORING_CONFIG } = await import("@/modules/applications/scoring/types");
  const tag = randomUUID().slice(0, 8);
  const event = await prisma.event.create({
    data: { slug: `devam-${tag}`, name: `Devam Testi ${tag}`, year: 2027, status: "PUBLISHED", settings: { create: { attendanceThreshold: 0.7, allowedEmailDomain: "ogr.gamejam.local", scoringWeights: DEFAULT_SCORING_CONFIG.weights } } },
  });
  events.push(event.id);
  const sessions = [];
  for (let i = 0; i < held + upcoming; i++) {
    const end = i < held ? new Date(now.getTime() - (held - i) * 24 * H) : new Date(now.getTime() + (i - held + 1) * 24 * H);
    sessions.push(
      await prisma.trainingSession.create({
        data: { eventId: event.id, title: `Oturum ${i + 1}`, startsAt: new Date(end.getTime() - 2 * H), endsAt: end, plannedMinutes: 120 },
      }),
    );
  }
  return { event, sessions };
}

async function participant(eventId: string) {
  const prisma = await db();
  const u = await createUser();
  users.push(u.id);
  await prisma.eventRoleAssignment.create({ data: { eventId, userId: u.id, role: "PARTICIPANT" } });
  return u;
}

describeDb("devamsızlık uyarısı (zamanlanmış iş)", () => {
  it("eşiğin altındakini uyarır, rahat olanı uyarmaz; aynı uyarı ikinci kez gitmez", async () => {
    const { sendAbsenceWarnings } = await import("@/modules/notify/reminders");
    const prisma = await db();
    const now = new Date();
    const { event, sessions } = await eventWithSessions(now, 3, 7);
    const good = await participant(event.id);
    const risky = await participant(event.id);
    for (const s of sessions.slice(0, 3)) {
      await prisma.attendanceRecord.create({ data: { sessionId: s.id, userId: good.id, status: "PRESENT", method: "MANUAL" } });
    }
    // Riskli katılımcı yalnızca ilk oturuma geldi: %33.
    await prisma.attendanceRecord.create({ data: { sessionId: sessions[0]!.id, userId: risky.id, status: "PRESENT", method: "MANUAL" } });

    expect(await sendAbsenceWarnings("http://test.local", now)).toBe(1);
    const note = await prisma.notification.findFirstOrThrow({ where: { userId: risky.id, eventId: event.id } });
    expect(note.title).toBe("Devam oranınız eşiğin altında");
    expect(note.body).toContain("kalan 7 oturumun en az 6 tanesine");
    const mail = await prisma.emailMessage.findFirstOrThrow({ where: { eventId: event.id, to: risky.email } });
    expect(mail.kind).toBe("reminder.absence_warning");
    expect(mail.text).toContain("%33");
    expect(await prisma.notification.count({ where: { userId: good.id, eventId: event.id } })).toBe(0);

    // İş tekrar çalışınca aynı kişiye aynı uyarı gitmez.
    expect(await sendAbsenceWarnings("http://test.local", now)).toBe(0);
  });

  it("durum 'ulaşamaz'a kötüleşince ikinci bir uyarı gider", async () => {
    const { sendAbsenceWarnings } = await import("@/modules/notify/reminders");
    const prisma = await db();
    const now = new Date();
    const { event } = await eventWithSessions(now, 2, 3);
    const u = await participant(event.id);
    // 2 bitmiş oturumun ikisine de gelmedi: %0. 5 oturumda 4 (3,5 → 4) gerekli; kalan 3 yetmez → ulaşamaz.
    expect(await sendAbsenceWarnings("http://test.local", now)).toBe(1);
    const note = await prisma.notification.findFirstOrThrow({ where: { userId: u.id, eventId: event.id } });
    expect(note.title).toBe("Devam koşulu sağlanamayacak");
  });

  it("pasif hesaplara uyarı göndermez", async () => {
    const { sendAbsenceWarnings } = await import("@/modules/notify/reminders");
    const prisma = await db();
    const now = new Date();
    const { event } = await eventWithSessions(now, 3, 1);
    const u = await participant(event.id);
    await prisma.user.update({ where: { id: u.id }, data: { isActive: false } });
    expect(await sendAbsenceWarnings("http://test.local", now)).toBe(0);
  });
});

describeDb("katılımcının kendi devam durumu", () => {
  it("panelde gösterilecek özeti ve mesajı üretir", async () => {
    const { myAttendance } = await import("@/modules/trainings/service");
    const prisma = await db();
    const now = new Date();
    const { event, sessions } = await eventWithSessions(now, 4, 2);
    const u = await participant(event.id);
    for (const [i, status] of (["PRESENT", "LATE", "EXCUSED", "ABSENT"] as const).entries()) {
      await prisma.attendanceRecord.create({ data: { sessionId: sessions[i]!.id, userId: u.id, status, method: "MANUAL" } });
    }
    const [mine] = await myAttendance(u.id, now);
    expect(mine?.event.slug).toBe(event.slug);
    // 3 sayılan oturumdan 2'si (mazeretli düşer): %67, eşiğin altında; 5 oturumda 4 gerekli, kalan 2'nin 2'si.
    expect(mine?.summary).toMatchObject({ held: 4, attended: 2, excused: 1 });
    expect(mine?.risk).toEqual({ level: "below", upcoming: 2, minNeeded: 2 });
    expect(mine?.message).toContain("kalan 2 oturumun en az 2 tanesine");
  });
});

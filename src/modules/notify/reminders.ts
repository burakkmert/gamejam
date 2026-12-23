// Zamanlanmış hatırlatmalar (zamanlanmış iş tarafından çağrılır; sunucu saatiyle).
// Her hatırlatma ReminderLog'a benzersiz bir anahtarla yazılır; aynı kişiye iki kez gitmez.

import { formatDateTime } from "@/lib/datetime";
import { prisma } from "@/lib/db";
import { effectiveDeadline } from "@/modules/jam/rules";
import { attendanceRiskMessage } from "@/modules/trainings/rules";
import { attendanceOverview } from "@/modules/trainings/service";
import { notify, queueTemplatedEmail } from "./service";
import type { TemplateKey } from "./template";

const DAY = 24 * 60 * 60 * 1000;
const isUniqueViolation = (err: unknown) => (err as { code?: string } | null)?.code === "P2002";

/** Anahtar daha önce kullanılmadıysa kaydeder ve true döner. */
async function claim(key: string): Promise<boolean> {
  try {
    await prisma.reminderLog.create({ data: { key } });
    return true;
  } catch (err) {
    if (isUniqueViolation(err)) return false;
    throw err;
  }
}

async function remind(
  key: string,
  user: { id: string; email: string; name: string },
  event: { id: string; name: string },
  template: TemplateKey,
  values: { baslik?: string; tarih?: string; mesaj?: string; link: string },
  appUrl: string,
) {
  if (!(await claim(key))) return 0;
  await prisma.$transaction(async (tx) => {
    const body = values.mesaj ?? (values.tarih ? `Son tarih / zaman: ${values.tarih}` : "");
    await notify(tx, [user.id], { eventId: event.id, title: values.baslik ?? event.name, body, link: values.link });
    await queueTemplatedEmail(tx, event.id, template, user, {
      etkinlik: event.name,
      baslik: values.baslik ?? "",
      tarih: values.tarih ?? "",
      mesaj: values.mesaj ?? "",
      baglanti: `${appUrl}${values.link}`,
    });
  });
  return 1;
}

export async function sendReminders(appUrl: string, now: Date = new Date()): Promise<number> {
  let sent = 0;
  const soon = new Date(now.getTime() + DAY);
  const userSelect = { id: true, email: true, name: true } as const;

  // 1) Başvurunun son günü: henüz başvurmamış öğrenci hesaplarına.
  const appPhases = await prisma.eventPhase.findMany({
    where: { type: "APPLICATION", endsAt: { gt: now, lte: soon }, event: { status: "PUBLISHED" } },
    include: { event: { select: { id: true, name: true, slug: true } } },
  });
  for (const phase of appPhases) {
    const students = await prisma.user.findMany({
      where: { isActive: true, studentNumber: { not: null }, applications: { none: { eventId: phase.eventId } } },
      select: userSelect,
    });
    for (const u of students) {
      sent += await remind(`apply:${phase.eventId}:${u.id}`, u, phase.event, "reminder.application_deadline", { baslik: "Başvurular kapanıyor", tarih: formatDateTime(phase.endsAt), link: `/etkinlik/${phase.event.slug}/basvuru` }, appUrl);
    }
  }

  // 2) Kabul onayının son tarihi yaklaşan davetler.
  const invites = await prisma.application.findMany({
    where: { status: "ACCEPTED", inviteExpiresAt: { gt: now, lte: soon } },
    include: { user: { select: userSelect }, event: { select: { id: true, name: true } } },
  });
  for (const a of invites) {
    sent += await remind(`invite:${a.id}`, a.user, a.event, "reminder.invite_expiring", { baslik: "Katılım onayı", tarih: formatDateTime(a.inviteExpiresAt ?? now), link: "/panel" }, appUrl);
  }

  // 3) Yarın başlayan eğitimler: katılımcılar ve oturumun eğitmenleri.
  const sessions = await prisma.trainingSession.findMany({
    where: { startsAt: { gt: now, lte: soon } },
    include: { event: { select: { id: true, name: true, slug: true } }, staff: { include: { user: { select: userSelect } } } },
  });
  for (const s of sessions) {
    const participants = await prisma.user.findMany({
      where: { isActive: true, roleAssignments: { some: { eventId: s.eventId, role: "PARTICIPANT" } } },
      select: userSelect,
    });
    for (const u of [...participants, ...s.staff.map((x) => x.user)]) {
      sent += await remind(`training:${s.id}:${u.id}`, u, s.event, "reminder.training_upcoming", { baslik: s.title, tarih: formatDateTime(s.startsAt), link: `/etkinlik/${s.event.slug}/program/${s.id}` }, appUrl);
    }
  }

  // 4) Teslim son tarihi: oyununu kesinleştirmemiş takımların üyeleri.
  const competitions = await prisma.eventPhase.findMany({
    where: { type: "COMPETITION", event: { status: "PUBLISHED" } },
    include: { event: { select: { id: true, name: true, slug: true, settings: { select: { extendedDeadline: true } } } } },
  });
  for (const phase of competitions) {
    const deadline = effectiveDeadline(phase.endsAt, phase.event.settings?.extendedDeadline ?? null);
    if (!deadline || deadline <= now || deadline > soon) continue;
    const members = await prisma.teamMember.findMany({
      where: { eventId: phase.eventId, team: { OR: [{ game: null }, { game: { status: "DRAFT" } }] } },
      include: { user: { select: userSelect } },
    });
    for (const m of members) {
      sent += await remind(`submit:${phase.eventId}:${deadline.getTime()}:${m.userId}`, m.user, phase.event, "reminder.submission_deadline", { baslik: "Oyun teslimi", tarih: formatDateTime(deadline), link: `/etkinlik/${phase.event.slug}/takim/${m.teamId}/oyun` }, appUrl);
    }
  }

  // 5) Eksik jüri değerlendirmesi: teslim süresi dolmuş etkinliklerde, jüri başına günde en fazla bir kez.
  const day = Math.floor(now.getTime() / DAY);
  const closedEventIds = competitions
    .filter((c) => {
      const d = effectiveDeadline(c.endsAt, c.event.settings?.extendedDeadline ?? null);
      return d !== null && d <= now;
    })
    .map((c) => c.eventId);
  if (closedEventIds.length) {
    const [assignments, submitted] = await Promise.all([
      prisma.juryAssignment.findMany({
        where: { eventId: { in: closedEventIds } },
        include: { juryUser: { select: userSelect }, event: { select: { id: true, name: true, slug: true } } },
      }),
      prisma.juryEvaluation.findMany({ where: { eventId: { in: closedEventIds }, status: "SUBMITTED" }, select: { gameId: true, juryUserId: true } }),
    ]);
    const done = new Set(submitted.map((e) => `${e.gameId}:${e.juryUserId}`));
    const reminded = new Set<string>();
    for (const a of assignments) {
      const who = `${a.eventId}:${a.juryUserId}`;
      if (done.has(`${a.gameId}:${a.juryUserId}`) || reminded.has(who)) continue;
      reminded.add(who);
      sent += await remind(`jury:${who}:${day}`, a.juryUser, a.event, "reminder.jury_missing", { baslik: "Jüri değerlendirmesi", link: `/etkinlik/${a.event.slug}/juri` }, appUrl);
    }
  }

  // 6) Devamsızlık uyarısı: son 30 günde oturumu biten yayındaki etkinliklerde, eşiğin altına düşen
  //    ya da artık eşiğe ulaşamayacak katılımcılara. Her seviye kişi başına bir kez gönderilir;
  //    durum "eşiğin altında"dan "ulaşamaz"a kötüleşirse ikinci bir uyarı gider.
  sent += await sendAbsenceWarnings(appUrl, now);

  return sent;
}

export async function sendAbsenceWarnings(appUrl: string, now: Date = new Date()): Promise<number> {
  let sent = 0;
  const events = await prisma.event.findMany({
    where: { status: "PUBLISHED", trainings: { some: { endsAt: { lte: now, gt: new Date(now.getTime() - 30 * DAY) } } } },
    select: { id: true, name: true },
  });
  for (const event of events) {
    const { threshold, rows } = await attendanceOverview(event.id, now);
    const userIds = rows.filter((r) => r.risk.level === "below" || r.risk.level === "lost").map((r) => r.user.id);
    if (userIds.length === 0) continue;
    const active = new Set((await prisma.user.findMany({ where: { id: { in: userIds }, isActive: true }, select: { id: true } })).map((u) => u.id));
    for (const r of rows) {
      if ((r.risk.level !== "below" && r.risk.level !== "lost") || !active.has(r.user.id)) continue;
      sent += await remind(
        `absence:${event.id}:${r.user.id}:${r.risk.level}`,
        r.user,
        event,
        "reminder.absence_warning",
        {
          baslik: r.risk.level === "lost" ? "Devam koşulu sağlanamayacak" : "Devam oranınız eşiğin altında",
          mesaj: attendanceRiskMessage(r.risk, r.summary, threshold),
          link: "/panel",
        },
        appUrl,
      );
    }
  }
  return sent;
}

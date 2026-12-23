import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import type { AttendanceStatus } from "@/generated/prisma/client";
import { formatDate, formatDateTime } from "@/lib/datetime";
import { prisma } from "@/lib/db";
import { loadEventMember } from "@/modules/trainings/guard";
import { localDayKey, localTime, MONTH_NAMES, monthGrid, monthsSpanned, WEEKDAY_SHORT } from "@/modules/trainings/calendar";
import { attendanceRisk, attendanceRiskMessage, dayKey, summarizeAttendance } from "@/modules/trainings/rules";
import { listSessions } from "@/modules/trainings/service";

export const metadata: Metadata = { title: "Eğitim programı" };

const MY_STATUS: Record<AttendanceStatus, string> = {
  PRESENT: "Katıldınız",
  LATE: "Geç",
  EXCUSED: "Mazeretli",
  ABSENT: "Katılmadınız",
};

export default function ProgramPage({ params, searchParams }: PageProps<"/etkinlik/[slug]/program">) {
  return (
    <main className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-6 px-4 py-10 sm:px-6">
      <Suspense fallback={<p className="text-sm text-zinc-500">Yükleniyor…</p>}>
        <Content params={params} searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

async function Content({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { slug } = await params;
  const calendarView = (await searchParams).gorunum === "takvim";
  const { event, actor, allowed } = await loadEventMember(slug, "trainings.view");
  if (!allowed) return <p className="text-sm">Eğitim programını görme yetkiniz yok.</p>;

  const now = new Date();
  const sessions = await listSessions(event.id);
  const isParticipant = actor.roles.includes("PARTICIPANT");
  const settings = await prisma.eventSettings.findUnique({
    where: { eventId: event.id },
    select: { attendanceThreshold: true },
  });
  const myRecords: { sessionId: string; status: AttendanceStatus }[] = isParticipant
    ? await prisma.attendanceRecord.findMany({
        where: { userId: actor.userId, session: { eventId: event.id } },
        select: { sessionId: true, status: true },
      })
    : [];
  const threshold = settings ? Number(settings.attendanceThreshold) : 0.7;
  const summary = isParticipant ? summarizeAttendance(sessions, myRecords, threshold, now) : null;
  const risk = summary ? attendanceRisk(summary, sessions.filter((s) => s.endsAt > now).length, threshold) : null;

  const days = new Map<string, typeof sessions>();
  for (const s of sessions) {
    const key = dayKey(s.startsAt);
    days.set(key, [...(days.get(key) ?? []), s]);
  }

  return (
    <>
      <div>
        <Link href={`/etkinlik/${slug}`} className="text-sm text-zinc-500 hover:underline">
          ← {event.name}
        </Link>
        <h1 className="text-2xl font-semibold">Eğitim programı</h1>
      </div>

      {summary && risk && (
        <div
          className={`rounded-md border px-4 py-3 text-sm ${
            risk.level === "below" || risk.level === "lost"
              ? "border-red-300 bg-red-50 text-red-900 dark:border-red-400/40 dark:bg-red-500/10 dark:text-red-100"
              : risk.level === "near"
                ? "border-amber-300 bg-amber-50 text-amber-900 dark:border-amber-400/40 dark:bg-amber-500/10 dark:text-amber-100"
                : "border-emerald-300 bg-emerald-50 text-emerald-900 dark:border-emerald-400/40 dark:bg-emerald-500/10 dark:text-emerald-100"
          }`}
        >
          <p>
            Devam durumunuz: <strong>%{Math.round(summary.rate * 100)}</strong> ({summary.attended}/{summary.held - summary.excused} oturum)
          </p>
          <p>{attendanceRiskMessage(risk, summary, threshold)}</p>
        </div>
      )}

      {sessions.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <nav aria-label="Görünüm" className="inline-flex rounded-lg border border-zinc-300 p-0.5 text-sm dark:border-zinc-700">
            {(
              [
                [false, "Liste", `/etkinlik/${slug}/program`],
                [true, "Takvim", `/etkinlik/${slug}/program?gorunum=takvim`],
              ] as const
            ).map(([isCal, label, href]) => (
              <Link
                key={label}
                href={href}
                scroll={false}
                aria-current={calendarView === isCal ? "page" : undefined}
                className="rounded-md px-3 py-1 aria-[current=page]:bg-lime-300 aria-[current=page]:font-semibold aria-[current=page]:text-zinc-950"
              >
                {label}
              </Link>
            ))}
          </nav>
          <a
            href={`/etkinlik/${slug}/program/takvim.ics`}
            className="inline-flex items-center gap-1.5 rounded-md border border-zinc-300 px-3 py-1.5 text-sm hover:bg-zinc-100 dark:border-zinc-700 dark:hover:bg-white/5"
          >
            <svg viewBox="0 0 16 16" className="size-4" aria-hidden fill="none" stroke="currentColor" strokeWidth="1.5">
              <rect x="2" y="3" width="12" height="11" rx="1.5" />
              <path d="M2 6.5h12M5.5 1.5v3M10.5 1.5v3M8 8.5v3.5M6.2 10.3h3.6" />
            </svg>
            Takvimime ekle (.ics)
          </a>
        </div>
      )}

      {calendarView && sessions.length > 0 && (
        <MonthCalendars slug={slug} now={now} sessions={sessions} records={myRecords} isParticipant={isParticipant} />
      )}

      {sessions.length === 0 && <p className="text-sm text-zinc-500">Henüz eğitim oturumu planlanmadı.</p>}

      {/* Takvim görünümünde liste yalnızca telefonda kalır (ızgara dar ekrana sığmaz). */}
      {[...days.entries()].map(([key, list]) => (
        <section key={key} className={`flex flex-col gap-2 ${calendarView ? "sm:hidden" : ""}`}>
          <h2 className="text-sm font-semibold text-zinc-500">{formatDate(list[0].startsAt)}</h2>
          <ul className="divide-y divide-zinc-200 rounded-md border border-zinc-200 dark:divide-zinc-800 dark:border-zinc-800">
            {list.map((s) => {
              const live = s.startsAt <= now && now <= s.endsAt;
              const record = myRecords.find((r) => r.sessionId === s.id);
              return (
                <li key={s.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
                  <div>
                    <Link href={`/etkinlik/${slug}/program/${s.id}`} className="font-medium hover:underline">
                      {s.title}
                    </Link>
                    <p className="text-xs text-zinc-500">
                      {formatDateTime(s.startsAt)} – {formatDateTime(s.endsAt).split(" ").pop()}
                      {s.location ? ` · ${s.location}` : ""}
                      {s.staff.length > 0 ? ` · ${s.staff.map((st) => st.user.name).join(", ")}` : ""}
                    </p>
                  </div>
                  <div className="flex items-center gap-2 text-xs">
                    {live && <span className="rounded bg-red-100 px-2 py-0.5 font-medium text-red-800">Şu an</span>}
                    {isParticipant && s.endsAt <= now && (
                      <span className="rounded bg-zinc-100 px-2 py-0.5 dark:bg-zinc-800">
                        {record ? MY_STATUS[record.status] : "Kayıt yok"}
                      </span>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        </section>
      ))}
    </>
  );
}

type SessionRow = Awaited<ReturnType<typeof listSessions>>[number];

/** Oturumların yer aldığı her ay için Pazartesi başlayan aylık ızgara (tablet ve üstü). */
function MonthCalendars({
  slug,
  now,
  sessions,
  records,
  isParticipant,
}: {
  slug: string;
  now: Date;
  sessions: SessionRow[];
  records: { sessionId: string; status: AttendanceStatus }[];
  isParticipant: boolean;
}) {
  const byDay = new Map<string, SessionRow[]>();
  for (const s of sessions) byDay.set(localDayKey(s.startsAt), [...(byDay.get(localDayKey(s.startsAt)) ?? []), s]);
  const today = localDayKey(now);
  const statusOf = new Map(records.map((r) => [r.sessionId, r.status]));

  return (
    <div className="hidden flex-col gap-8 sm:flex">
      {monthsSpanned(sessions.map((s) => s.startsAt)).map(({ year, month, key }) => (
        <section key={key} aria-labelledby={`ay-${key}`} className="flex flex-col gap-2">
          <h2 id={`ay-${key}`} className="font-display text-lg font-semibold uppercase tracking-wide">
            {MONTH_NAMES[month - 1]} {year}
          </h2>
          <div className="overflow-hidden rounded-lg border border-zinc-200 dark:border-zinc-800">
            <div className="grid grid-cols-7 border-b border-zinc-200 bg-zinc-50 text-center text-xs font-medium text-zinc-600 dark:border-zinc-800 dark:bg-white/5 dark:text-zinc-400">
              {WEEKDAY_SHORT.map((d) => (
                <div key={d} className="py-1.5">
                  {d}
                </div>
              ))}
            </div>
            {monthGrid(year, month).map((week, wi) => (
              <div key={wi} className="grid grid-cols-7 divide-x divide-zinc-200 border-b border-zinc-200 last:border-b-0 dark:divide-zinc-800 dark:border-zinc-800">
                {week.map((day) => {
                  const list = day.inMonth ? (byDay.get(day.key) ?? []) : [];
                  return (
                    <div key={day.key} className={`flex min-h-24 flex-col gap-1 p-1.5 ${day.inMonth ? "" : "bg-zinc-50/60 dark:bg-white/[0.02]"}`}>
                      <span
                        className={`self-end rounded-full px-1.5 text-xs tabular-nums ${
                          day.key === today ? "bg-lime-300 font-semibold text-zinc-950" : day.inMonth ? "text-zinc-600 dark:text-zinc-400" : "text-zinc-400 dark:text-zinc-600"
                        }`}
                        aria-current={day.key === today ? "date" : undefined}
                      >
                        {day.day}
                      </span>
                      {list.map((s) => {
                        const past = s.endsAt <= now;
                        const live = s.startsAt <= now && now <= s.endsAt;
                        const st = statusOf.get(s.id);
                        const missed = isParticipant && past && (!st || st === "ABSENT");
                        return (
                          <Link
                            key={s.id}
                            href={`/etkinlik/${slug}/program/${s.id}`}
                            title={`${s.title} · ${localTime(s.startsAt)}–${localTime(s.endsAt)}${s.location ? ` · ${s.location}` : ""}`}
                            className={`block rounded px-1.5 py-1 text-xs leading-tight hover:ring-1 hover:ring-lime-500 ${
                              live
                                ? "bg-red-600 text-white"
                                : missed
                                  ? "bg-red-100 text-red-900 dark:bg-red-500/15 dark:text-red-100"
                                  : past
                                    ? "bg-zinc-100 text-zinc-600 dark:bg-white/5 dark:text-zinc-400"
                                    : "bg-lime-100 text-lime-950 dark:bg-lime-300/15 dark:text-lime-100"
                            }`}
                          >
                            <span className="font-semibold tabular-nums">{localTime(s.startsAt)}</span> <span className="line-clamp-2">{s.title}</span>
                            {isParticipant && past && <span className="sr-only">: {st ? MY_STATUS[st] : "Kayıt yok"}</span>}
                          </Link>
                        );
                      })}
                    </div>
                  );
                })}
              </div>
            ))}
          </div>
        </section>
      ))}
      <p className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-zinc-600 dark:text-zinc-400">
        <Legend className="bg-lime-100 dark:bg-lime-300/15">Yaklaşan</Legend>
        <Legend className="bg-red-600">Şu an</Legend>
        <Legend className="bg-zinc-100 dark:bg-white/5">Geçmiş</Legend>
        {isParticipant && <Legend className="bg-red-100 dark:bg-red-500/15">Katılmadığınız</Legend>}
      </p>
    </div>
  );
}

function Legend({ className, children }: { className: string; children: React.ReactNode }) {
  return (
    <span className="inline-flex items-center gap-1.5">
      <span aria-hidden className={`size-3 rounded-sm ${className}`} />
      {children}
    </span>
  );
}

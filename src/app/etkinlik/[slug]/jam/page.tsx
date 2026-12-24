import type { Metadata } from "next";
import { EventThemeBand } from "@/components/event-theme-band";
import Link from "next/link";
import { Suspense } from "react";
import { RoomPageHead } from "@/components/room/page-head";
import { formatDateTime } from "@/lib/datetime";
import { getJamTiming, themeFor } from "@/modules/jam/service";
import { findMyTeamId } from "@/modules/teams/service";
import { loadEventMember } from "@/modules/trainings/guard";
import { Countdown } from "../countdown";

export const metadata: Metadata = { title: "Game Jam" };

export default function JamPage({ params }: PageProps<"/etkinlik/[slug]/jam">) {
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-8 px-4 py-10 sm:px-6">
      <Suspense fallback={<p className="text-sm text-zinc-500">Yükleniyor…</p>}>
        <Content params={params} />
      </Suspense>
    </main>
  );
}

async function Content({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const { event, actor, allowed } = await loadEventMember(slug, "teams.view");
  if (!allowed) return <p className="text-sm">Bu sayfayı görme yetkiniz yok.</p>;

  const [theme, timing, myTeamId] = await Promise.all([
    themeFor(event.id, actor),
    getJamTiming(event.id),
    findMyTeamId(event.id, actor.userId),
  ]);
  // Bütün zaman karşılaştırmaları sunucu saatiyle yapılır.
  const now = new Date();
  const started = timing.startsAt ? now >= timing.startsAt : false;
  const ended = timing.deadline ? now > timing.deadline : false;

  return (
    <>
      <RoomPageHead zone="stage" title="Game Jam" lead={`${event.name}: jam teması, teslim süresi ve yarışma kuralları.`}>
        <div className="flex flex-wrap items-center gap-3">
          <EventThemeBand event={event} />
          <Link href="/panel" className="w-fit text-sm font-bold underline-offset-4 hover:underline">
            ← Panel
          </Link>
          {myTeamId && (
            <Link href={`/etkinlik/${slug}/takim/${myTeamId}`} className="gj-dugme text-sm">
              Takımımın çalışma alanı →
            </Link>
          )}
        </div>
      </RoomPageHead>

      <section className="flex flex-col gap-3 rounded-[28px] border-2 border-lime-300 bg-zinc-950 px-6 py-6 text-white">
        {!theme ? (
          <p className="text-zinc-300">Tema henüz belirlenmedi.</p>
        ) : theme.title ? (
          <>
            <p className="text-sm font-bold uppercase tracking-wide text-lime-300">
              Jam teması{!theme.revealed ? " (henüz gizli — yalnızca organizatör görüyor)" : ""}
            </p>
            <h2 className="font-display text-3xl sm:text-4xl">{theme.title}</h2>
            {theme.description && <p className="whitespace-pre-line text-zinc-200">{theme.description}</p>}
          </>
        ) : (
          <>
            <p className="text-sm text-zinc-300">Tema açıklanmasına kalan süre ({formatDateTime(theme.revealAt)})</p>
            <Countdown target={theme.revealAt.toISOString()} initialRemainingMs={theme.revealAt.getTime() - now.getTime()} />
          </>
        )}
      </section>

      {timing.deadline && (
        <section className="gj-kart flex flex-col gap-3 px-6 py-5">
          <h2 className="text-xl font-extrabold">
            {ended ? "Teslim süresi doldu" : started ? "Teslime kalan süre" : "Yarışmanın başlamasına kalan süre"}
          </h2>
          <p className="text-sm text-zinc-600 dark:text-zinc-400">
            Son teslim: {formatDateTime(timing.deadline)}
            {timing.extended && timing.endsAt && timing.extended > timing.endsAt ? " (organizatör tarafından uzatıldı)" : ""}
          </p>
          {!ended && timing.startsAt && (
            <Countdown
              target={(started ? timing.deadline : timing.startsAt).toISOString()}
              initialRemainingMs={(started ? timing.deadline : timing.startsAt).getTime() - now.getTime()}
            />
          )}
        </section>
      )}

      {event.rules && (
        <section className="gj-kart flex flex-col gap-2 px-6 py-5">
          <h2 className="text-xl font-extrabold">Yarışma kuralları</h2>
          <p className="whitespace-pre-line text-sm">{event.rules}</p>
        </section>
      )}
    </>
  );
}

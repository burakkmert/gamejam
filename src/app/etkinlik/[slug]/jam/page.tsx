import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { formatDateTime } from "@/lib/datetime";
import { getJamTiming, themeFor } from "@/modules/jam/service";
import { findMyTeamId } from "@/modules/teams/service";
import { loadEventMember } from "@/modules/trainings/guard";
import { Countdown } from "../countdown";

export const metadata: Metadata = { title: "Game Jam" };

export default function JamPage({ params }: PageProps<"/etkinlik/[slug]/jam">) {
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-6 px-6 py-10">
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
      <div>
        <Link href="/panel" className="text-sm text-zinc-500 hover:underline">
          ← Panel
        </Link>
        <h1 className="mt-2 text-2xl font-semibold">{event.name} — Game Jam</h1>
        {myTeamId && (
          <Link href={`/etkinlik/${slug}/takim/${myTeamId}`} className="text-sm underline">
            Takımımın çalışma alanı →
          </Link>
        )}
      </div>

      <section className="flex flex-col gap-3 rounded-xl bg-zinc-900 px-6 py-6 text-white">
        {!theme ? (
          <p>Tema henüz belirlenmedi.</p>
        ) : theme.title ? (
          <>
            <p className="text-sm opacity-80">
              Jam teması{!theme.revealed ? " (henüz gizli — yalnızca organizatör görüyor)" : ""}
            </p>
            <h2 className="text-3xl font-bold">{theme.title}</h2>
            {theme.description && <p className="whitespace-pre-line opacity-90">{theme.description}</p>}
          </>
        ) : (
          <>
            <p className="text-sm opacity-80">Tema açıklanmasına kalan süre ({formatDateTime(theme.revealAt)})</p>
            <Countdown target={theme.revealAt.toISOString()} initialRemainingMs={theme.revealAt.getTime() - now.getTime()} />
          </>
        )}
      </section>

      {timing.deadline && (
        <section className="flex flex-col gap-3 rounded-xl border border-zinc-200 px-6 py-5 dark:border-zinc-800">
          <h2 className="text-lg font-medium">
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
        <section className="flex flex-col gap-2">
          <h2 className="text-lg font-medium">Yarışma kuralları</h2>
          <p className="whitespace-pre-line text-sm">{event.rules}</p>
        </section>
      )}
    </>
  );
}

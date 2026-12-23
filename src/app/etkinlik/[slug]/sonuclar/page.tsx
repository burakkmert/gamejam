// Sonuçlar. Planlanan zamandan (takvimdeki Sonuçlar aşaması) önce gizlidir; yalnızca jüriyi yöneten
// organizatör önizleme görür. Zaman karşılaştırması sunucu saatiyle yapılır.

import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { getCurrentSession } from "@/lib/auth/server";
import { can } from "@/lib/authz/permissions";
import { getEventActor } from "@/lib/authz/server";
import { formatDateTime } from "@/lib/datetime";
import { getEventBySlug } from "@/modules/events/queries";
import { areResultsVisible } from "@/modules/jury/rules";
import { computeResults, resultsAt } from "@/modules/jury/service";
import { Countdown } from "../countdown";

export const metadata: Metadata = { title: "Sonuçlar" };

export default function ResultsPage({ params }: PageProps<"/etkinlik/[slug]/sonuclar">) {
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-6 px-6 py-10">
      <Suspense fallback={<p className="text-sm text-zinc-500">Yükleniyor…</p>}>
        <Content params={params} />
      </Suspense>
    </main>
  );
}

async function canPreview(eventId: string): Promise<boolean> {
  if (!(await getCurrentSession())) return false;
  try {
    return can(await getEventActor(eventId), "jury.manage");
  } catch {
    return false;
  }
}

async function Content({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const event = await getEventBySlug(slug);
  if (!event || event.status === "DRAFT") notFound();
  const [preview, announceAt] = await Promise.all([canPreview(event.id), resultsAt(event.id)]);
  const now = new Date();
  const visible = areResultsVisible(announceAt, now, preview);
  const announced = areResultsVisible(announceAt, now, false);

  const header = (
    <div>
      <Link href={`/etkinlik/${slug}`} className="text-sm text-zinc-500 hover:underline">
        ← {event.name}
      </Link>
      <h1 className="mt-2 text-2xl font-semibold">Sonuçlar</h1>
    </div>
  );

  if (!visible) {
    return (
      <>
        {header}
        {announceAt ? (
          <section className="flex flex-col gap-3 rounded-xl bg-zinc-900 px-6 py-6 text-white">
            <p className="text-sm opacity-80">Sonuçlar {formatDateTime(announceAt)} tarihinde açıklanacak.</p>
            <Countdown target={announceAt.toISOString()} initialRemainingMs={announceAt.getTime() - now.getTime()} />
          </section>
        ) : (
          <p className="text-sm text-zinc-500">Sonuçların açıklanma zamanı henüz belirlenmedi.</p>
        )}
      </>
    );
  }

  const { ranking, winners, slugOf } = await computeResults(event.id);
  const gameLink = (gameId: string, title: string) => {
    const gameSlug = slugOf.get(gameId);
    return gameSlug ? (
      <Link href={`/oyunlar/${gameSlug}`} className="underline">
        {title}
      </Link>
    ) : (
      title
    );
  };

  return (
    <>
      {header}
      {!announced && (
        <p className="rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900">
          Önizleme: sonuçlar henüz açıklanmadı ({announceAt ? formatDateTime(announceAt) : "zaman belirlenmedi"}). Bu sayfayı yalnızca organizatörler görüyor.
        </p>
      )}

      {winners.length > 0 && (
        <section className="flex flex-col gap-3">
          <h2 className="text-lg font-medium">Ödüller</h2>
          <ul className="grid gap-3 sm:grid-cols-2">
            {winners.map(({ award, winner }) => (
              <li key={award.id} className="rounded-lg border border-zinc-200 p-4 dark:border-zinc-800">
                <p className="text-xs uppercase tracking-wide text-zinc-500">{award.name}</p>
                <p className="mt-1 text-lg font-semibold">{winner ? gameLink(winner.gameId, winner.title) : "—"}</p>
                {winner && <p className="text-sm text-zinc-600 dark:text-zinc-400">{winner.teamName}</p>}
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="flex flex-col gap-3">
        <h2 className="text-lg font-medium">Jüri sıralaması</h2>
        {ranking.length === 0 ? (
          <p className="text-sm text-zinc-500">Değerlendirilmiş oyun yok.</p>
        ) : (
          <ol className="flex flex-col divide-y divide-zinc-200 rounded-md border border-zinc-200 dark:divide-zinc-800 dark:border-zinc-800">
            {ranking.map((r) => (
              <li key={r.gameId} className="flex items-center justify-between gap-3 px-4 py-3 text-sm">
                <span>
                  <span className="mr-2 font-semibold">{r.rank}.</span>
                  {gameLink(r.gameId, r.title)} <span className="text-zinc-500">· {r.teamName}</span>
                </span>
                <span className="tabular-nums">{r.score.toFixed(2)}</span>
              </li>
            ))}
          </ol>
        )}
      </section>
    </>
  );
}

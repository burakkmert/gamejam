// Sonuçlar. Planlanan zamandan (takvimdeki Sonuçlar aşaması) önce gizlidir; yalnızca jüriyi yöneten
// organizatör önizleme görür. Zaman karşılaştırması sunucu saatiyle yapılır.

import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { RoomPageHead } from "@/components/room/page-head";
import { getCurrentSession } from "@/lib/auth/server";
import { can } from "@/lib/authz/permissions";
import { getEventActor } from "@/lib/authz/server";
import { formatDateTime } from "@/lib/datetime";
import { getEventBySlug } from "@/modules/events/queries";
import { areResultsVisible } from "@/modules/jury/rules";
import { computeResults, resultsAt } from "@/modules/jury/service";
import { Countdown } from "../countdown";

export const metadata: Metadata = { title: "Kupa Odası: sonuçlar" };

export default function ResultsPage({ params }: PageProps<"/etkinlik/[slug]/sonuclar">) {
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-8 px-4 py-10 sm:px-6">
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
    <RoomPageHead zone="jury" title="Kupa Odası" lead="Sonuçlar: ödüller, jüri sıralaması ve kazananlar.">
      <Link href={`/etkinlik/${slug}`} className="w-fit text-sm font-bold underline-offset-4 hover:underline">
        ← {event.name}
      </Link>
    </RoomPageHead>
  );

  if (!visible) {
    return (
      <>
        {header}
        {announceAt ? (
          <section className="flex flex-col gap-3 rounded-[28px] border-2 border-lime-300 bg-zinc-950 px-6 py-6 text-white">
            <p className="text-sm text-zinc-300">Sonuçlar {formatDateTime(announceAt)} tarihinde açıklanacak.</p>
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
        <p className="rounded-2xl border-2 border-amber-300 bg-amber-50 px-4 py-2.5 text-sm text-amber-900">
          Önizleme: sonuçlar henüz açıklanmadı ({announceAt ? formatDateTime(announceAt) : "zaman belirlenmedi"}). Bu sayfayı yalnızca organizatörler görüyor.
        </p>
      )}

      {winners.length > 0 && (
        <section className="flex flex-col gap-3">
          <h2 className="text-xl font-extrabold">Ödüller</h2>
          <ul className="grid gap-3 sm:grid-cols-2">
            {winners.map(({ award, winner }) => (
              <li key={award.id} className="gj-kart flex gap-4 p-4">
                <span aria-hidden className="grid size-12 shrink-0 place-items-center rounded-2xl bg-turuncu/20 text-2xl">
                  🏆
                </span>
                <div className="min-w-0">
                  <p className="text-xs font-bold uppercase tracking-wide text-zinc-600 dark:text-zinc-400">{award.name}</p>
                  <p className="mt-1 text-lg font-extrabold">{winner ? gameLink(winner.gameId, winner.title) : "—"}</p>
                  {winner && <p className="text-sm text-zinc-600 dark:text-zinc-400">{winner.teamName}</p>}
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="flex flex-col gap-3">
        <h2 className="text-xl font-extrabold">Jüri sıralaması</h2>
        {ranking.length === 0 ? (
          <p className="text-sm text-zinc-500">Değerlendirilmiş oyun yok.</p>
        ) : (
          <ol className="gj-kart flex flex-col divide-y-2 divide-[var(--oda-kenar)] overflow-hidden">
            {ranking.map((r) => (
              <li key={r.gameId} className="flex items-center justify-between gap-3 px-4 py-3 text-sm">
                <span>
                  <span className="mr-2 font-extrabold">{r.rank}.</span>
                  {gameLink(r.gameId, r.title)} <span className="text-zinc-500">· {r.teamName}</span>
                </span>
                <span className="gj-cip tabular-nums">{r.score.toFixed(2)}</span>
              </li>
            ))}
          </ol>
        )}
      </section>
    </>
  );
}

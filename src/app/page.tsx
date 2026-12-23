// Platformun ana sayfası: üstte oyun odası (components/room), altında kısa tanıtım ve etkinlik listesi.
// Odadaki sayılar, oyunlar, fotoğraflar ve bağlantılar veritabanından gelir.

import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { RoomPlaceholder, RoomSection } from "@/components/room/room-section";
import type { PhasePreview } from "@/components/room/room-data";
import { listPublicEvents } from "@/modules/events/queries";
import { STATUS_LABELS } from "@/modules/events/status";

/** Aşamaları denemek için ?sahne=jam ya da ?sahne=sonuc; yalnızca geliştirme ortamında. */
async function phasePreview(searchParams: Promise<Record<string, string | string[] | undefined>>): Promise<PhasePreview> {
  if (process.env.NODE_ENV !== "development") return null;
  const value = (await searchParams).sahne;
  return value === "jam" || value === "sonuc" ? value : null;
}

export default function Home({ searchParams }: PageProps<"/">) {
  return (
    <main className="studio-main flex w-full flex-1 flex-col pb-16">
      <Suspense fallback={<RoomPlaceholder />}>
        <RoomSection preview={phasePreview(searchParams)} />
      </Suspense>
      <div className="mx-auto flex w-full max-w-7xl flex-col gap-10 px-4 pt-10 sm:px-6">
        <section className="flex flex-col items-center gap-3 text-center">
          <h1 className="font-display text-4xl uppercase leading-[1.05] text-balance text-zinc-900 sm:text-5xl dark:text-white">
            BAÜN Game Jam &amp; Geliştirme Kampı
          </h1>
          <p className="max-w-2xl text-pretty text-zinc-600 sm:text-lg dark:text-zinc-300">
            Balıkesir Üniversitesi&apos;nin oyun geliştirme kampı: on günlük eğitim, ardından 48 saatte bir oyun. Odadaki eşyalara
            dokun, her biri bir bölüme açılır.
          </p>
        </section>
        <section aria-labelledby="etkinlikler-baslik" className="reveal flex flex-col gap-4">
          <h2 id="etkinlikler-baslik" className="font-display text-2xl tracking-tight">
            Etkinlikler
          </h2>
          <Suspense fallback={<p className="text-sm text-zinc-500">Etkinlikler yükleniyor…</p>}>
            <EventList />
          </Suspense>
        </section>
      </div>
    </main>
  );
}

async function EventList() {
  await connection();
  const events = await listPublicEvents();
  if (events.length === 0) {
    return (
      <p className="rounded-xl border border-dashed border-zinc-300 px-4 py-8 text-center text-sm text-zinc-500 dark:border-white/15 dark:text-zinc-400">
        Şu an yayında bir etkinlik yok.
      </p>
    );
  }
  return (
    <ul className="reveal-group grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
      {events.map((e) => (
        <li key={e.slug}>
          <Link
            href={e.status === "ARCHIVED" ? `/arsiv/${e.slug}` : `/etkinlik/${e.slug}`}
            className="flex h-full flex-col gap-2 rounded-xl border border-zinc-200 bg-white/90 p-4 shadow-[0_18px_40px_-28px_rgba(20,20,40,0.6)] backdrop-blur-md transition-[border-color,transform] duration-300 hover:-translate-y-1 hover:border-lime-500/70 dark:border-white/10 dark:bg-zinc-950/85 dark:hover:border-lime-300/50"
          >
            <span className="flex items-center justify-between gap-3">
              <span className="text-xs font-semibold tabular-nums text-zinc-500 dark:text-zinc-400">{e.year}</span>
              <span
                className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${
                  e.status === "ARCHIVED"
                    ? "bg-zinc-200 text-zinc-700 dark:bg-white/10 dark:text-zinc-300"
                    : "bg-emerald-100 text-emerald-800 dark:bg-emerald-400/15 dark:text-emerald-200"
                }`}
              >
                {STATUS_LABELS[e.status]}
              </span>
            </span>
            <span className="font-display text-lg leading-snug">{e.name}</span>
            {e.description && <span className="line-clamp-2 text-sm text-zinc-600 dark:text-zinc-400">{e.description}</span>}
          </Link>
        </li>
      ))}
    </ul>
  );
}

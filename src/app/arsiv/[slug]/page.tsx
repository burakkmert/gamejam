// Arşivlenmiş etkinliğin kalıcı sayfası. Etkinlik kendi tema sürümüyle görünür (kabul testi 20).
// Sorgular yalnızca herkese açık alanları seçer; kişisel veri ve ücretler hiçbir zaman gösterilmez.

import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense, type CSSProperties, type ReactNode } from "react";
import { RoomTrail } from "@/components/room/page-head";
import { formatDate, formatDateTime } from "@/lib/datetime";
import { fileUrl } from "@/lib/storage/files";
import { resolveEventTheme } from "@/modules/archive/rules";
import { archiveDetail, archiveStats } from "@/modules/archive/queries";
import { ROLE_LABELS } from "@/modules/events/labels";
import { PHASE_LABELS, PHASE_ORDER } from "@/modules/events/phases";
import { fontStack, readableTextOn } from "@/modules/events/theme";
import { publicPhotos } from "@/modules/gallery/jobs";
import { areResultsVisible } from "@/modules/jury/rules";
import { computeResults, resultsAt } from "@/modules/jury/service";

export const metadata: Metadata = { title: "Kayıtlı Oyunlar" };

export default function ArchivedEventPage({ params }: PageProps<"/arsiv/[slug]">) {
  return (
    <main className="mx-auto flex w-full max-w-4xl flex-1 flex-col gap-8 px-4 py-10 sm:px-6">
      <Suspense fallback={<p className="text-sm text-zinc-500">Yükleniyor…</p>}>
        <Content params={params} />
      </Suspense>
    </main>
  );
}

function Block({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-3">
      <h2 className="text-xl font-semibold" style={{ fontFamily: "var(--font-heading)" }}>
        {title}
      </h2>
      {children}
    </section>
  );
}

async function Content({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  await connection();
  const event = await archiveDetail(slug);
  if (!event) notFound();
  const [stats, announceAt, photos] = await Promise.all([archiveStats(event.id), resultsAt(event.id), publicPhotos(event.id)]);
  const now = new Date();
  const results = areResultsVisible(announceAt, now, false) ? await computeResults(event.id) : null;
  const theme = resolveEventTheme(event, event.activeTheme ? [event.activeTheme] : []);
  const style = {
    "--primary": theme?.primaryColor ?? "#18181B",
    "--on-primary": readableTextOn(theme?.primaryColor ?? "#18181B"),
    "--font-heading": fontStack(theme?.fontFamily ?? "Inter"),
  } as CSSProperties;
  const people = (role: string) => event.roleAssignments.filter((r) => r.role === role).map((r) => r.user.name);
  const phases = PHASE_ORDER.map((type) => event.phases.find((p) => p.type === type)).filter((p) => p !== undefined);

  return (
    <div style={style} className="flex flex-col gap-8">
      <div className="flex flex-col gap-3">
        <RoomTrail zone="archive" />
        <Link href="/arsiv" className="w-fit text-sm font-bold underline-offset-4 hover:underline">
          ← Bütün kayıtlı oyunlar
        </Link>
      </div>
      <section className="rounded-xl bg-[var(--primary)] px-6 py-10 text-[var(--on-primary)]">
        {theme?.logoFileId && (
          // eslint-disable-next-line @next/next/no-img-element -- herkese açık logo
          <img src={fileUrl(theme.logoFileId)} alt={`${event.name} logosu`} className="mb-4 h-14 w-auto" />
        )}
        <p className="text-sm opacity-90">
          {event.year}
          {event.location ? ` · ${event.location}` : ""} · Arşivlendi {event.archivedAt ? formatDate(event.archivedAt) : ""}
        </p>
        <h1 className="mt-1 text-4xl font-bold" style={{ fontFamily: "var(--font-heading)" }}>
          {event.name}
        </h1>
        {event.description && <p className="mt-3 max-w-prose whitespace-pre-line opacity-95">{event.description}</p>}
      </section>

      <Block title="Rakamlarla">
        <dl className="grid grid-cols-2 gap-3 text-center sm:grid-cols-5">
          {[
            ["Başvuru", stats.applications],
            ["Katılımcı", stats.participants],
            ["Takım", stats.teams],
            ["Oyun", stats.games],
            ["Eğitim saati", stats.trainingHours],
          ].map(([label, value]) => (
            <div key={label} className="rounded-md border border-zinc-200 p-3 dark:border-zinc-800">
              <dd className="text-2xl font-semibold">{value}</dd>
              <dt className="text-xs text-zinc-500">{label}</dt>
            </div>
          ))}
        </dl>
      </Block>

      <Block title="Takvim">
        <ul className="text-sm">
          {phases.map((p) => (
            <li key={p.type}>
              {PHASE_LABELS[p.type]}: {formatDate(p.startsAt)} – {formatDate(p.endsAt)}
            </li>
          ))}
        </ul>
      </Block>

      {event.jamTheme && event.jamTheme.revealAt <= now && (
        <Block title="Yarışma teması">
          <p className="text-2xl font-semibold">{event.jamTheme.title}</p>
          {event.jamTheme.description && <p className="whitespace-pre-line text-sm">{event.jamTheme.description}</p>}
        </Block>
      )}

      {results && results.winners.some((w) => w.winner) && (
        <Block title="Kazananlar">
          <ul className="grid gap-3 sm:grid-cols-2">
            {results.winners
              .filter((w) => w.winner)
              .map(({ award, winner }) => (
                <li key={award.id} className="rounded-lg border border-zinc-200 p-4 dark:border-zinc-800">
                  <p className="text-xs uppercase tracking-wide text-zinc-500">{award.name}</p>
                  <p className="text-lg font-semibold">{winner?.title}</p>
                  <p className="text-sm text-zinc-600 dark:text-zinc-400">{winner?.teamName}</p>
                </li>
              ))}
          </ul>
        </Block>
      )}

      {event.games.length > 0 && (
        <Block title="Oyunlar">
          <ul className="grid gap-3 sm:grid-cols-3">
            {event.games.map((g) => (
              <li key={g.slug}>
                <Link href={`/oyunlar/${g.slug}`} className="block rounded-md border border-zinc-200 p-3 hover:bg-zinc-50 dark:border-zinc-800 dark:hover:bg-zinc-900">
                  <p className="font-medium">{g.title}</p>
                  <p className="text-xs text-zinc-500">{g.team.name}</p>
                </Link>
              </li>
            ))}
          </ul>
        </Block>
      )}

      {photos.length > 0 && (
        <Block title="Fotoğraflar">
          <ul className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {photos.map((p) => (
              <li key={p.id}>
                {/* eslint-disable-next-line @next/next/no-img-element -- herkese açık paylaşımın küçük kopyası */}
                <img src={`/api/galeri/${p.id}/kucuk`} alt={p.caption || "Etkinlikten fotoğraf"} loading="lazy" className="aspect-square w-full rounded-md object-cover" />
              </li>
            ))}
          </ul>
        </Block>
      )}

      {event.teams.length > 0 && (
        <Block title="Takımlar">
          <ul className="grid gap-3 text-sm sm:grid-cols-2">
            {event.teams.map((t) => (
              <li key={t.name}>
                <span className="font-medium">{t.name}</span>: {t.members.map((m) => m.user.name).join(", ")}
              </li>
            ))}
          </ul>
        </Block>
      )}

      {event.trainings.length > 0 && (
        <Block title="Eğitim programı">
          <ul className="text-sm">
            {event.trainings.map((t) => (
              <li key={`${t.title}-${t.startsAt.toISOString()}`}>
                {formatDateTime(t.startsAt)} — {t.title}
              </li>
            ))}
          </ul>
        </Block>
      )}

      <Block title="Ekip">
        <dl className="grid gap-2 text-sm sm:grid-cols-2">
          {(["ORGANIZER", "INSTRUCTOR", "ASSISTANT_INSTRUCTOR", "JURY"] as const).map((role) =>
            people(role).length ? (
              <div key={role}>
                <dt className="text-xs text-zinc-500">{ROLE_LABELS[role]}</dt>
                <dd>{people(role).join(", ")}</dd>
              </div>
            ) : null,
          )}
        </dl>
      </Block>

      {event.sponsors.length > 0 && (
        <Block title="Sponsorlar">
          <ul className="flex flex-wrap gap-3 text-sm">
            {event.sponsors.map((s) => (
              <li key={s.name} className="rounded-md border border-zinc-200 px-3 py-2 dark:border-zinc-800">
                {s.url ? (
                  <a href={s.url} target="_blank" rel="noopener noreferrer nofollow" className="underline">
                    {s.name}
                  </a>
                ) : (
                  s.name
                )}
                {s.tier && <span className="text-xs text-zinc-500"> · {s.tier}</span>}
              </li>
            ))}
          </ul>
        </Block>
      )}
    </div>
  );
}

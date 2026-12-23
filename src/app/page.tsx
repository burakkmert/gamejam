// Platformun ana sayfası: öne çıkan etkinlik, etkileşimli piksel stüdyo, hızlı erişim,
// gerçek sayılar ve etkinlik listesi. Sayılar ve bağlantılar veritabanından gelir.

import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { CampusBackdrop } from "@/components/studio/campus-scene";
import { applyHref, calendarHref, studioZones, type FeaturedRef } from "@/components/site-links";
import { StudioScene } from "@/components/studio/studio-scene";
import { countdownTarget, phaseStatusText } from "@/modules/events/featured";
import { currentPhase } from "@/modules/events/phases";
import { getFeaturedEvent, getHomeStats, listPublicEvents } from "@/modules/events/queries";
import { STATUS_LABELS } from "@/modules/events/status";

interface FeaturedView extends FeaturedRef {
  name: string;
  year: number;
  status: string;
  quota: number | null;
  /** Sahnedeki panoda gösterilen geri sayım (gün:saat). */
  clock: string;
}

interface StatsView {
  participants: number;
  teams: number;
  staff: number;
  publishedGames: number;
  archivedEvents: number;
}

export default function Home() {
  return (
    <>
    <CampusBackdrop />
    <main className="studio-main mx-auto flex w-full max-w-7xl flex-1 flex-col gap-10 px-4 pb-16 pt-10 sm:px-6">
      {/* İskelet sahne: veriler gelene kadar görünür ama tıklanamaz; aksi hâlde bölümler henüz
          etkinlik bilinmediği için yanlış sayfaya (arşive) götürürdü. */}
      <Suspense
        fallback={
          <div className="contents" inert aria-busy="true">
            <HomeView featured={null} stats={null} />
          </div>
        }
      >
        <HomeData />
      </Suspense>
      <section aria-labelledby="etkinlikler-baslik" className="reveal flex flex-col gap-4">
        <h2 id="etkinlikler-baslik" className="font-display text-2xl font-semibold tracking-tight">
          Etkinlikler
        </h2>
        <Suspense fallback={<p className="text-sm text-zinc-500">Etkinlikler yükleniyor…</p>}>
          <EventList />
        </Suspense>
      </section>
    </main>
    </>
  );
}

async function HomeData() {
  // Veriler her istekte okunur; derleme sırasında sabitlenmez.
  await connection();
  const featured = await getFeaturedEvent();
  const now = new Date();
  const stats = await getHomeStats(featured?.id ?? null);
  const view: FeaturedView | null = featured
    ? {
        slug: featured.slug,
        name: featured.name,
        year: featured.year,
        openPhase: currentPhase(featured.phases, now),
        timelineVisible: featured.timelineVisible,
        status: phaseStatusText(featured.phases, now),
        quota: featured.settings ? featured.settings.programmerQuota + featured.settings.designerQuota : null,
        clock: clockText(countdownTarget(featured.phases, now)?.at, now),
      }
    : null;
  return <HomeView featured={view} stats={stats} />;
}

/** Geri sayımı "GG:SS" olarak yazar (99 günden uzunsa 99:23). */
function clockText(at: Date | undefined, now: Date): string {
  if (!at) return "--:--";
  const hours = Math.max(0, Math.floor((at.getTime() - now.getTime()) / 3600000));
  const days = Math.min(99, Math.floor(hours / 24));
  const h = days === 99 ? 23 : hours % 24;
  return `${String(days).padStart(2, "0")}:${String(h).padStart(2, "0")}`;
}

function HomeView({ featured, stats }: { featured: FeaturedView | null; stats: StatsView | null }) {
  const applying = featured?.openPhase === "APPLICATION";
  const hotspots = studioZones(featured);
  const yearSuffix = featured ? ` '${String(featured.year).slice(-2)}` : "";
  // Hızlı erişim çubuğu: örnek tasarımdaki gibi kısa ve en çok kullanılan beş yer.
  const quick = (["desks", "program", "arcade", "jury", "archive"] as const).map((id) => hotspots.find((h) => h.id === id)!);

  return (
    <>
      <section className="flex flex-col items-center gap-3 text-center">
        <h1 className="font-display text-4xl font-semibold uppercase leading-[1.05] tracking-wide text-balance text-zinc-900 sm:text-5xl lg:text-6xl dark:text-white">
          BAÜN Game Jam &amp; Geliştirme Kampı{yearSuffix}
        </h1>
        <p className="max-w-2xl text-pretty text-zinc-600 sm:text-lg dark:text-zinc-300">
          Balıkesir Üniversitesi&apos;nin oyun geliştirme karargâhı. Projelerini hayata geçir, takımınla yarış ve
          oyununu yayınla.
        </p>
        <div className="mt-2 flex flex-wrap justify-center gap-3">
          <Link
            href={applyHref(featured)}
            className="rounded-lg bg-lime-300 px-5 py-2.5 text-sm font-semibold text-zinc-950 shadow-[0_0_26px_-6px_rgba(198,241,53,0.85)] transition-colors hover:bg-lime-200"
          >
            {applying ? `Hemen Başvur${featured?.quota ? ` (Kontenjan: ${featured.quota})` : ""}` : featured ? "Etkinliğe Git" : "Paneline Git"}
          </Link>
          <Link
            href={calendarHref(featured)}
            className="flex items-center gap-2 rounded-lg border border-zinc-300 bg-white/60 px-5 py-2.5 text-sm font-semibold text-zinc-800 transition-colors hover:border-zinc-400 dark:border-white/15 dark:bg-white/5 dark:text-zinc-100 dark:hover:border-white/30"
          >
            <svg viewBox="0 0 16 16" className="size-4" aria-hidden fill="none" stroke="currentColor" strokeWidth="1.5">
              <rect x="2" y="3" width="12" height="11" rx="1.5" />
              <path d="M2 6.5h12M5.5 1.5v3M10.5 1.5v3" />
            </svg>
            {featured ? "Etkinlik Takvimini İncele" : "Arşive Göz At"}
          </Link>
        </div>
      </section>

      <StudioScene
        hotspots={hotspots}
        clock={featured?.clock ?? "--:--"}
        caption="Stüdyodaki etkileşimli alanlara tıklayarak doğrudan ilgili modüllere erişebilirsin."
      />

      <div className="-mt-4 flex flex-col items-center gap-3">
        <nav
          aria-label="Hızlı erişim"
          className="hidden max-w-full flex-wrap items-center justify-center gap-x-1 gap-y-1 rounded-xl border border-zinc-200 bg-white/80 px-3 py-1.5 text-sm shadow-sm backdrop-blur-md md:flex dark:border-white/10 dark:bg-zinc-950/70"
        >
          <span className="px-1 text-zinc-500 dark:text-zinc-400">Hızlı Erişim:</span>
          {quick.map((h, i) => (
            <span key={h.id} className="flex items-center">
              {i > 0 && (
                <span aria-hidden className="px-1 text-zinc-400">
                  •
                </span>
              )}
              <Link
                href={h.href}
                className="rounded px-1 py-0.5 font-medium text-zinc-800 hover:text-violet-700 dark:text-zinc-100 dark:hover:text-violet-200"
              >
                {h.short}
              </Link>
            </span>
          ))}
        </nav>
        {featured && stats && (
          <dl className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1 rounded-full bg-white/75 px-4 py-1.5 text-xs text-zinc-600 backdrop-blur-md dark:bg-zinc-950/70 dark:text-zinc-400">
            <Fact term="Aktif etkinlik" value={featured.name} first />
            <Fact term="Onaylı katılımcı" value={stats.participants.toLocaleString("tr-TR")} />
            <Fact term="Jüri ve eğitmen" value={stats.staff.toLocaleString("tr-TR")} />
            <Fact term="Yayınlanan oyun" value={stats.publishedGames.toLocaleString("tr-TR")} />
            <Fact term="Durum" value={featured.status.replace(/^Şu an: /, "")} />
          </dl>
        )}
      </div>
    </>
  );
}

function Fact({ term, value, first = false }: { term: string; value: string; first?: boolean }) {
  return (
    <div className="flex items-center gap-1.5">
      {!first && (
        <span aria-hidden className="pr-1.5 text-zinc-300 dark:text-zinc-600">
          |
        </span>
      )}
      <dt>{term}:</dt>
      <dd className="font-medium text-zinc-700 dark:text-zinc-200">{value}</dd>
    </div>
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
            <span className="font-display text-lg font-semibold leading-snug">{e.name}</span>
            {e.description && <span className="line-clamp-2 text-sm text-zinc-600 dark:text-zinc-400">{e.description}</span>}
          </Link>
        </li>
      ))}
    </ul>
  );
}

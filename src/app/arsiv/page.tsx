import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { CountUp } from "@/components/rooms/count-up";
import { RoomBackdrop } from "@/components/rooms/room-backdrop";
import { RoomExit } from "@/components/rooms/room-exit";
import { fileUrl } from "@/lib/storage/files";
import { archiveShelfTotals, archiveYears, latestWinners, listArchivedEvents } from "@/modules/archive/queries";
import { readableTextOn } from "@/modules/events/theme";

export const metadata: Metadata = { title: "Etkinlik arşivi" };

// Ana sayfadaki stüdyonun asma katındaki arşiv kütüphanesinin içi: arka planda hareketli piksel oda,
// önde cam paneller. Arka plan yalnızca süstür; bütün içerik ve gezinme önündeki katmandadır.

const glass =
  "rounded-2xl border border-zinc-200/80 bg-white/75 shadow-[0_20px_60px_-30px_rgba(20,20,40,0.5)] backdrop-blur-md dark:border-white/10 dark:bg-zinc-950/60";

export default function ArchivePage({ searchParams }: PageProps<"/arsiv">) {
  return (
    <>
      <RoomBackdrop room="archive" />
      <main className="room-content mx-auto flex w-full max-w-5xl flex-1 flex-col gap-6 px-4 py-10 sm:px-6">
        <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,24rem)]">
          <header className={`${glass} flex flex-col gap-2 px-5 py-4`}>
            <RoomExit
              zone="archive"
              className="mb-1 inline-flex w-fit items-center gap-1.5 rounded-full px-2 py-0.5 text-xs font-medium text-zinc-600 transition-colors hover:bg-zinc-900/5 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-white/10 dark:hover:text-white"
            />
            <p className="font-pixel inline-flex w-fit items-center gap-2 rounded-full border border-lime-500/40 bg-lime-300/15 px-3 py-1 text-xs text-lime-800 dark:border-lime-300/30 dark:text-lime-200">
              <span aria-hidden className="size-1.5 rounded-full bg-lime-500 dark:bg-lime-300" />
              Asma kat · Arşiv kütüphanesi
            </p>
            <h1 className="font-display text-4xl font-semibold uppercase leading-none tracking-wide text-zinc-900 sm:text-5xl dark:text-white">
              Etkinlik <span className="text-lime-700 dark:text-lime-300">arşivi</span>
            </h1>
            <p className="max-w-xl text-zinc-700 dark:text-zinc-300">
              Tamamlanan her etkinlik kendi temasıyla burada saklanır: oyunlar, kazananlar, fotoğraflar ve istatistikler.
            </p>
          </header>
          <Suspense fallback={<div className={`${glass} min-h-32`} />}>
            <ShelfTotals />
          </Suspense>
        </div>
        <Suspense fallback={<p className={`${glass} px-5 py-4 text-sm text-zinc-500`}>Raflar taranıyor…</p>}>
          <Content searchParams={searchParams} />
        </Suspense>
      </main>
    </>
  );
}

async function ShelfTotals() {
  const totals = await archiveShelfTotals();
  const items = [
    { label: "Etkinlik", value: totals.events },
    { label: "Oyun", value: totals.games },
    { label: "Ödül", value: totals.awards },
    { label: "Fotoğraf", value: totals.photos },
  ];
  return (
    <dl className={`${glass} grid grid-cols-2 gap-px overflow-hidden p-0`}>
      {items.map((item, i) => (
        <div
          key={item.label}
          className="flex flex-col gap-0.5 px-5 py-3 [&:nth-child(-n+2)]:border-b [&:nth-child(odd)]:border-r border-zinc-200/70 dark:border-white/10"
        >
          <dt className="font-pixel text-xs text-zinc-600 dark:text-zinc-400">{item.label}</dt>
          <dd className="font-display text-3xl font-semibold leading-none text-zinc-900 dark:text-lime-300">
            <CountUp value={item.value} delay={500 + i * 120} />
          </dd>
        </div>
      ))}
    </dl>
  );
}

// Raftaki kitap sırtlarının renkleri ve boyları (süs kitaplar dâhil); sabit, her çizimde aynı.
// Her renk beyaz ya da koyu yazıyla en az 4,5:1 kontrast verir (yazı rengi readableTextOn ile seçilir).
const SPINES = ["#5b4bd1", "#c2413a", "#1f7a74", "#e8b04a", "#3a6fd8", "#9b48b3", "#2f7a3c", "#ad532c"];
const HEIGHTS = [88, 76, 94, 70, 84, 90, 74, 80, 92, 72, 86, 78];

function shelfHref(year: number | undefined, q: string) {
  const params = new URLSearchParams();
  if (q) params.set("q", q);
  if (year) params.set("yil", String(year));
  const text = params.toString();
  return text ? `/arsiv?${text}` : "/arsiv";
}

function YearShelf({ years, current, q }: { years: number[]; current?: number; q: string }) {
  const filler = Math.max(0, 12 - years.length - 1);
  return (
    <nav aria-label="Yıllara göre raf" className="flex flex-col">
      <div className="flex items-end gap-1 overflow-x-auto px-2 pt-4">
        <Link
          href={shelfHref(undefined, q)}
          aria-current={current ? undefined : "true"}
          className="shelf-book flex w-10 shrink-0 items-center justify-center rounded-t-sm border-x border-t border-black/20 bg-lime-300 text-zinc-950"
          style={{ height: 96 }}
        >
          <span className="font-display text-sm font-semibold uppercase tracking-wider [writing-mode:vertical-rl] rotate-180">Tümü</span>
        </Link>
        {years.map((y, i) => (
          <Link
            key={y}
            href={shelfHref(y, q)}
            aria-current={current === y ? "true" : undefined}
            aria-label={`${y} yılı`}
            className="shelf-book relative flex w-10 shrink-0 items-center justify-center rounded-t-sm border-x border-t border-black/20"
            style={{
              height: HEIGHTS[i % HEIGHTS.length],
              backgroundColor: SPINES[i % SPINES.length],
              color: readableTextOn(SPINES[i % SPINES.length]!),
            }}
          >
            <span aria-hidden className="absolute inset-x-0 top-2 h-0.5 bg-white/40" />
            <span aria-hidden className="absolute inset-x-0 bottom-2 h-0.5 bg-black/25" />
            <span className="font-display text-base font-semibold tracking-wider [writing-mode:vertical-rl] rotate-180">{y}</span>
          </Link>
        ))}
        {/* Rafın kalanı: henüz dolmamış yıllar için soluk süs kitaplar. */}
        {Array.from({ length: filler }, (_, i) => (
          <span
            key={i}
            aria-hidden
            className="w-7 shrink-0 rounded-t-sm border-x border-t border-black/15 opacity-35 dark:opacity-25"
            style={{
              height: HEIGHTS[(i + 5) % HEIGHTS.length] - 12,
              backgroundColor: SPINES[(i + 3) % SPINES.length],
            }}
          />
        ))}
      </div>
      {/* Raf tahtası. */}
      <div aria-hidden className="h-3 rounded-sm bg-[linear-gradient(180deg,#a0703f,#6e4524)] shadow-[0_6px_10px_-4px_rgb(0_0_0/0.45)]" />
    </nav>
  );
}

// Kupa: 12×12 piksel, özgün çizim. o: kontur, g: altın, d: koyu altın, w: parlama.
const TROPHY = [
  "..oooooooo..",
  "oogwgggggdoo",
  "o.gwgggggd.o",
  "o.gggggggd.o",
  ".oggggggddo.",
  "..oggggddo..",
  "...oggddo...",
  "....oggo....",
  "....oddo....",
  "...oggggo...",
  "..oddddddo..",
  "..oooooooo..",
];
const TROPHY_INK: Record<string, string> = {
  o: "#3b2a10",
  g: "#f5c542",
  d: "#c9932a",
  w: "#fff7d6",
};

function PixelTrophy({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 12 12" shapeRendering="crispEdges" aria-hidden className={className}>
      {TROPHY.flatMap((row, y) =>
        [...row].map((c, x) => (c === "." ? null : <rect key={`${x}-${y}`} x={x} y={y} width={1} height={1} fill={TROPHY_INK[c]} />)),
      )}
      <rect className="trophy-shine" x={4} y={1} width={1} height={4} fill="#fffbe8" />
    </svg>
  );
}

const PODIUM = [
  {
    rank: 2,
    height: "h-16",
    tone: "bg-zinc-300 text-zinc-900 dark:bg-zinc-400",
  },
  { rank: 1, height: "h-24", tone: "bg-lime-300 text-zinc-950" },
  { rank: 3, height: "h-12", tone: "bg-[#d9a066] text-zinc-950" },
];

async function WinnersCard() {
  const event = await latestWinners();
  if (!event) return null;
  const ranked = event.awardCategories.filter((a) => a.kind === "JURY_RANK" && a.rank && a.rank <= 3);
  const others = event.awardCategories.filter((a) => !ranked.includes(a));
  const color = event.activeTheme?.primaryColor ?? "#7c6cf0";

  return (
    <section aria-labelledby="sampiyonlar" className={`${glass} relative grid gap-6 overflow-hidden p-5 md:grid-cols-[auto_minmax(0,1fr)]`}>
      <span
        aria-hidden
        className="pointer-events-none absolute -right-16 -top-16 size-56 rounded-full opacity-30 blur-3xl"
        style={{ backgroundColor: color }}
      />
      <div className="flex items-center gap-4">
        <PixelTrophy className="size-20 shrink-0 drop-shadow-[0_0_18px_rgba(245,197,66,0.45)] sm:size-24" />
        <div className="flex flex-col gap-1">
          <p className="text-xs text-lime-800 dark:text-lime-300">
            <span className="font-pixel">Kupa rafı</span> · <span className="font-semibold tabular-nums">{event.year}</span>
          </p>
          <h2 id="sampiyonlar" className="font-display text-2xl font-semibold uppercase leading-tight tracking-wide">
            Son şampiyonlar
          </h2>
          <Link href={`/arsiv/${event.slug}`} className="text-sm text-zinc-700 hover:underline dark:text-zinc-300">
            {event.name} →
          </Link>
        </div>
      </div>

      <div className="flex flex-col gap-4">
        {ranked.length >= 2 && (
          <ol aria-label="Jüri sıralaması" className="grid grid-cols-3 items-end gap-2">
            {PODIUM.map((p) => {
              const award = ranked.find((a) => a.rank === p.rank);
              return (
                <li key={p.rank} className="flex flex-col items-center gap-1 text-center">
                  {award?.game && (
                    <Link href={`/oyunlar/${award.game.slug}`} className="line-clamp-2 text-sm font-semibold hover:underline">
                      {award.game.title}
                    </Link>
                  )}
                  {award?.game && <span className="text-xs text-zinc-600 dark:text-zinc-400">{award.game.team.name}</span>}
                  <span
                    className={`${p.height} ${p.tone} flex w-full items-start justify-center rounded-t-md pt-2 font-display text-2xl font-semibold`}
                  >
                    {p.rank}
                  </span>
                </li>
              );
            })}
          </ol>
        )}
        {others.length > 0 && (
          <ul className="grid gap-2 sm:grid-cols-2">
            {others.map((a) => (
              <li
                key={a.name}
                className="flex items-center gap-3 rounded-xl border border-zinc-200/80 bg-white/60 px-3 py-2.5 dark:border-white/10 dark:bg-white/5"
              >
                <span aria-hidden className="grid size-9 shrink-0 place-items-center rounded-lg bg-amber-300/25 text-lg">
                  {a.kind === "PUBLIC_VOTE" ? "♥" : "★"}
                </span>
                <span className="flex min-w-0 flex-col">
                  <span className="text-xs font-medium text-zinc-600 dark:text-zinc-400">{a.name}</span>
                  {a.game && (
                    <Link href={`/oyunlar/${a.game.slug}`} className="truncate font-semibold hover:underline">
                      {a.game.title}
                    </Link>
                  )}
                  {a.game && <span className="truncate text-xs text-zinc-600 dark:text-zinc-400">{a.game.team.name}</span>}
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}

async function Content({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const query = await searchParams;
  const q = typeof query.q === "string" ? query.q.trim().slice(0, 80) : "";
  const yearText = typeof query.yil === "string" ? query.yil : "";
  const year = /^\d{4}$/.test(yearText) ? Number(yearText) : undefined;
  const [years, events] = await Promise.all([archiveYears(), listArchivedEvents({ year, q: q || undefined })]);

  const field =
    "rounded-lg border border-zinc-300 bg-white/80 px-3 py-2 text-sm text-zinc-900 dark:border-white/15 dark:bg-zinc-900/70 dark:text-zinc-100";

  return (
    <>
      <div className={`${glass} flex flex-col gap-4 p-4`}>
        <form method="get" role="search" className="flex flex-wrap items-end gap-3">
          <div className="flex min-w-48 flex-1 flex-col gap-1">
            <label htmlFor="q" className="text-sm font-medium">
              Ara
            </label>
            <input id="q" name="q" defaultValue={q} placeholder="Etkinlik adı ya da açıklama" className={field} />
          </div>
          {year && <input type="hidden" name="yil" value={year} />}
          <button
            type="submit"
            className="rounded-lg bg-lime-300 px-5 py-2 text-sm font-semibold text-zinc-950 shadow-[0_0_22px_-8px_rgba(198,241,53,0.9)] transition-colors hover:bg-lime-200"
          >
            Rafta ara
          </button>
        </form>
        <YearShelf years={years} current={year} q={q} />
      </div>

      {!q && !year && <WinnersCard />}

      <h2 className="font-display flex items-center gap-3 text-lg font-semibold uppercase tracking-wider text-zinc-800 dark:text-zinc-200">
        <span aria-hidden className="h-px w-8 bg-lime-500 dark:bg-lime-300" />
        {year ? `${year} rafı` : "Raftaki etkinlikler"}
        <span className="rounded-full bg-zinc-900/5 px-2 py-0.5 font-sans text-xs tabular-nums dark:bg-white/10">{events.length}</span>
      </h2>

      {events.length === 0 ? (
        <p className={`${glass} px-5 py-8 text-center text-sm text-zinc-600 dark:text-zinc-400`}>
          Bu raflarda eşleşen etkinlik yok. Başka bir yıl ya da kelime deneyin.
        </p>
      ) : (
        <ul className="room-stagger grid gap-4 sm:grid-cols-2">
          {events.map((e, i) => {
            const color = e.activeTheme?.primaryColor ?? "#7c6cf0";
            return (
              <li key={e.slug} style={{ "--i": i } as React.CSSProperties}>
                <Link href={`/arsiv/${e.slug}`} className={`${glass} archive-card group flex h-full overflow-hidden`}>
                  {/* Rafa dizilmiş bir kitap sırtı gibi: etkinliğin kendi tema rengi. */}
                  <span aria-hidden className="relative w-5 shrink-0" style={{ backgroundColor: color }}>
                    <span className="absolute inset-x-0 top-3 h-1 bg-white/40" />
                    <span className="absolute inset-x-0 bottom-3 h-1 bg-black/20" />
                  </span>
                  <span className="flex flex-1 flex-col">
                    {e.activeTheme?.coverFileId ? (
                      // eslint-disable-next-line @next/next/no-img-element -- herkese açık kapak görseli
                      <img src={fileUrl(e.activeTheme.coverFileId)} alt="" className="aspect-[3/1] w-full object-cover" />
                    ) : (
                      <span
                        aria-hidden
                        className="flex aspect-[3/1] items-end p-3"
                        style={{
                          background: `linear-gradient(135deg, ${color}, color-mix(in oklab, ${color} 45%, #11122a))`,
                        }}
                      >
                        <span className="font-display text-4xl font-semibold text-white/90 drop-shadow">{e.year}</span>
                      </span>
                    )}
                    <span className="flex flex-1 flex-col gap-1 p-4">
                      <span className="flex items-center justify-between gap-2">
                        <span className="font-display text-xl font-semibold uppercase tracking-wide">{e.name}</span>
                        <span className="rounded bg-zinc-900/5 px-2 py-0.5 text-xs font-medium tabular-nums text-zinc-600 dark:bg-white/10 dark:text-zinc-300">
                          {e.year}
                        </span>
                      </span>
                      {e.location && <span className="text-xs text-zinc-500">{e.location}</span>}
                      {e.description && <span className="line-clamp-2 text-sm text-zinc-700 dark:text-zinc-300">{e.description}</span>}
                      <span className="mt-2 flex flex-wrap gap-1.5 text-xs">
                        {[
                          [e._count.teams, "takım"],
                          [e._count.games, "oyun"],
                          [e._count.mediaPosts, "fotoğraf"],
                        ].map(([n, label]) => (
                          <span
                            key={label}
                            className="rounded-full border border-zinc-300/80 px-2 py-0.5 tabular-nums text-zinc-700 dark:border-white/15 dark:text-zinc-300"
                          >
                            <b className="font-semibold">{n}</b> {label}
                          </span>
                        ))}
                      </span>
                      <span className="mt-auto pt-2 text-sm font-medium text-lime-800 group-hover:underline dark:text-lime-300">
                        Arşiv sayfasını aç →
                      </span>
                    </span>
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </>
  );
}

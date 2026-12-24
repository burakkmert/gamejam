import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { RoomPageHead } from "@/components/room/page-head";
import { fileUrl } from "@/lib/storage/files";
import { listPublishedGames } from "@/modules/games/service";

export const metadata: Metadata = { title: "Oyun Salonu" };

export default function GamesPage() {
  return (
    <main className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-8 px-4 py-10 sm:px-6">
      <RoomPageHead zone="arcade" title="Oyun Salonu" lead="Oyunlar: jam’de yapılıp yayınlanan bütün oyunlar. Birini seç, tarayıcıda oyna." />
      <Suspense fallback={<p className="text-sm text-zinc-500">Yükleniyor…</p>}>
        <GameList />
      </Suspense>
    </main>
  );
}

async function GameList() {
  await connection();
  const games = await listPublishedGames();
  if (games.length === 0) return <p className="text-sm text-zinc-500">Henüz yayınlanmış oyun yok.</p>;
  return (
    <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      {games.map((g) => (
        <li key={g.id}>
          <Link href={`/oyunlar/${g.slug}`} className="gj-kart block h-full overflow-hidden">
            {g.coverFileId ? (
              // eslint-disable-next-line @next/next/no-img-element -- dosya erişim kontrollü adresten gelir
              <img src={fileUrl(g.coverFileId)} alt={`${g.title} kapak görseli`} className="aspect-video w-full object-cover" />
            ) : (
              <div className="flex aspect-video items-center justify-center bg-[linear-gradient(135deg,#16209a,#8b6cff)] px-4 text-center font-display text-xl text-white">
                {g.title}
              </div>
            )}
            <div className="flex flex-col gap-1 p-4">
              <p className="text-lg font-extrabold leading-tight">{g.title}</p>
              <p className="text-sm text-zinc-600 dark:text-zinc-400">
                {g.team.name} · {g.event.name}
                {g.genre ? ` · ${g.genre}` : ""}
              </p>
            </div>
          </Link>
        </li>
      ))}
    </ul>
  );
}

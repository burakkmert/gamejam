import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { fileUrl } from "@/lib/storage/files";
import { listPublishedGames } from "@/modules/games/service";

export const metadata: Metadata = { title: "Oyunlar" };

export default function GamesPage() {
  return (
    <main className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-6 px-6 py-10">
      <h1 className="text-2xl font-semibold">Oyunlar</h1>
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
        <li key={g.id} className="overflow-hidden rounded-lg border border-zinc-200 dark:border-zinc-800">
          <Link href={`/oyunlar/${g.slug}`} className="block hover:opacity-90">
            {g.coverFileId ? (
              // eslint-disable-next-line @next/next/no-img-element -- dosya erişim kontrollü adresten gelir
              <img src={fileUrl(g.coverFileId)} alt={`${g.title} kapak görseli`} className="aspect-video w-full object-cover" />
            ) : (
              <div className="flex aspect-video items-center justify-center bg-zinc-100 text-zinc-500 dark:bg-zinc-900">{g.title}</div>
            )}
            <div className="p-3">
              <p className="font-medium">{g.title}</p>
              <p className="text-xs text-zinc-500">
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

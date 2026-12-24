// Yayınlanmış oyunun kalıcı sayfası. Adres ilk kayıtta belirlenir ve değişmez.

import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { ActionForm, SubmitButton } from "@/components/form";
import { GamePlayer } from "@/components/game-player";
import { RoomPageHead } from "@/components/room/page-head";
import { getCurrentSession } from "@/lib/auth/server";
import { formatDate } from "@/lib/datetime";
import { fileUrl } from "@/lib/storage/files";
import { getPublishedGame } from "@/modules/games/service";
import { voteState } from "@/modules/votes/service";
import { castVoteAction } from "./actions";

export const metadata: Metadata = { title: "Oyun Salonu" };

export default function GamePage({ params }: PageProps<"/oyunlar/[slug]">) {
  return (
    <main className="mx-auto flex w-full max-w-4xl flex-1 flex-col gap-8 px-4 py-10 sm:px-6">
      <Suspense fallback={<p className="text-sm text-zinc-500">Yükleniyor…</p>}>
        <Content params={params} />
      </Suspense>
    </main>
  );
}

async function Content({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  // Oturum okunur (sayfa her istekte çizilir); oy durumu kullanıcıya göredir.
  const session = await getCurrentSession();
  const game = await getPublishedGame(slug);
  if (!game) notFound();
  const vote = await voteState(game.id, session?.user.id ?? null);
  const version = game.finalVersion;
  const youtube = game.videoUrl?.match(/^https:\/\/(?:www\.)?(?:youtube\.com\/watch\?v=|youtu\.be\/)([\w-]{11})/)?.[1];

  return (
    <>
      <RoomPageHead
        zone="arcade"
        title={game.title}
        lead={
          <>
            {game.team.name} ·{" "}
            <Link href={`/etkinlik/${game.event.slug}`} className="underline">
              {game.event.name}
            </Link>
            {game.publishedAt ? ` · ${formatDate(game.publishedAt)}` : ""}
          </>
        }
      >
        <Link href="/oyunlar" className="w-fit text-sm font-bold underline-offset-4 hover:underline">
          ← Bütün oyunlar
        </Link>
      </RoomPageHead>

      {version?.kind === "HTML5" ? (
        <div className="oda-tv-cerceve">
          <GamePlayer versionId={version.id} entryPath={version.entryPath ?? "index.html"} title={game.title} />
        </div>
      ) : game.coverFileId ? (
        <div className="oda-tv-cerceve">
          {/* eslint-disable-next-line @next/next/no-img-element -- herkese açık kapak görseli */}
          <img src={fileUrl(game.coverFileId)} alt={`${game.title} kapak görseli`} className="w-full" />
        </div>
      ) : null}

      <div className="flex flex-wrap gap-3 text-sm">
        {version?.kind === "LINK" && version.linkUrl && (
          <a href={version.linkUrl} target="_blank" rel="noopener noreferrer nofollow" className="gj-dugme">
            Oyunu indir / oyna
          </a>
        )}
        {game.downloadUrl && (
          <a href={game.downloadUrl} target="_blank" rel="noopener noreferrer nofollow" className="underline">
            İndirme bağlantısı
          </a>
        )}
        {game.githubUrl && (
          <a href={game.githubUrl} target="_blank" rel="noopener noreferrer nofollow" className="underline">
            Kaynak kodu (GitHub)
          </a>
        )}
      </div>

      <section className="gj-kart flex flex-col gap-3 p-5">
        <h2 className="text-xl font-extrabold">Halkın favorisi</h2>
        <p className="text-sm text-zinc-600 dark:text-zinc-400">
          Giriş yapan herkes etkinlik başına bir oy verebilir; kendi takımınızın oyununa oy veremezsiniz.
          {vote.resultsVisible ? ` Bu oyun ${vote.total} oy aldı.` : ""}
        </p>
        {vote.votedThis ? (
          <p className="text-sm font-medium text-emerald-800 dark:text-emerald-300">Bu oyuna oy verdiniz.</p>
        ) : vote.eligibility.ok ? (
          <ActionForm action={castVoteAction.bind(null, game.id)}>
            <SubmitButton pendingText="Gönderiliyor…">Bu oyuna oy ver</SubmitButton>
          </ActionForm>
        ) : (
          <p className="text-sm text-zinc-500">
            {vote.eligibility.message}
            {!session && (
              <>
                {" "}
                <Link href="/giris" className="underline">
                  Giriş yap
                </Link>
              </>
            )}
          </p>
        )}
      </section>

      <section className="flex flex-col gap-2">
        <h2 className="text-xl font-extrabold">Oyun hakkında</h2>
        <p className="whitespace-pre-line">{game.description}</p>
        <dl className="grid gap-2 text-sm sm:grid-cols-3">
          {game.genre && (
            <div>
              <dt className="text-xs text-zinc-500">Tür</dt>
              <dd>{game.genre}</dd>
            </div>
          )}
          {game.engine && (
            <div>
              <dt className="text-xs text-zinc-500">Motor</dt>
              <dd>{game.engine}</dd>
            </div>
          )}
          {game.technologies && (
            <div>
              <dt className="text-xs text-zinc-500">Teknolojiler</dt>
              <dd>{game.technologies}</dd>
            </div>
          )}
        </dl>
      </section>

      {game.howToPlay && (
        <section className="flex flex-col gap-2">
          <h2 className="text-xl font-extrabold">Nasıl oynanır?</h2>
          <p className="whitespace-pre-line text-sm">{game.howToPlay}</p>
        </section>
      )}

      {youtube && (
        <iframe
          src={`https://www.youtube-nocookie.com/embed/${youtube}`}
          title={`${game.title} tanıtım videosu`}
          className="aspect-video w-full rounded-[20px]"
          allowFullScreen
        />
      )}
      {!youtube && game.videoUrl && (
        <a href={game.videoUrl} target="_blank" rel="noopener noreferrer nofollow" className="text-sm underline">
          Tanıtım videosu
        </a>
      )}

      {game.screenshots.length > 0 && (
        <section className="flex flex-col gap-2">
          <h2 className="text-xl font-extrabold">Ekran görüntüleri</h2>
          <div className="grid gap-2 sm:grid-cols-3">
            {game.screenshots.map((s) => (
              // eslint-disable-next-line @next/next/no-img-element -- herkese açık görsel
              <img key={s.id} src={fileUrl(s.fileId)} alt={`${game.title} ekran görüntüsü`} className="rounded-2xl" />
            ))}
          </div>
        </section>
      )}

      <section className="flex flex-col gap-2">
        <h2 className="text-xl font-extrabold">Ekip</h2>
        <ul className="text-sm">
          {game.team.members.map((m) => (
            <li key={m.userId}>
              {m.user.name}
              {game.credits.find((c) => c.userId === m.userId)?.role ? ` — ${game.credits.find((c) => c.userId === m.userId)?.role}` : ""}
            </li>
          ))}
        </ul>
      </section>
    </>
  );
}

"use client";

// Canlı paylaşım duvarı: birkaç saniyede bir yeni gönderileri çeker. Büyük ekran için tam ekran.

import { useEffect, useState } from "react";

interface WallPost {
  id: string;
  kind: "IMAGE" | "VIDEO";
  caption: string;
  author: string;
  createdAt: string;
  src: string;
}

const REFRESH_MS = 5000;

export function Wall({ slug, eventName, initial }: { slug: string; eventName: string; initial: WallPost[] }) {
  const [posts, setPosts] = useState(initial);
  const [error, setError] = useState(false);

  useEffect(() => {
    let alive = true;
    const load = async () => {
      try {
        const res = await fetch(`/api/etkinlik/${encodeURIComponent(slug)}/duvar`, { cache: "no-store" });
        if (!res.ok) throw new Error(String(res.status));
        const body = (await res.json()) as { posts: WallPost[] };
        if (alive) {
          setPosts(body.posts);
          setError(false);
        }
      } catch {
        if (alive) setError(true);
      }
    };
    const timer = setInterval(load, REFRESH_MS);
    return () => {
      alive = false;
      clearInterval(timer);
    };
  }, [slug]);

  const [first, ...rest] = posts;
  return (
    <div className="fixed inset-0 z-50 flex flex-col gap-4 overflow-hidden bg-black p-6 text-white">
      <header className="flex items-center justify-between">
        <h1 className="text-3xl font-bold">{eventName} · Canlı duvar</h1>
        <span className="text-sm opacity-70" aria-live="polite">
          {error ? "Bağlantı bekleniyor…" : `${posts.length} paylaşım · her ${REFRESH_MS / 1000} saniyede yenilenir`}
        </span>
      </header>
      {!first ? (
        <p className="m-auto text-2xl opacity-70">Henüz paylaşım yok. İlk fotoğrafı sen paylaş!</p>
      ) : (
        <div className="grid min-h-0 flex-1 grid-cols-4 grid-rows-3 gap-3">
          <figure key={first.id} className="relative col-span-2 row-span-3 overflow-hidden rounded-lg bg-zinc-900">
            {first.kind === "IMAGE" ? (
              // eslint-disable-next-line @next/next/no-img-element -- erişim kontrollü adres
              <img src={first.src} alt={first.caption || first.author} className="h-full w-full object-cover" />
            ) : (
              <video src={first.src} autoPlay muted loop playsInline className="h-full w-full object-cover" />
            )}
            <figcaption className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/80 p-4 text-lg">
              {first.caption} <span className="opacity-70">— {first.author}</span>
            </figcaption>
          </figure>
          {rest.slice(0, 8).map((p) => (
            <figure key={p.id} className="relative overflow-hidden rounded-lg bg-zinc-900">
              {p.kind === "IMAGE" ? (
                // eslint-disable-next-line @next/next/no-img-element -- erişim kontrollü adres
                <img src={p.src} alt={p.caption || p.author} loading="lazy" className="h-full w-full object-cover" />
              ) : (
                <div className="flex h-full items-center justify-center">▶</div>
              )}
              <figcaption className="absolute inset-x-0 bottom-0 truncate bg-black/60 px-2 py-1 text-xs">{p.author}</figcaption>
            </figure>
          ))}
        </div>
      )}
    </div>
  );
}

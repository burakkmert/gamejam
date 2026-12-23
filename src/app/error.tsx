"use client";

// Beklenmeyen hata. Kullanıcıya teknik ayrıntı gösterilmez; yalnızca destek için kısa bir hata kodu (digest)
// verilir. Ayrıntı sunucu günlüğündedir.

import Link from "next/link";
import { useEffect } from "react";

export default function ErrorPage({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <main className="mx-auto flex w-full max-w-lg flex-1 flex-col items-center justify-center gap-6 px-4 py-16 text-center">
      <div className="flex w-full flex-col items-center gap-4 rounded-2xl border border-zinc-200/80 bg-white/90 p-8 shadow-[0_30px_70px_-35px_rgba(20,20,40,0.65)] backdrop-blur-md dark:border-white/10 dark:bg-zinc-950/85">
        <p aria-hidden className="font-pixel text-5xl text-amber-700 dark:text-amber-300">
          !
        </p>
        <h1 className="font-display text-2xl font-semibold uppercase tracking-wide">Bir şeyler ters gitti</h1>
        <p className="text-zinc-700 dark:text-zinc-300">
          İşleminizi tamamlayamadık. Birkaç saniye sonra tekrar deneyin; sorun sürerse organizasyon ekibine aşağıdaki kodu iletin.
        </p>
        {error.digest && (
          <p className="rounded-md bg-zinc-100 px-3 py-1 font-mono text-sm text-zinc-700 dark:bg-white/10 dark:text-zinc-300">Hata kodu: {error.digest}</p>
        )}
        <div className="flex flex-wrap justify-center gap-3">
          <button type="button" onClick={reset} className="rounded-md bg-lime-300 px-4 py-2 font-semibold text-zinc-950 hover:bg-lime-200">
            Tekrar dene
          </button>
          <Link href="/" className="rounded-md border border-zinc-300 px-4 py-2 font-medium hover:bg-zinc-100 dark:border-zinc-700 dark:hover:bg-white/5">
            Stüdyoya dön
          </Link>
        </div>
      </div>
    </main>
  );
}

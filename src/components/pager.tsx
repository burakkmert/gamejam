// Önceki / sonraki sayfa bağlantıları. Tek sayfa varsa hiçbir şey çizmez.

import Link from "next/link";

export function Pager({ page, pages, prevHref, nextHref, label = "Sayfalar" }: { page: number; pages: number; prevHref: string; nextHref: string; label?: string }) {
  if (pages <= 1) return null;
  const link =
    "rounded-md border border-zinc-300 px-3 py-1.5 text-sm hover:bg-zinc-100 focus-visible:outline-2 focus-visible:outline-offset-2 dark:border-zinc-700 dark:hover:bg-white/5";
  return (
    <nav aria-label={label} className="flex items-center justify-between gap-3">
      {page > 1 ? (
        <Link href={prevHref} className={link} rel="prev">
          ← Önceki
        </Link>
      ) : (
        <span />
      )}
      <span className="text-sm text-zinc-600 dark:text-zinc-400" aria-current="page">
        Sayfa {page} / {pages}
      </span>
      {page < pages ? (
        <Link href={nextHref} className={link} rel="next">
          Sonraki →
        </Link>
      ) : (
        <span />
      )}
    </nav>
  );
}

"use client";

// Dar ekran menüsü: başlığın altından açılan tam boy panel.
// Üstte stüdyonun odaları (ana sayfadaki ofisle aynı bölümler), altta sayfa bağlantıları.
// Bağlantıya dokununca, Esc ile ya da sayfa değişince kapanır; açıkken arkadaki sayfa kaymaz.

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useId, useState } from "react";
import type { NavLink, StudioZoneLink } from "./site-links";

export function MobileMenu({ links, zones }: { links: NavLink[]; zones: StudioZoneLink[] }) {
  const [open, setOpen] = useState(false);
  const pathname = usePathname();
  const id = useId();
  const [shownPath, setShownPath] = useState(pathname);

  // Sayfa değiştiğinde menü kapanır (render sırasında, efekt beklemeden).
  if (shownPath !== pathname) {
    setShownPath(pathname);
    setOpen(false);
  }

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    const html = document.documentElement;
    const prev = html.style.overflow;
    html.style.overflow = "hidden";
    window.addEventListener("keydown", onKey);
    return () => {
      html.style.overflow = prev;
      window.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <div className="xl:hidden">
      <button
        type="button"
        aria-expanded={open}
        aria-controls={id}
        aria-label={open ? "Menüyü kapat" : "Menüyü aç"}
        onClick={() => setOpen((v) => !v)}
        className="burger relative flex size-10 items-center justify-center rounded-lg border border-zinc-300 text-zinc-700 transition-colors hover:bg-zinc-200/60 dark:border-white/10 dark:text-zinc-200 dark:hover:bg-white/5"
      >
        <span aria-hidden className="burger-lines">
          <i />
          <i />
          <i />
        </span>
      </button>

      <div
        id={id}
        data-open={open}
        inert={!open}
        className="menu-sheet absolute inset-x-0 top-full h-[calc(100dvh-100%)] overflow-y-auto overscroll-contain"
        onClick={(e) => {
          if (e.target === e.currentTarget || (e.target as Element).closest("a")) setOpen(false);
        }}
      >
        <nav
          aria-label="Ana menü"
          className="menu-panel mx-auto flex max-w-lg flex-col gap-6 border-b border-zinc-200/80 bg-[color-mix(in_oklab,var(--background)_94%,transparent)] px-4 pb-8 pt-5 shadow-2xl backdrop-blur-xl sm:px-6 dark:border-white/10"
        >
          <section className="flex flex-col gap-2.5">
            <h2 className="font-pixel text-xs text-lime-800 dark:text-lime-300">Stüdyonun odaları</h2>
            <ul className="grid grid-cols-2 gap-2">
              {zones.map((z, i) => (
                <li key={z.id} className={`menu-item ${i === zones.length - 1 && zones.length % 2 ? "col-span-2" : ""}`} style={{ "--i": i } as React.CSSProperties}>
                  <Link
                    href={z.href}
                    className="flex h-full items-center gap-2.5 rounded-xl border border-zinc-200 bg-white/80 p-2.5 transition-[transform,border-color] active:scale-[0.97] hover:border-lime-500/60 dark:border-white/10 dark:bg-white/5 dark:hover:border-lime-300/40"
                  >
                    <span aria-hidden className="grid size-9 shrink-0 place-items-center rounded-lg bg-lime-300/25 text-lg dark:bg-lime-300/10">
                      {z.icon}
                    </span>
                    <span className="flex min-w-0 flex-col leading-tight">
                      <span className="text-sm font-semibold">
                        {z.short}
                        {z.requiresLogin && <span className="sr-only"> (giriş gerekir)</span>}
                      </span>
                      <span className="truncate text-[11px] text-zinc-600 dark:text-zinc-400">{z.blurb}</span>
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </section>

          <section className="flex flex-col gap-1">
            <h2 className="font-pixel text-xs text-lime-800 dark:text-lime-300">Sayfalar</h2>
            <ul className="flex flex-col">
              {[{ href: "/", label: "Ana sayfa · Stüdyo" }, ...links].map((l, i) => (
                <li key={l.href} className="menu-item" style={{ "--i": zones.length + i } as React.CSSProperties}>
                  <Link
                    href={l.href}
                    aria-current={pathname === l.href ? "page" : undefined}
                    className="flex items-center justify-between rounded-lg px-2 py-3 font-display text-lg font-semibold uppercase tracking-wide text-zinc-800 transition-colors hover:bg-zinc-200/60 aria-[current=page]:text-lime-700 dark:text-zinc-100 dark:hover:bg-white/5 dark:aria-[current=page]:text-lime-300"
                  >
                    {l.label}
                    <span aria-hidden className="text-zinc-400">
                      →
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        </nav>
      </div>
    </div>
  );
}

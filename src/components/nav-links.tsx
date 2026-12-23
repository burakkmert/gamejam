"use client";

// Geniş ekrandaki menü bağlantıları. Bulunulan sayfa neon dolguyla işaretlenir.

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { NavLink } from "./site-links";

/** Adresi okuyan sürüm; adres sunucuda önceden bilinmediği için <Suspense> içinde kullanılır. */
export function NavLinks({ links }: { links: NavLink[] }) {
  return <NavLinkList links={links} current={usePathname()} />;
}

/** Bağlantı listesi. Veriler gelene kadar işaretsiz hâliyle iskelet olarak da gösterilir. */
export function NavLinkList({ links, current }: { links: NavLink[]; current?: string }) {
  return (
    <nav aria-label="Ana menü" className="ml-2 hidden items-center xl:flex">
      {links.map((l) => (
        <Link
          key={l.href}
          href={l.href}
          // Sayfa içi bölüme giden bağlantı (#timeline) etkinlik sayfasının kendisi sayılmaz.
          aria-current={current === l.href ? "page" : undefined}
          className="whitespace-nowrap rounded-full px-2.5 py-1.5 text-[13px] font-semibold text-zinc-700 transition-colors [font-stretch:108%] hover:bg-zinc-200/70 hover:text-zinc-900 aria-[current=page]:bg-neon aria-[current=page]:text-ink dark:text-zinc-100 dark:hover:bg-white/10 dark:hover:text-white dark:aria-[current=page]:bg-neon dark:aria-[current=page]:text-ink"
        >
          {l.label}
        </Link>
      ))}
    </nav>
  );
}

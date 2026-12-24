"use client";

// Geniş ekrandaki menü: konsola takılan kasetler (console-bar.css).
// Bulunulan sayfanın kaseti yuvaya oturur ve ışığı yanar. İlk kaset her zaman ana sayfadır;
// ana sayfadayken ona basınca oda başlangıç görünümüne döner.

import Link from "next/link";
import { usePathname } from "next/navigation";
import { CASSETTES, CassetteArt, cassetteFor } from "./cassettes";
import type { NavLink } from "./site-links";
import { goToRoomStart } from "./studio/room-return";

const HOME: NavLink = { href: "/", label: "Ana Sayfa" };

/** Adresi okuyan sürüm; adres sunucuda önceden bilinmediği için <Suspense> içinde kullanılır. */
export function NavLinks({ links }: { links: NavLink[] }) {
  return <NavLinkList links={links} current={usePathname()} />;
}

/** Kaset listesi. Veriler gelene kadar işaretsiz hâliyle iskelet olarak da gösterilir. */
export function NavLinkList({ links, current }: { links: NavLink[]; current?: string }) {
  const all = [HOME, ...links];
  // Sayfa içi bölüme giden bağlantı (#timeline) etkinlik sayfasının kendisi sayılmaz.
  // İki bağlantı aynı adrese gidiyorsa yalnızca ilki işaretlenir.
  const active = current === undefined ? -1 : all.findIndex((l) => l.href === current);
  return (
    <nav aria-label="Ana menü" className="contents">
      <ul className="kb-nav">
        {all.map((l, i) => {
          const id = cassetteFor(l.label);
          return (
            <li key={`${l.href}-${l.label}`} className="kb-yuva" style={{ "--renk": CASSETTES[id].color } as React.CSSProperties}>
              <Link
                className="kb-kaset"
                href={l.href}
                aria-current={i === active ? "page" : undefined}
                onClick={l === HOME ? goToRoomStart : undefined}
              >
                <CassetteArt id={id} />
                {l.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

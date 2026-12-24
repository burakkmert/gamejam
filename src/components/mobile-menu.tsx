"use client";

// Dar ekran menüsü (1280 pikselden dar): barın altından açılan kaset tepsisi (console-bar.css).
// Üstte odadaki yedi bölüm kaset olarak (ana sayfadaki sahneyle aynı), altta ana sayfa ve
// odalarda bulunmayan sayfalar; böylece hiçbir sayfa menüden düşmez. Ana sayfadayken "Ana sayfa"ya
// basınca oda başlangıç görünümüne döner.
// Bağlantıya dokununca, Esc ile ya da sayfa değişince kapanır; açıkken arkadaki sayfa kaymaz.

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useId, useState } from "react";
import { CASSETTES, CassetteArt } from "./cassettes";
import type { NavLink, StudioZoneLink } from "./site-links";
import { goToRoomStart } from "./studio/room-return";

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

  // Aynı adrese giden iki oda varsa yalnızca ilki işaretlenir.
  const active = zones.findIndex((z) => z.href === pathname);
  const zoneHrefs = new Set(zones.map((z) => z.href));
  const extra = links.filter((l) => !zoneHrefs.has(l.href));

  return (
    <div className="contents">
      <button
        type="button"
        aria-expanded={open}
        aria-controls={id}
        aria-label={open ? "Menüyü kapat" : "Menüyü aç"}
        onClick={() => setOpen((v) => !v)}
        className="burger kb-tus kb-menu"
      >
        <span aria-hidden className="burger-lines">
          <i />
          <i />
          <i />
        </span>
        Menü
      </button>

      <div
        id={id}
        data-open={open}
        inert={!open}
        className="menu-sheet kb-tepsi"
        onClick={(e) => {
          if (e.target === e.currentTarget || (e.target as Element).closest("a")) setOpen(false);
        }}
      >
        <nav aria-label="Ana menü" className="menu-panel kb-tepsi-ic">
          <section>
            <h2>Kasetini seç</h2>
            <ul className="kb-raf">
              {zones.map((z, i) => (
                <li key={z.id} className="menu-item" style={{ "--renk": CASSETTES[z.id].color, "--i": i } as React.CSSProperties}>
                  <Link
                    href={z.href}
                    className="kb-kaset"
                    aria-label={z.short}
                    aria-describedby={`${id}-${z.id}`}
                    aria-current={i === active ? "page" : undefined}
                  >
                    <CassetteArt id={z.id} />
                    <span className="kb-yazi">
                      <b>{z.short}</b>
                      <small id={`${id}-${z.id}`}>
                        {z.blurb}
                        {z.requiresLogin && <span className="sr-only"> (giriş gerekir)</span>}
                      </small>
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </section>

          <section>
            {[{ href: "/", label: "Ana sayfa" }, ...extra].map((l, i) => (
              <div key={`${l.href}-${l.label}`} className="menu-item grid" style={{ "--i": zones.length + i } as React.CSSProperties}>
                <Link
                  href={l.href}
                  className="kb-tus"
                  aria-current={pathname === l.href ? "page" : undefined}
                  onClick={i === 0 ? goToRoomStart : undefined}
                >
                  {l.label}
                </Link>
              </div>
            ))}
          </section>
        </nav>
      </div>
    </div>
  );
}

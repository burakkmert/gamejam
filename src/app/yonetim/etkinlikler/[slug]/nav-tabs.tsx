"use client";

// Etkinlik yönetiminin sekmeleri, işe göre gruplanmış. Üstte grup düğmeleri, altında açık grubun sekmeleri.
// Açık grup, bulunulan sayfanın grubudur (JavaScript yokken de o grup görünür). Adresler ve sekme adları
// değişmez; yalnızca yerleri gruplandı.

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useId, useState } from "react";

const GROUPS = [
  {
    label: "Etkinlik",
    tabs: [
      { path: "", label: "Genel" },
      { path: "/ayarlar", label: "Ayarlar" },
      { path: "/takvim", label: "Takvim" },
      { path: "/roller", label: "Roller" },
      { path: "/tema", label: "Tema" },
      { path: "/icerik", label: "Sponsor ve SSS" },
    ],
  },
  {
    label: "Başvuru ve seçim",
    tabs: [
      { path: "/basvuru-formu", label: "Başvuru formu" },
      { path: "/basvurular", label: "Başvurular" },
      { path: "/secim", label: "Seçim" },
      { path: "/puanlama", label: "Puanlama" },
      { path: "/epostalar", label: "E-postalar" },
    ],
  },
  {
    label: "Eğitim",
    tabs: [
      { path: "/egitimler", label: "Eğitimler" },
      { path: "/devam", label: "Devam" },
      { path: "/hakedis", label: "Hakediş" },
    ],
  },
  {
    label: "Game Jam",
    tabs: [
      { path: "/yaratici-girdiler", label: "Yaratıcı girdiler" },
      { path: "/takimlar", label: "Takımlar" },
      { path: "/calisma-alanlari", label: "Çalışma alanları" },
      { path: "/jam", label: "Game Jam" },
      { path: "/teslimler", label: "Teslimler" },
      { path: "/juri", label: "Jüri ve sonuçlar" },
    ],
  },
  {
    label: "Duyuru ve içerik",
    tabs: [
      { path: "/duyurular", label: "Duyurular" },
      { path: "/belgeler", label: "Belgeler" },
      { path: "/galeri", label: "Galeri" },
    ],
  },
  {
    label: "Bütçe ve lojistik",
    tabs: [
      { path: "/butce", label: "Bütçe" },
      { path: "/envanter", label: "Envanter" },
      { path: "/ikram", label: "İkram" },
      { path: "/gorevler", label: "Görevler" },
      { path: "/istatistik", label: "İstatistik" },
    ],
  },
] as const;

function isActive(path: string, href: string, pathname: string) {
  return path === "" ? pathname === href : pathname === href || pathname.startsWith(`${href}/`);
}

export function NavTabs({ slug }: { slug: string }) {
  const pathname = usePathname();
  const base = `/yonetim/etkinlikler/${slug}`;
  const currentGroup = Math.max(
    0,
    GROUPS.findIndex((g) => g.tabs.some((t) => isActive(t.path, `${base}${t.path}`, pathname))),
  );
  // Seçilen grup; sayfa değişince bulunulan sayfanın grubuna döner.
  const [picked, setPicked] = useState<{ group: number; at: string } | null>(null);
  const open = picked && picked.at === pathname ? picked.group : currentGroup;
  const uid = useId();

  return (
    <nav aria-label="Etkinlik yönetimi" className="gj-kart flex min-w-0 flex-col gap-3 p-3">
      <div className="flex flex-wrap gap-1.5" role="group" aria-label="Bölümler">
        {GROUPS.map((g, i) => (
          <button
            key={g.label}
            type="button"
            aria-expanded={open === i}
            aria-controls={`${uid}-${i}`}
            onClick={() => setPicked({ group: i, at: pathname })}
            className={`inline-flex min-h-9 items-center gap-1.5 rounded-full border-2 px-3 text-sm font-bold transition-colors ${
              open === i
                ? "border-[var(--oda-mor)] bg-[var(--oda-mor)] text-ink"
                : "border-[var(--oda-kenar)] hover:border-[var(--oda-mor)]"
            }`}
          >
            {g.label}
            {i === currentGroup && open !== i && <span aria-hidden className="size-1.5 rounded-full bg-current" />}
            {i === currentGroup && open !== i && <span className="sr-only">(bulunduğunuz bölüm)</span>}
          </button>
        ))}
      </div>
      {GROUPS.map((g, i) => (
        <ul
          key={g.label}
          id={`${uid}-${i}`}
          hidden={open !== i}
          aria-label={g.label}
          className="flex flex-wrap gap-1 border-t-2 border-[var(--oda-kenar)] pt-3"
        >
          {g.tabs.map((tab) => {
            const href = `${base}${tab.path}`;
            const active = isActive(tab.path, href, pathname);
            return (
              <li key={tab.path}>
                <Link
                  href={href}
                  aria-current={active ? "page" : undefined}
                  className={`inline-flex min-h-9 items-center rounded-full px-3 text-sm ${
                    active
                      ? "bg-lime-300 font-extrabold text-ink"
                      : "font-medium text-zinc-700 hover:bg-[var(--oda-kart)] hover:text-[var(--oda-metin)] dark:text-zinc-300"
                  }`}
                >
                  {tab.label}
                </Link>
              </li>
            );
          })}
        </ul>
      ))}
    </nav>
  );
}

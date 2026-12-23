"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const TABS = [
  { path: "", label: "Genel" },
  { path: "/ayarlar", label: "Ayarlar" },
  { path: "/takvim", label: "Takvim" },
  { path: "/roller", label: "Roller" },
  { path: "/tema", label: "Tema" },
  { path: "/icerik", label: "Sponsor ve SSS" },
  { path: "/basvuru-formu", label: "Başvuru formu" },
  { path: "/basvurular", label: "Başvurular" },
  { path: "/secim", label: "Seçim" },
  { path: "/puanlama", label: "Puanlama" },
  { path: "/epostalar", label: "E-postalar" },
  { path: "/egitimler", label: "Eğitimler" },
  { path: "/devam", label: "Devam" },
  { path: "/hakedis", label: "Hakediş" },
  { path: "/yaratici-girdiler", label: "Yaratıcı girdiler" },
  { path: "/takimlar", label: "Takımlar" },
  { path: "/calisma-alanlari", label: "Çalışma alanları" },
  { path: "/jam", label: "Game Jam" },
  { path: "/teslimler", label: "Teslimler" },
  { path: "/juri", label: "Jüri ve sonuçlar" },
  { path: "/duyurular", label: "Duyurular" },
  { path: "/belgeler", label: "Belgeler" },
  { path: "/galeri", label: "Galeri" },
  { path: "/butce", label: "Bütçe" },
  { path: "/envanter", label: "Envanter" },
  { path: "/ikram", label: "İkram" },
  { path: "/gorevler", label: "Görevler" },
  { path: "/istatistik", label: "İstatistik" },
] as const;

export function NavTabs({ slug }: { slug: string }) {
  const pathname = usePathname();
  const base = `/yonetim/etkinlikler/${slug}`;
  return (
    <nav aria-label="Etkinlik yönetimi" className="flex flex-wrap gap-1 border-b border-zinc-200 dark:border-zinc-800">
      {TABS.map((tab) => {
        const href = `${base}${tab.path}`;
        const active = tab.path === "" ? pathname === href : pathname.startsWith(href);
        return (
          <Link
            key={tab.path}
            href={href}
            aria-current={active ? "page" : undefined}
            className={`-mb-px border-b-2 px-3 py-2 text-sm ${
              active ? "border-zinc-900 font-medium dark:border-zinc-100" : "border-transparent text-zinc-600 hover:text-zinc-900 dark:text-zinc-400"
            }`}
          >
            {tab.label}
          </Link>
        );
      })}
    </nav>
  );
}

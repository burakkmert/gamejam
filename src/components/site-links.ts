// Üst menü, ana sayfadaki hızlı erişim çubuğu ve stüdyo sahnesi aynı bağlantıları kullanır.
// Etkinliğe bağlı bağlantılar öne çıkan etkinliğin adresinden üretilir.

import type { EventPhaseType } from "@/generated/prisma/client";

export interface NavLink {
  href: string;
  label: string;
}

export interface FeaturedRef {
  slug: string;
  /** Şu an açık aşama; başvuru açıksa "Başvurular" doğrudan forma gider. */
  openPhase: EventPhaseType | null;
  /** Etkinlik sayfasında takvim bloğu görünüyor mu (düzeni organizatör belirler). */
  timelineVisible: boolean;
}

export function calendarHref(f: FeaturedRef | null): string {
  if (!f) return "/arsiv";
  return f.timelineVisible ? `/etkinlik/${f.slug}#timeline` : `/etkinlik/${f.slug}`;
}

export function applyHref(f: FeaturedRef | null): string {
  if (!f) return "/panel";
  return f.openPhase === "APPLICATION" ? `/etkinlik/${f.slug}/basvuru` : `/etkinlik/${f.slug}`;
}

export function mainNav(f: FeaturedRef | null): NavLink[] {
  const links: NavLink[] = [];
  if (f) {
    links.push({ href: applyHref(f), label: "Başvurular" });
    links.push({ href: calendarHref(f), label: "Takvim" });
  }
  links.push({ href: "/oyunlar", label: "Oyun Vitrini" });
  if (f) {
    links.push({ href: `/etkinlik/${f.slug}/sonuclar`, label: "Ödüller" });
    links.push({ href: `/etkinlik/${f.slug}/galeri`, label: "Galeri" });
  }
  links.push({ href: "/arsiv", label: "Arşiv" });
  return links;
}

export type StudioZoneId = "archive" | "gallery" | "jury" | "arcade" | "desks" | "program" | "stage";

export interface StudioZoneLink {
  id: StudioZoneId;
  href: string;
  label: string;
  /** Hızlı erişimde, telefondaki oda kartlarında ve menüde kullanılan kısa ad. */
  short: string;
  /** Oda kartındaki tek satırlık açıklama. */
  blurb: string;
  icon: string;
  /** Hedef sayfa giriş istiyorsa etikette kilit gösterilir ve ekran okuyucuya söylenir. */
  requiresLogin?: boolean;
}

/** Stüdyonun odaları ve gittikleri sayfalar: ana sayfa sahnesi, oda kartları ve mobil menü aynı listeyi kullanır. */
export function studioZones(f: FeaturedRef | null): StudioZoneLink[] {
  const event = (path = "") => (f ? `/etkinlik/${f.slug}${path}` : "/arsiv");
  const applying = f?.openPhase === "APPLICATION";
  return [
    { id: "archive", href: "/arsiv", label: "Etkinlik Arşivi & Geçmiş Jamler", short: "Arşiv", blurb: "Geçmiş jamler, kazananlar", icon: "📚" },
    { id: "gallery", href: f ? event("/galeri") : "/arsiv", label: "Galeri & Canlı Duvar", short: "Galeri", blurb: "Fotoğraflar, canlı duvar", icon: "📸" },
    { id: "jury", href: f ? event("/sonuclar") : "/arsiv", label: "Jüri, Ödüller & Sertifikalar", short: "Ödül & Jüri", blurb: "Sonuçlar ve sertifikalar", icon: "🏆" },
    { id: "arcade", href: "/oyunlar", label: "Oyun Vitrini & HTML5 Oyunlar", short: "Oyun Vitrini", blurb: "Tarayıcıda oyna", icon: "🕹️" },
    {
      id: "desks",
      href: applying ? applyHref(f) : "/panel",
      label: "Başvuru & Katılımcı Paneli",
      short: applying ? "Başvuru Formu" : "Katılımcı Paneli",
      blurb: applying ? "Başvurular açık" : "Takımın ve görevlerin",
      icon: "💻",
      requiresLogin: !applying,
    },
    { id: "program", href: calendarHref(f), label: "Program & Takvim", short: "Takvim & Program", blurb: "Eğitimler ve aşamalar", icon: "📅" },
    { id: "stage", href: event(), label: f ? "Sahne & Etkinlik Sayfası" : "Etkinlikler", short: "Etkinlik Sayfası", blurb: "Kurallar, sponsorlar", icon: "🎤" },
  ];
}

// Üst menü, ana sayfadaki hızlı erişim çubuğu ve oda sahnesi aynı bağlantıları kullanır.
// Etkinliğe bağlı bağlantılar öne çıkan etkinliğin adresinden üretilir.

import type { EventPhaseType } from "@/generated/prisma/client";
import type { PrimaryJob } from "@/modules/accounts/role-view-rules";

export interface NavLink {
  href: string;
  label: string;
}

export interface FeaturedRef {
  slug: string;
  /** Şu an açık aşama; başvuru açıksa "Oyuna Katıl" doğrudan forma gider. */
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

/** Jam sürerken takımın oyununu teslim ettiği yer: kendi takım sayfası (takımı yoksa sayfa bunu söyler). */
export function submitHref(f: FeaturedRef): string {
  return `/etkinlik/${f.slug}/takim`;
}

/**
 * Menünün ilk kaseti. Ziyaretçi ve öğrencide "Oyuna Katıl" / "Oyununu Teslim Et"; görevlide (rol görünümü
 * `staffJob` verirse) aynı yerde rolünün ana işi ("Yönetim", "Eğitimlerim", "Değerlendirme"…).
 */
export function mainNav(f: FeaturedRef | null, staffJob: PrimaryJob | null = null): NavLink[] {
  const links: NavLink[] = [];
  if (staffJob) links.push({ href: staffJob.href, label: staffJob.label });
  if (f) {
    if (!staffJob) {
      links.push(
        f.openPhase === "COMPETITION" ? { href: submitHref(f), label: "Oyununu Teslim Et" } : { href: applyHref(f), label: "Oyuna Katıl" },
      );
    }
    links.push({ href: calendarHref(f), label: "Görev Haritası" });
  }
  links.push({ href: "/oyunlar", label: "Oyun Salonu" });
  if (f) {
    links.push({ href: `/etkinlik/${f.slug}/sonuclar`, label: "Kupa Odası" });
    links.push({ href: `/etkinlik/${f.slug}/galeri`, label: "Anı Duvarı" });
  }
  links.push({ href: "/arsiv", label: "Kayıtlı Oyunlar" });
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
export function studioZones(f: FeaturedRef | null, staffJob: PrimaryJob | null = null): StudioZoneLink[] {
  const event = (path = "") => (f ? `/etkinlik/${f.slug}${path}` : "/arsiv");
  const applying = f?.openPhase === "APPLICATION";
  const competing = f?.openPhase === "COMPETITION";
  // Görevlinin masası: aynı kaset, aynı yer; rolünün ana işine gider.
  const desks: StudioZoneLink = staffJob
    ? { id: "desks", href: staffJob.href, label: staffJob.label, short: staffJob.label, blurb: staffJob.blurb, icon: "💻", requiresLogin: true }
    : competing
    ? { id: "desks", href: submitHref(f), label: "Oyununu Teslim Et", short: "Oyununu Teslim Et", blurb: "Jam sürüyor", icon: "💾", requiresLogin: true }
    : {
        id: "desks",
        href: applying ? applyHref(f) : "/panel",
        label: applying ? "Oyuna Katıl" : "Oyuncu Paneli",
        short: applying ? "Oyuna Katıl" : "Oyuncu Paneli",
        blurb: applying ? "Başvurular açık" : "Takımın ve görevlerin",
        icon: "💻",
        requiresLogin: !applying,
      };
  return [
    { id: "archive", href: "/arsiv", label: "Kayıtlı Oyunlar", short: "Kayıtlı Oyunlar", blurb: "Arşiv: geçmiş jamler", icon: "📚" },
    { id: "gallery", href: f ? event("/galeri") : "/arsiv", label: "Anı Duvarı", short: "Anı Duvarı", blurb: "Galeri ve canlı duvar", icon: "📸" },
    { id: "jury", href: f ? event("/sonuclar") : "/arsiv", label: "Kupa Odası", short: "Kupa Odası", blurb: "Ödüller, jüri, sertifika", icon: "🏆" },
    { id: "arcade", href: "/oyunlar", label: "Oyun Salonu", short: "Oyun Salonu", blurb: "Oyunları tarayıcıda oyna", icon: "🕹️" },
    desks,
    { id: "program", href: calendarHref(f), label: "Görev Haritası", short: "Görev Haritası", blurb: "Takvim ve eğitimler", icon: "📅" },
    { id: "stage", href: event(), label: "Ana Sahne", short: "Ana Sahne", blurb: "Etkinlik sayfası, kurallar", icon: "🎤" },
  ];
}

// Sunucunun oda sahnesine verdiği sade veri. Yalnızca düz değerler taşır (tarih metinleri sunucuda
// Türkiye saatiyle yazılır), böylece istemci bileşenine olduğu gibi aktarılır.

import type { EventPhaseType } from "@/generated/prisma/client";
import type { StudioZoneLink } from "@/components/site-links";

export type RoomPhase = EventPhaseType | null;

/** Yayınlanmış bir oyun: odada bir kaset. */
export interface RoomCassette {
  slug: string;
  title: string;
  team: string;
  /** Kasetin altındaki kısa not, ör. etkinliğin adı. */
  note: string;
  cover: string | null;
}

export interface RoomAward {
  award: string;
  title: string;
  team: string;
  /** Oyun yayındaysa sayfasının adresi için kısa ad. */
  slug: string | null;
}

export interface RoomData {
  /** Odanın ışığını belirleyen aşama (currentPhase). */
  phase: RoomPhase;
  /** Giriş yapan kişi görevliyse masa (desks) rolünün ana işini gösterir; başvuru ve teslim metinleri çıkmaz. */
  staffDesk: boolean;
  event: { name: string; year: number; status: string; quota: number | null } | null;
  /** Geri sayım: açık aşamanın bitişi ya da sıradaki aşamanın başlangıcı. */
  countdown: { label: string; target: string; remainingMs: number } | null;
  /** Yedi bölge ve gittikleri sayfalar (site-links.ts). */
  zones: StudioZoneLink[];
  /** TV menüsünün son satırı: giriş yapmamışsa Oyuncu Girişi. */
  account: { href: string; label: string } | null;
  /** Oyun salonundaki kasetler (yayınlanmış oyunlar, en yeniler önce). */
  games: RoomCassette[];
  gamesTotal: number;
  /** Kayıtlı oyunlar rafının sayıları (arşivlenmiş etkinlikler). */
  shelf: { events: number; games: number; awards: number; photos: number };
  /** Kupa dolabı: sonuçlar açıklandıysa bu etkinliğin, değilse son arşivlenen etkinliğin ödülleri. */
  awards: { title: string; current: boolean; items: RoomAward[] } | null;
  /** Anı duvarı: görünürlük kuralından geçmiş son fotoğraflar. */
  photos: { id: string; src: string; alt: string }[];
  /** Görev haritası: etkinlik takvimi (organizatör takvimi gizlediyse boş). */
  phases: { label: string; when: string; open: boolean; done: boolean }[];
  /** Sıradaki eğitim; yalnızca eğitim programını görme yetkisi olana. */
  nextTraining: { title: string; when: string } | null;
}
